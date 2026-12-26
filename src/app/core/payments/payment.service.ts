import { Injectable, inject } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { SupabaseService } from '../../services/supabase.service';
import { formatPaymentError } from './payment-error.handler';
import {
  CreateOrderRequest,
  CreateOrderResponse,
  PaymentOrderRecord,
  PaymentPurpose,
  PaymentRecord,
  PaymentState,
  ReceiptViewData,
  VerifyPaymentRequest,
  VerifyPaymentResponse,
  isValidPaymentAmountPaise,
} from './razorpay.models';
import { RazorpayService } from './razorpay.service';

export interface StartCheckoutInput {
  studentId: string;
  studentName: string;
  studentEmail?: string;
  studentMobile?: string;
  amountPaise: number;
  purpose: PaymentPurpose;
  description: string;
  seatNo?: number | null;
  shiftType?: 'full_time' | 'first_half' | 'second_half' | 'registration' | null;
  renewalMonths?: number | null;
  validFrom?: string | null;
  validUntil?: string | null;
}

@Injectable({ providedIn: 'root' })
export class PaymentService {
  private supabase = inject(SupabaseService);
  private auth = inject(AuthService);
  private razorpay = inject(RazorpayService);

  private stateSubject = new BehaviorSubject<PaymentState>('IDLE');
  private messageSubject = new BehaviorSubject<string>('');
  private lastResultSubject = new BehaviorSubject<VerifyPaymentResponse | null>(null);

  readonly state$ = this.stateSubject.asObservable();
  readonly message$ = this.messageSubject.asObservable();
  readonly lastResult$ = this.lastResultSubject.asObservable();

  get state(): PaymentState {
    return this.stateSubject.value;
  }

  get isBusy(): boolean {
    return (
      this.state === 'CREATING_ORDER' ||
      this.state === 'CHECKOUT_OPEN' ||
      this.state === 'VERIFYING'
    );
  }

  reset(): void {
    this.stateSubject.next('IDLE');
    this.messageSubject.next('');
    this.lastResultSubject.next(null);
  }

  private async getAuthHeaders(): Promise<Record<string, string>> {
    const { data, error } = await this.supabase.supabase.auth.getSession();
    if (error || !data.session?.access_token) {
      throw new Error('Your session has expired. Please log in again.');
    }
    return { Authorization: 'Bearer ' + data.session.access_token };
  }

  private async extractFunctionError(error: unknown, fallback: string): Promise<string> {
    if (error && typeof error === 'object' && 'context' in error) {
      const ctx = (error as { context?: unknown }).context;
      if (ctx instanceof Response) {
        try {
          const payload = (await ctx.clone().json()) as { message?: unknown };
          if (typeof payload?.message === 'string' && payload.message.trim()) {
            return formatPaymentError(payload.message, fallback);
          }
        } catch {
          // Response body was not JSON; fall through to standard error formatting.
        }
      }
    }
    return formatPaymentError(error, fallback);
  }

  async createOrder(request: CreateOrderRequest): Promise<CreateOrderResponse> {
    if (!isValidPaymentAmountPaise(request.amount_paise)) {
      return {
        success: false,
        message: 'Amount must be an integer of at least 100 paise (₹1.00).',
      };
    }
    const headers = await this.getAuthHeaders();
    const { data, error } = await this.supabase.supabase.functions.invoke<CreateOrderResponse>(
      'razorpay-create-order',
      { body: request, headers }
    );
    if (error) {
      return { success: false, message: await this.extractFunctionError(error, 'Could not create payment order.') };
    }
    if (!data?.success || !data.order_id || !data.key_id) {
      return {
        success: false,
        message: formatPaymentError(data?.message, 'Could not create payment order.'),
      };
    }
    return data;
  }

  async verifyPayment(request: VerifyPaymentRequest): Promise<VerifyPaymentResponse> {
    const headers = await this.getAuthHeaders();
    const { data, error } = await this.supabase.supabase.functions.invoke<VerifyPaymentResponse>(
      'razorpay-verify-payment',
      { body: request, headers }
    );
    if (error) {
      return {
        success: false,
        payment_status: 'pending',
        message: await this.extractFunctionError(
          error,
          'Your payment is being processed. Please check the payment status before trying again.'
        ),
      };
    }
    return data ?? { success: false, message: 'Payment verification failed.' };
  }

  async checkStatus(razorpayOrderId: string): Promise<VerifyPaymentResponse> {
    try {
      const headers = await this.getAuthHeaders();
      const { data, error } = await this.supabase.supabase.functions.invoke<VerifyPaymentResponse>(
        'razorpay-payment-status',
        { body: { razorpay_order_id: razorpayOrderId }, headers }
      );
      if (error || !data) {
        return {
          success: false,
          payment_status: 'pending',
          message: await this.extractFunctionError(error, 'Unable to check payment status right now.'),
        };
      }
      if (data.payment_status === 'captured') {
        this.stateSubject.next('SUCCESS');
        this.lastResultSubject.next(data);
        this.messageSubject.next('Payment successful.');
      } else if (data.payment_status === 'pending') {
        this.stateSubject.next('PENDING');
        this.messageSubject.next(
          data.message || 'Your payment is being processed. Please check the payment status before trying again.'
        );
      } else if (data.payment_status === 'failed') {
        this.stateSubject.next('FAILED');
        this.messageSubject.next('Payment failed. Please try again.');
      }
      return data;
    } catch (err) {
      return { success: false, message: formatPaymentError(err) };
    }
  }

  async payWithRazorpay(input: StartCheckoutInput): Promise<VerifyPaymentResponse | null> {
    if (this.isBusy) return null;

    if (!isValidPaymentAmountPaise(input.amountPaise)) {
      this.stateSubject.next('FAILED');
      this.messageSubject.next('Enter a valid amount of at least ₹1.00.');
      return null;
    }

    this.stateSubject.next('CREATING_ORDER');
    this.messageSubject.next('Creating payment order...');
    this.lastResultSubject.next(null);

    try {
      const order = await this.createOrder({
        student_id: input.studentId,
        payment_purpose: input.purpose,
        amount_paise: input.amountPaise,
        idempotency_key: crypto.randomUUID(),
        seat_no: input.seatNo ?? null,
        shift_type: input.shiftType ?? null,
        renewal_months: input.renewalMonths ?? null,
        valid_from: input.validFrom ?? null,
        valid_until: input.validUntil ?? null,
      });

      if (!order.success || !order.order_id || !order.key_id || !order.amount) {
        this.stateSubject.next('FAILED');
        this.messageSubject.next(order.message || 'Could not create payment order.');
        return null;
      }

      this.stateSubject.next('CHECKOUT_OPEN');
      this.messageSubject.next('Please complete your payment.');

      const logoUrl =
        typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.origin)
          ? `${window.location.origin}/icon.png`
          : undefined;

      return await new Promise<VerifyPaymentResponse | null>((resolve) => {
        let settled = false;
        const finish = (value: VerifyPaymentResponse | null) => {
          if (settled) return;
          settled = true;
          resolve(value);
        };

        this.razorpay
          .openCheckout(
            {
              key: order.key_id!,
              amount: order.amount!,
              currency: order.currency || 'INR',
              name: 'Suraksha Library',
              description: input.description,
              image: logoUrl,
              order_id: order.order_id!,
              prefill: {
                name: input.studentName,
                email: input.studentEmail || this.auth.currentUserValue?.email || undefined,
                contact: input.studentMobile || undefined,
              },
              theme: { color: '#4F46E5' },
              handler: async (response) => {
                this.stateSubject.next('VERIFYING');
                this.messageSubject.next('Verifying your payment. Please wait.');
                try {
                  const verified = await this.verifyPayment(response);
                  if (verified.success && verified.payment_status === 'captured') {
                    this.stateSubject.next('SUCCESS');
                    this.lastResultSubject.next(verified);
                    this.messageSubject.next('Payment successful.');
                  } else if (verified.payment_status === 'pending') {
                    this.stateSubject.next('PENDING');
                    this.lastResultSubject.next(verified);
                    this.messageSubject.next(
                      verified.message ||
                        'Your payment is being processed. Please check the payment status before trying again.'
                    );
                  } else {
                    this.stateSubject.next('FAILED');
                    this.messageSubject.next(verified.message || 'Payment verification failed.');
                  }
                  finish(verified);
                } catch (err) {
                  this.stateSubject.next('PENDING');
                  const msg = formatPaymentError(
                    err,
                    'Your payment is being processed. Please check the payment status before trying again.'
                  );
                  this.messageSubject.next(msg);
                  finish({ success: false, payment_status: 'pending', order_id: order.order_id, message: msg });
                }
              },
              modal: {
                ondismiss: () => {
                  if (this.state === 'CHECKOUT_OPEN') {
                    this.stateSubject.next('CANCELLED');
                    this.messageSubject.next('Payment cancelled.');
                    finish({ success: false, payment_status: 'created', order_id: order.order_id });
                  }
                },
              },
            },
            (failure) => {
              this.stateSubject.next('FAILED');
              this.messageSubject.next(
                formatPaymentError(failure?.error?.description, 'Payment failed. Please try again.')
              );
              finish({ success: false, payment_status: 'failed', order_id: order.order_id });
            }
          )
          .then((opened) => {
            if (!opened) {
              this.stateSubject.next('FAILED');
              this.messageSubject.next('Unable to connect to the payment gateway.');
              finish(null);
            }
          })
          .catch((err) => {
            this.stateSubject.next('FAILED');
            this.messageSubject.next(formatPaymentError(err));
            finish(null);
          });
      });
    } catch (err) {
      this.stateSubject.next('FAILED');
      this.messageSubject.next(formatPaymentError(err));
      return null;
    }
  }

  async getOrders(studentId?: string): Promise<PaymentOrderRecord[]> {
    let query = this.supabase.supabase
      .from('payment_orders')
      .select('id, student_id, razorpay_order_id, amount_paise, currency, receipt, payment_purpose, seat_no, shift_type, status, created_at')
      .order('created_at', { ascending: false })
      .limit(100);
    if (studentId) query = query.eq('student_id', studentId);
    const { data, error } = await query;
    return error ? [] : (data as PaymentOrderRecord[]) ?? [];
  }

  async getPayments(studentId?: string): Promise<PaymentRecord[]> {
    let query = this.supabase.supabase
      .from('payments')
      .select('id, student_id, razorpay_payment_id, amount_paise, excess_amount_paise, currency, payment_method, payment_source, payment_status, receipt_number, paid_at, verified_at, created_at, payment_order_id')
      .order('created_at', { ascending: false })
      .limit(200);
    if (studentId) query = query.eq('student_id', studentId);
    const { data, error } = await query;
    return error ? [] : (data as PaymentRecord[]) ?? [];
  }

  printReceipt(receipt: ReceiptViewData): void {
    if (receipt.payment_status !== 'captured' && receipt.payment_status !== 'paid') return;
    const win = window.open('', '_blank', 'width=680,height=780');
    if (!win) return;
    const esc = (v: unknown) =>
      String(v ?? '—')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    win.document.write(`<!doctype html><html><head><title>Receipt ${esc(receipt.receipt_number)}</title>
      <style>
        body{font-family:Inter,system-ui,sans-serif;color:#0f172a;padding:32px;background:#f8fafc}
        .sheet{max-width:560px;margin:auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:28px}
        .head{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #4f46e5;padding-bottom:16px;margin-bottom:20px}
        h1{margin:0;font-size:20px;color:#0f172a}.tag{color:#4f46e5;font-weight:700;font-size:12px}
        .row{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #f1f5f9;font-size:14px}
        .total{font-size:18px;font-weight:700;color:#4f46e5;border-top:2px solid #e2e8f0;margin-top:12px;padding-top:12px;display:flex;justify-content:space-between}
        .ok{display:inline-block;background:#d1fae5;color:#065f46;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700}
        @media print{body{background:#fff;padding:0}.sheet{border:none}button{display:none}}
      </style></head><body><div class="sheet">
      <div class="head"><div><h1>Suraksha Library</h1><div class="tag">Payment Receipt</div></div><span class="ok">PAID</span></div>
      <div class="row"><span>Receipt No.</span><strong>${esc(receipt.receipt_number)}</strong></div>
      <div class="row"><span>Student</span><strong>${esc(receipt.student_name)}</strong></div>
      <div class="row"><span>Student ID</span><span>${esc(receipt.student_id)}</span></div>
      <div class="row"><span>Seat No.</span><span>${esc(receipt.seat_no ?? 'Unassigned')}</span></div>
      <div class="row"><span>Membership Period</span><span>${esc(receipt.membership_period ?? '—')}</span></div>
      <div class="row"><span>Payment Date</span><span>${esc(receipt.payment_date)}</span></div>
      <div class="row"><span>Payment Method</span><span>${esc(receipt.payment_method)}</span></div>
      ${receipt.razorpay_payment_id ? `<div class="row"><span>Razorpay Payment ID</span><span>${esc(receipt.razorpay_payment_id)}</span></div>` : ''}
      ${receipt.remaining_balance !== undefined && receipt.remaining_balance !== null ? `<div class="row"><span>Remaining Balance</span><span>₹${esc(receipt.remaining_balance.toFixed(2))}</span></div>` : ''}
      <div class="total"><span>Amount Received</span><span>₹${esc(receipt.amount_received.toFixed(2))}</span></div>
      <p style="text-align:center;margin-top:24px"><button onclick="window.print()" style="background:#4f46e5;color:#fff;border:0;padding:10px 20px;border-radius:10px;cursor:pointer;font-weight:600">Print / Save PDF</button></p>
      </div></body></html>`);
    win.document.close();
  }
}
