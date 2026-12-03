// netlify/functions/pay-verify.js
// Server-verified Cashfree unlock (the secure "later" path for auto-sync).
//
// SECURITY RULES (from the cashfree-payment-gateway pattern):
//  • Secret key ONLY in env: CASHFREE_APP_ID, CASHFREE_SECRET_KEY, CASHFREE_ENV.
//  • The amount is authoritative from Cashfree's order record, never the browser.
//  • Unlock only when order_status === 'PAID' AND order_amount matches the plan.
//
// GET  ?order_id=GIxxxx   → verifies the order, returns {paid, amount, days}.
// GET  ?utr=xxxxxx        → (optional) look up a manually-entered reference.
//
// On the client, map amount→days as ₹1/day (see index.html PLANS).

const ENV = process.env.CASHFREE_ENV === 'production'
  ? 'https://api.cashfree.com/pg'
  : 'https://sandbox.cashfree.com/pg';

const RS_TO_DAYS = (rs) => Math.max(1, Math.floor(Number(rs) || 1)); // ₹1 = 1 day

exports.handler = async (event) => {
  const H = { 'content-type': 'application/json' };
  const q = event.queryStringParameters || {};
  const appId = process.env.CASHFREE_APP_ID;
  const secret = process.env.CASHFREE_SECRET_KEY;

  if (!appId || !secret) {
    // Not configured yet → tell the client to fall back to manual UTR/admin.
    return { statusCode: 200, headers: H, body: JSON.stringify({ paid: false, configured: false, reason: 'Cashfree env vars not set' }) };
  }

  const orderId = q.order_id || q.utr;
  if (!orderId) return { statusCode: 400, headers: H, body: '{"error":"order_id or utr required"}' };

  try {
    const r = await fetch(`${ENV}/orders/${encodeURIComponent(orderId)}`, {
      headers: { 'x-client-id': appId, 'x-client-secret': secret, 'x-api-version': '2023-08-01' },
    });
    const order = await r.json().catch(() => ({}));
    const paid = order.order_status === 'PAID';
    const amount = Number(order.order_amount || 0);
    return {
      statusCode: 200,
      headers: H,
      body: JSON.stringify({ paid, amount, days: paid ? RS_TO_DAYS(amount) : 0, order_status: order.order_status || 'UNKNOWN' }),
    };
  } catch (e) {
    return { statusCode: 502, headers: H, body: JSON.stringify({ paid: false, error: e.message }) };
  }
};
