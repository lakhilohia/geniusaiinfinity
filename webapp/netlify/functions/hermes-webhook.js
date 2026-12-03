// netlify/functions/hermes-webhook.js
// Receives Cashfree's "Payment Success" webhook (the Hermes push) and records
// the paid order so the client's Hermes polling can zero-click unlock.
//
// Signature check (Cashfree): base64(HMAC-SHA256(client_secret, timestamp + rawBody)),
// compared timing-safe against x-webhook-signature. Reject on mismatch.
// Read the RAW body BEFORE JSON.parse. Marking paid must be idempotent.
//
// NOTE: Netlify Functions are stateless; this demo keeps a tiny in-memory map
// that survives only within a warm container. For production durability, write
// the paid status to a store (Supabase / Netlify Blobs / KV) instead — see the
// TODO below. The status endpoint the client polls is this same function via
// GET ?order=GIxxxx.

const crypto = require('crypto');

// Ephemeral cache (replace with a real store for production).
const PAID = new Map();

function verify(secret, timestamp, rawBody, sigHeader) {
  const mac = crypto.createHmac('sha256', secret).update(timestamp + rawBody).digest('base64');
  try {
    return crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(sigHeader || ''));
  } catch { return false; }
}

exports.handler = async (event) => {
  const H = { 'content-type': 'application/json' };

  // Client polls paid status: GET ?order=GIxxxx
  if (event.httpMethod === 'GET') {
    const order = (event.queryStringParameters || {}).order;
    const rec = order && PAID.get(order);
    return { statusCode: 200, headers: H, body: JSON.stringify(rec ? { status: 'PAID', ...rec } : { status: 'PENDING' }) };
  }

  if (event.httpMethod !== 'POST') return { statusCode: 405, headers: H, body: '{"error":"POST only"}' };

  const secret = process.env.CASHFREE_SECRET_KEY;
  const raw = event.body || '';
  const ts = event.headers['x-webhook-timestamp'] || '';
  const sig = event.headers['x-webhook-signature'] || '';

  if (secret) {
    if (!verify(secret, ts, raw, sig)) {
      return { statusCode: 401, headers: H, body: '{"error":"bad signature"}' };
    }
  }

  let data = {};
  try { data = JSON.parse(raw); } catch { return { statusCode: 400, headers: H, body: '{"error":"bad json"}' }; }

  const order = data?.data?.order || {};
  const orderId = order.order_id;
  const amount = Number(order.order_amount || 0);
  const status = data?.data?.payment?.payment_status || order.order_status;

  if (orderId && status === 'SUCCESS') {
    // Idempotent set.
    PAID.set(orderId, { amount, days: Math.max(1, Math.floor(amount) || 1), at: Date.now() });
    // TODO(production): persist to Supabase/Netlify Blobs so other containers
    // and later polls see it, e.g. await store.set(`paid:${orderId}`, {...}).
  }

  return { statusCode: 200, headers: H, body: '{"ok":true}' };
};
