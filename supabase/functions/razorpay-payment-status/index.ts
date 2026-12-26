import {
  canAccessStudent,
  getCorsHeaders,
  getRazorpayConfig,
  getServiceClient,
  jsonResponse,
  razorpayRequest,
  verifyCaller,
} from '../_shared/razorpay.ts';

interface RazorpayOrderPaymentsResponse {
  items?: Array<{
    id?: string;
    order_id?: string;
    amount?: number;
    currency?: string;
    status?: string;
    method?: string;
    created_at?: number;
  }>;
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

  const orderId = typeof body['razorpay_order_id'] === 'string' ? body['razorpay_order_id'].trim() : '';
  if (!orderId) {
    return jsonResponse(req, 400, { success: false, message: 'Missing order ID.' });
  }

  const { data: order, error: orderError } = await admin
    .from('payment_orders')
    .select('id, student_id, razorpay_order_id, amount_paise, currency, status')
    .eq('razorpay_order_id', orderId)
    .maybeSingle();

  if (orderError || !order) {
    return jsonResponse(req, 404, { success: false, message: 'Payment order not found.' });
  }

  if (!(await canAccessStudent(admin, caller, order.student_id))) {
    return jsonResponse(req, 403, { success: false, message: 'Access denied.' });
  }

  // If already paid locally, return existing confirmed payment
  if (order.status === 'paid') {
    const { data: payment } = await admin
      .from('payments')
      .select('razorpay_payment_id, amount_paise, excess_amount_paise, payment_status, receipt_number')
      .eq('payment_order_id', order.id)
      .eq('payment_status', 'captured')
      .order('verified_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (payment) {
      return jsonResponse(req, 200, {
        success: true,
        payment_status: 'captured',
        payment_id: payment.razorpay_payment_id,
        order_id: order.razorpay_order_id,
        amount_paid_paise: payment.amount_paise,
        excess_amount_paise: payment.excess_amount_paise,
        receipt_number: payment.receipt_number,
      });
    }
  }

  let rzpRes;
  try {
    rzpRes = await razorpayRequest<RazorpayOrderPaymentsResponse>(
      `/orders/${encodeURIComponent(order.razorpay_order_id)}/payments`,
      { method: 'GET' },
      keyId,
      keySecret,
    );
  } catch {
    return jsonResponse(req, 502, {
      success: false,
      payment_status: 'pending',
      message: 'Unable to connect to the payment gateway.',
    });
  }

  const items = rzpRes.ok && Array.isArray(rzpRes.data.items) ? rzpRes.data.items : [];
  const captured = items.find(
    (item) =>
      item.status === 'captured' &&
      item.order_id === order.razorpay_order_id &&
      item.amount === order.amount_paise &&
      item.currency === order.currency &&
      item.id,
  );
  const authorized = items.find((item) => item.status === 'authorized' && item.id);
  const failed = items.find((item) => item.status === 'failed' && item.id);
  const chosen = captured ?? authorized ?? failed;

  if (!chosen || !chosen.id || !chosen.amount || !chosen.currency) {
    return jsonResponse(req, 200, {
      success: true,
      payment_status: order.status === 'created' ? 'created' : order.status,
      order_id: order.razorpay_order_id,
      message: 'No payment attempt has been captured for this order yet.',
    });
  }

  const status = captured ? 'captured' : authorized ? 'authorized' : 'failed';
  const paidAt = chosen.created_at ? new Date(chosen.created_at * 1000).toISOString() : new Date().toISOString();

  const { data: rpcResult, error: rpcError } = await admin.rpc('record_verified_razorpay_payment', {
    p_razorpay_order_id: order.razorpay_order_id,
    p_razorpay_payment_id: chosen.id,
    p_amount_paise: chosen.amount,
    p_currency: chosen.currency,
    p_payment_method: chosen.method ?? null,
    p_payment_status: status,
    p_paid_at: paidAt,
  });

  if (rpcError || !rpcResult) {
    return jsonResponse(req, 500, { success: false, message: 'Failed to reconcile payment status.' });
  }

  return jsonResponse(req, 200, {
    ...rpcResult,
    payment_status: status === 'authorized' ? 'pending' : status,
  });
});
