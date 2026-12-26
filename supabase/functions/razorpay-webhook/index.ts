import {
  getServiceClient,
  getWebhookSecret,
  hmacSha256Hex,
  timingSafeEqualHex,
} from '../_shared/razorpay.ts';

interface WebhookPayload {
  event?: string;
  created_at?: number;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
        method?: string;
        created_at?: number;
      };
    };
    order?: {
      entity?: {
        id?: string;
        amount?: number;
        currency?: string;
      };
    };
  };
}

const SUPPORTED_EVENTS = new Set([
  'payment.authorized',
  'payment.captured',
  'payment.failed',
  'order.paid',
  'refund.processed',
  'refund.failed',
]);

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  let webhookSecret = '';
  try {
    webhookSecret = getWebhookSecret();
  } catch {
    return new Response('Webhook secret not configured', { status: 500 });
  }

  // Read raw body BEFORE parsing JSON so HMAC verification covers the exact bytes
  const rawBody = await req.text();
  const signature = req.headers.get('X-Razorpay-Signature') ?? '';
  if (!signature || !rawBody) {
    return new Response('Missing signature or body', { status: 400 });
  }

  const expected = await hmacSha256Hex(rawBody, webhookSecret);
  if (!timingSafeEqualHex(expected, signature)) {
    return new Response('Invalid webhook signature', { status: 400 });
  }

  let event: WebhookPayload;
  try {
    event = JSON.parse(rawBody) as WebhookPayload;
  } catch {
    return new Response('Invalid JSON', { status: 400 });
  }

  const eventType = event.event ?? 'unknown';
  const payment = event.payload?.payment?.entity;
  const headerEventId = req.headers.get('x-razorpay-event-id') ?? '';
  const eventId = headerEventId || `${eventType}:${payment?.id ?? ''}:${event.created_at ?? Date.now()}`;

  const admin = getServiceClient();

  // Deduplicate event IDs before mutating any state
  const { error: eventInsertError } = await admin.from('payment_webhook_events').insert({
    razorpay_event_id: eventId,
    event_type: eventType,
    processing_status: SUPPORTED_EVENTS.has(eventType) ? 'processing' : 'ignored',
  });

  if (eventInsertError) {
    // Unique violation => already received/processed
    if (eventInsertError.code === '23505') {
      return new Response(JSON.stringify({ received: true, duplicate: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response('Could not persist webhook event', { status: 500 });
  }

  if (!SUPPORTED_EVENTS.has(eventType) || !payment?.id || !payment?.order_id || !payment?.amount || !payment?.currency) {
    await admin
      .from('payment_webhook_events')
      .update({ processing_status: 'ignored', processed_at: new Date().toISOString() })
      .eq('razorpay_event_id', eventId);
    return new Response(JSON.stringify({ received: true, ignored: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const mappedStatus =
    eventType === 'payment.captured' || eventType === 'order.paid'
      ? 'captured'
      : eventType === 'payment.authorized'
        ? 'authorized'
        : eventType === 'refund.processed'
          ? 'refunded'
          : eventType === 'payment.failed'
            ? 'failed'
            : null;

  if (!mappedStatus) {
    await admin
      .from('payment_webhook_events')
      .update({ processing_status: 'processed', processed_at: new Date().toISOString() })
      .eq('razorpay_event_id', eventId);
    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const paidAt = payment.created_at
    ? new Date(payment.created_at * 1000).toISOString()
    : new Date().toISOString();

  const { error: rpcError } = await admin.rpc('record_verified_razorpay_payment', {
    p_razorpay_order_id: payment.order_id,
    p_razorpay_payment_id: payment.id,
    p_amount_paise: payment.amount,
    p_currency: payment.currency,
    p_payment_method: payment.method ?? null,
    p_payment_status: mappedStatus,
    p_paid_at: paidAt,
  });

  await admin
    .from('payment_webhook_events')
    .update({
      processing_status: rpcError ? 'failed' : 'processed',
      processed_at: new Date().toISOString(),
    })
    .eq('razorpay_event_id', eventId);

  if (rpcError) {
    return new Response('Webhook processing failed', { status: 500 });
  }

  return new Response(JSON.stringify({ received: true, processed: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});
