export type PaymentState =
  | 'IDLE'
  | 'CREATING_ORDER'
  | 'CHECKOUT_OPEN'
  | 'VERIFYING'
  | 'SUCCESS'
  | 'PENDING'
  | 'FAILED'
  | 'CANCELLED';

export type PaymentPurpose =
  | 'registration_fee'
  | 'membership_fee'
  | 'membership_renewal'
  | 'seat_booking_fee'
  | 'outstanding_fee'
  | 'partial_fee';

export type PaymentSource =
  | 'ONLINE_RAZORPAY'
  | 'OFFLINE_CASH'
  | 'OFFLINE_UPI'
  | 'OFFLINE_BANK_TRANSFER'
  | 'OFFLINE_CHEQUE';

export interface CreateOrderRequest {
  student_id: string;
  fee_id?: string | null;
  payment_purpose: PaymentPurpose;
  amount_paise: number;
  idempotency_key: string;
  seat_no?: number | null;
  shift_type?: 'full_time' | 'first_half' | 'second_half' | 'registration' | null;
  renewal_months?: number | null;
  valid_from?: string | null;
  valid_until?: string | null;
}

export interface CreateOrderResponse {
  success: boolean;
  order_id?: string;
  amount?: number;
  currency?: string;
  key_id?: string;
  receipt?: string;
  payment_status?: string;
  message?: string;
}

export interface VerifyPaymentRequest {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export interface VerifyPaymentResponse {
  success: boolean;
  duplicate?: boolean;
  payment_status?: 'captured' | 'pending' | 'failed' | 'created' | 'refunded';
  payment_id?: string;
  order_id?: string;
  amount_paid_paise?: number;
  remaining_balance_paise?: number;
  excess_amount_paise?: number;
  receipt_number?: string;
  message?: string;
}

export interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export interface RazorpayFailureResponse {
  error?: {
    code?: string;
    description?: string;
    source?: string;
    step?: string;
    reason?: string;
  };
}

export interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  image?: string;
  order_id: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  theme?: {
    color?: string;
  };
  handler: (response: RazorpaySuccessResponse) => void | Promise<void>;
  modal?: {
    ondismiss?: () => void;
    escape?: boolean;
    confirm_close?: boolean;
  };
}

export interface PaymentOrderRecord {
  id: string;
  student_id: string;
  razorpay_order_id: string;
  amount_paise: number;
  currency: string;
  receipt: string;
  payment_purpose: PaymentPurpose;
  seat_no?: number | null;
  shift_type?: string | null;
  status: string;
  created_at: string;
}

export interface PaymentRecord {
  id: string;
  student_id: string;
  razorpay_payment_id: string;
  amount_paise: number;
  excess_amount_paise: number;
  currency: string;
  payment_method?: string | null;
  payment_source: PaymentSource;
  payment_status: string;
  receipt_number: string;
  paid_at?: string | null;
  verified_at?: string | null;
  created_at: string;
  payment_order_id?: string | null;
}

export interface ReceiptViewData {
  receipt_number: string;
  student_name: string;
  student_id: string;
  seat_no?: number | null;
  payment_date: string;
  amount_received: number;
  remaining_balance?: number | null;
  payment_method: string;
  payment_status: string;
  razorpay_payment_id?: string;
  membership_period?: string;
}

export function rupeesToPaise(rupees: number): number {
  if (!Number.isFinite(rupees) || rupees <= 0) return 0;
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return Math.round(paise) / 100;
}

export function isValidPaymentAmountPaise(paise: number): boolean {
  return Number.isInteger(paise) && paise >= 100;
}
