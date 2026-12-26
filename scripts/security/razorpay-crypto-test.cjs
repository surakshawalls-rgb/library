const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');

async function hmacSha256Hex(payload, secret) {
  const enc = new TextEncoder();
  const key = await webcrypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await webcrypto.subtle.sign('HMAC', key, enc.encode(payload));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqualHex(a, b) {
  const left = a.trim().toLowerCase();
  const right = b.trim().toLowerCase();
  if (left.length !== right.length || left.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
}

(async () => {
  const secret = 'synthetic_test_secret_not_real';
  const webhookSecret = 'synthetic_webhook_secret_not_real';
  const orderId = 'order_SYNTH123';
  const paymentId = 'pay_SYNTH456';

  // RZP-011: valid payment signature
  const validSig = await hmacSha256Hex(`${orderId}|${paymentId}`, secret);
  assert.equal(timingSafeEqualHex(validSig, await hmacSha256Hex(`${orderId}|${paymentId}`, secret)), true);

  // RZP-012: tampered signature rejected
  const tampered = validSig.slice(0, -1) + (validSig.endsWith('0') ? '1' : '0');
  assert.equal(timingSafeEqualHex(validSig, tampered), false);

  // RZP-013: missing signature rejected
  assert.equal(timingSafeEqualHex(validSig, ''), false);

  // RZP-014: wrong order ID rejected
  const wrongOrderSig = await hmacSha256Hex(`order_OTHER|${paymentId}`, secret);
  assert.equal(timingSafeEqualHex(validSig, wrongOrderSig), false);

  // RZP-023: webhook signature uses separate webhook secret
  const rawBody = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: paymentId } } } });
  const validWebhookSig = await hmacSha256Hex(rawBody, webhookSecret);
  const wrongKeyWebhookSig = await hmacSha256Hex(rawBody, secret);
  assert.equal(timingSafeEqualHex(validWebhookSig, wrongKeyWebhookSig), false);
  assert.equal(timingSafeEqualHex(validWebhookSig, await hmacSha256Hex(rawBody, webhookSecret)), true);

  console.log('PASS Razorpay HMAC-SHA256 signature and webhook verification tests');
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
