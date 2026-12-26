import { TestBed } from '@angular/core/testing';
import { AuthService } from '../../services/auth.service';
import { SupabaseService } from '../../services/supabase.service';
import { formatPaymentError } from './payment-error.handler';
import { PaymentService } from './payment.service';
import { isValidPaymentAmountPaise, paiseToRupees, rupeesToPaise } from './razorpay.models';
import { RazorpayService } from './razorpay.service';

describe('Razorpay payment models and service', () => {
  let service: PaymentService;
  const invokeSpy = jasmine.createSpy('invoke');
  const openCheckoutSpy = jasmine.createSpy('openCheckout');

  beforeEach(() => {
    invokeSpy.calls.reset();
    openCheckoutSpy.calls.reset();
    openCheckoutSpy.and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        PaymentService,
        {
          provide: SupabaseService,
          useValue: {
            supabase: {
              auth: {
                getSession: async () => ({ data: { session: { access_token: 'tok' } }, error: null }),
              },
              functions: { invoke: invokeSpy },
            },
          },
        },
        {
          provide: AuthService,
          useValue: { currentUserValue: { id: 'u1', email: 'student@example.test', full_name: 'Test' } },
        },
        {
          provide: RazorpayService,
          useValue: { openCheckout: openCheckoutSpy },
        },
      ],
    });
    service = TestBed.inject(PaymentService);
  });

  it('converts rupees and paise safely without floating point drift', () => {
    expect(rupeesToPaise(1)).toBe(100);
    expect(rupeesToPaise(100)).toBe(10000);
    expect(rupeesToPaise(1500)).toBe(150000);
    expect(rupeesToPaise(19.99)).toBe(1999);
    expect(paiseToRupees(150000)).toBe(1500);
    expect(rupeesToPaise(0)).toBe(0);
    expect(rupeesToPaise(-50)).toBe(0);
  });

  it('validates minimum integer paise (RZP-001..005)', () => {
    expect(isValidPaymentAmountPaise(100)).toBeTrue();
    expect(isValidPaymentAmountPaise(10000)).toBeTrue();
    expect(isValidPaymentAmountPaise(99)).toBeFalse();
    expect(isValidPaymentAmountPaise(0)).toBeFalse();
    expect(isValidPaymentAmountPaise(-100)).toBeFalse();
    expect(isValidPaymentAmountPaise(150.5)).toBeFalse();
  });

  it('rejects invalid amount before calling create-order Edge Function', async () => {
    const res = await service.createOrder({
      student_id: 's1',
      payment_purpose: 'outstanding_fee',
      amount_paise: 50,
      idempotency_key: 'k1',
    });
    expect(res.success).toBeFalse();
    expect(invokeSpy).not.toHaveBeenCalled();
  });

  it('maps backend and gateway errors to safe user-facing messages', () => {
    expect(formatPaymentError('JWT expired 401')).toContain('session has expired');
    expect(formatPaymentError('Failed to send fetch')).toContain('Unable to connect');
    expect(formatPaymentError('Invalid signature')).toContain('verification failed');
    expect(formatPaymentError('TypeError: stack at index.ts:44')).toBe('Unable to connect to the payment gateway.');
  });

  it('transitions to SUCCESS on captured reconciliation check', async () => {
    invokeSpy.and.resolveTo({
      data: { success: true, payment_status: 'captured', receipt_number: 'LIB_REC_000001' },
      error: null,
    });
    const res = await service.checkStatus('order_123');
    expect(res.payment_status).toBe('captured');
    expect(service.state).toBe('SUCCESS');
  });

  it('transitions to PENDING when payment is authorized but not captured', async () => {
    invokeSpy.and.resolveTo({
      data: { success: true, payment_status: 'pending', message: 'Awaiting capture' },
      error: null,
    });
    const res = await service.checkStatus('order_123');
    expect(res.payment_status).toBe('pending');
    expect(service.state).toBe('PENDING');
  });

  it('extracts JSON message from Supabase FunctionsHttpError responses', async () => {
    const httpError = {
      message: 'Edge Function returned a non-2xx status code',
      context: new Response(JSON.stringify({ message: 'Requested amount exceeds the outstanding balance of ₹500.00.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      }),
    };
    invokeSpy.and.resolveTo({ data: null, error: httpError });
    const res = await service.createOrder({
      student_id: 's1',
      payment_purpose: 'outstanding_fee',
      amount_paise: 60000,
      idempotency_key: 'k2',
    });
    expect(res.success).toBeFalse();
    expect(res.message).toContain('exceeds the outstanding balance');
  });

  it('handles modal dismissal cleanly as CANCELLED without marking paid', async () => {
    invokeSpy.and.resolveTo({
      data: { success: true, order_id: 'order_cancel', amount: 10000, currency: 'INR', key_id: 'rzp_test_123' },
      error: null,
    });
    openCheckoutSpy.and.callFake(async (options) => {
      options.modal?.ondismiss?.();
      return true;
    });
    const res = await service.payWithRazorpay({
      studentId: 's1',
      studentName: 'Test Student',
      amountPaise: 10000,
      purpose: 'outstanding_fee',
      description: 'Test Fee',
    });
    expect(res?.success).toBeFalse();
    expect(service.state).toBe('CANCELLED');
  });

  it('handles payment.failed event and prevents overwriting with CANCELLED', async () => {
    invokeSpy.and.resolveTo({
      data: { success: true, order_id: 'order_fail', amount: 10000, currency: 'INR', key_id: 'rzp_test_123' },
      error: null,
    });
    openCheckoutSpy.and.callFake(async (options, onFailure) => {
      onFailure({ error: { description: 'Card declined by issuer' } });
      options.modal?.ondismiss?.();
      return true;
    });
    const res = await service.payWithRazorpay({
      studentId: 's1',
      studentName: 'Test Student',
      amountPaise: 10000,
      purpose: 'outstanding_fee',
      description: 'Test Fee',
    });
    expect(res?.payment_status).toBe('failed');
    expect(service.state).toBe('FAILED');
  });

  it('verifies payment after checkout handler succeeds', async () => {
    invokeSpy.and.callFake(async (fnName: string) => {
      if (fnName === 'razorpay-create-order') {
        return {
          data: { success: true, order_id: 'order_ok', amount: 150000, currency: 'INR', key_id: 'rzp_test_123' },
          error: null,
        };
      }
      return {
        data: {
          success: true,
          payment_status: 'captured',
          payment_id: 'pay_ok',
          order_id: 'order_ok',
          amount_paid_paise: 150000,
          receipt_number: 'LIB_REC_000001',
        },
        error: null,
      };
    });
    openCheckoutSpy.and.callFake(async (options) => {
      await options.handler({
        razorpay_payment_id: 'pay_ok',
        razorpay_order_id: 'order_ok',
        razorpay_signature: 'sig_ok',
      });
      return true;
    });
    const res = await service.payWithRazorpay({
      studentId: 's1',
      studentName: 'Test Student',
      amountPaise: 150000,
      purpose: 'outstanding_fee',
      description: 'Monthly Fee',
    });
    expect(res?.success).toBeTrue();
    expect(res?.payment_status).toBe('captured');
    expect(service.state).toBe('SUCCESS');
    expect(invokeSpy).toHaveBeenCalledWith('razorpay-verify-payment', jasmine.any(Object));
  });
});
