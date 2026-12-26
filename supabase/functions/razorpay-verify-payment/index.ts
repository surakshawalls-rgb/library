import {
  canAccessStudent,
  getCorsHeaders,
  getRazorpayConfig,
  getServiceClient,
  hmacSha256Hex,
  jsonResponse,
  razorpayRequest,
  timingSafeEqualHex,
  verifyCaller,
} from '../_shared/razorpay.ts';

interface RazorpayPaymentEntity {
  id?: string;
  order_id?: string;
  amount?: number;
  currency?: string;
  status?: string;
  method?: string;
  created_at?: number;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: getCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { success: false, message: 'Method not allowed.' });
  }

  let keyId = '';
  let keySecret = '';
  try {
    ({ keyId, keySecret } = getRazorpayConfig());
  } catch {
    return jsonResponse(req, 500, {
      success: false,
      message: 'Payment gateway is not configured on the server.',
    });
  }

  let admin;
  try {
    admin = getServiceClient();
  } catch {
    return jsonResponse(req, 500, { success: false, message: 'Server configuration error.' });
  }

  const caller = await verifyCaller(req, admin);
  if (!caller) {
    return jsonResponse(req, 401, {
      success: false,
      message: 'Your session has expired. Please log in again.',
    });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonResponse(req, 400, { success: false, message: 'Invalid JSON request body.' });
  }

  const paymentId = typeof body['razorpay_payment_id'] === 'string' ? body['razorpay_payment_id'].trim() : '';
  const clientOrderId = typeof body['razorpay_order_id'] === 'string' ? body['razorpay_order_id'].trim() : '';
  const signature = typeof body['razorpay_signature'] === 'string' ? body['razorpay_signature'].trim() : '';

  if (!paymentId || !clientOrderId || !signature) {
    return jsonResponse(req, 400, { success: false, message: 'Payment verification failed' });
  }

  // Always retrieve the original server-side order record
  const { data: order, error: orderError } = await admin
    .from('payment_orders')
    .select('id, student_id, razorpay_order_id, amount_paise, currency, status')
    .eq('razorpay_order_id', clientOrderId)
    .maybeSingle();

  if (orderError || !order) {
    return jsonResponse(req, 404, { success: false, message: 'Payment order not found.' });
  }

  const allowed = await canAccessStudent(admin, caller, order.student_id);
  if (!allowed) {
    return jsonResponse(req, 403, {
      success: false,
      message: 'You are not authorized to verify this payment.',
    });
  }

  // HMAC-SHA256 using the original server order ID (never blindly trust client input)
  const expectedSignature = await hmacSha256Hex(`${order.razorpay_order_id}|${paymentId}`, keySecret);
  if (!timingSafeEqualHex(expectedSignature, signature)) {
    return jsonResponse(req, 400, { success: false, message: 'Payment verification failed' });
  }

  // Fetch authoritative payment state directly from Razorpay
  let rzpRes;
  try {
    rzpRes = await razorpayRequest<RazorpayPaymentEntity>(
      `/payments/${encodeURIComponent(paymentId)}`,
      { method: 'GET' },
      keyId,
      keySecret,
    );
  } catch {
    return jsonResponse(req, 502, {
      success: false,
      payment_status: 'pending',
      message: 'Your payment is being processed. Please check the payment status before trying again.',
    });
  }

  if (!rzpRes.ok || !rzpRes.data.id) {
    return jsonResponse(req, 502, {
      success: false,
      payment_status: 'pending',
      message: 'Unable to confirm payment status right now. Please check status shortly.',
    });
  }

  const p = rzpRes.data;
  if (
    p.order_id !== order.razorpay_order_id ||
    p.amount !== order.amount_paise ||
    p.currency !== order.currency
  ) {
    return jsonResponse(req, 400, { success: false, message: 'Payment verification failed' });
  }

  const status = p.status === 'captured' ? 'captured' : p.status === 'authorized' ? 'authorized' : 'failed';
  const paidAt = p.created_at ? new Date(p.created_at * 1000).toISOString() : new Date().toISOString();

  const { data: rpcResult, error: rpcError } = await admin.rpc('record_verified_razorpay_payment', {
    p_razorpay_order_id: order.razorpay_order_id,
    p_razorpay_payment_id: p.id,
    p_amount_paise: p.amount,
    p_currency: p.currency,
    p_payment_method: p.method ?? null,
    p_payment_status: status,
    p_paid_at: paidAt,
  });

  if (rpcError || !rpcResult) {
    return jsonResponse(req, 500, {
      success: false,
      message: 'Could not record payment result. Please check payment status before retrying.',
    });
  }

  if (status === 'authorized') {
    return jsonResponse(req, 200, {
      ...rpcResult,
      success: true,
      payment_status: 'pending',
      message: 'Your payment is authorized and awaiting capture. Please check status shortly.',
    });
  }

  return jsonResponse(req, status === 'captured' ? 200 : 400, rpcResult);
});
