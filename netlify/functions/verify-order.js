/*
 * CoserveU — Cashfree: verify order (server confirms PAID + amount before unlock)
 * GET /.netlify/functions/verify-order?order_id=CU...
 * Returns { paid:true, vip_days:7 } only when Cashfree reports order_status PAID
 * AND order_amount equals the server-fixed amount.
 */
const BASE = { sandbox: 'https://sandbox.cashfree.com/pg', production: 'https://api.cashfree.com/pg' };
const VIP_AMOUNT = 100;
const VIP_DAYS = 7;

function resp(code, obj) {
  return { statusCode: code, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(obj) };
}

exports.handler = async (event) => {
  const env = (process.env.CASHFREE_ENV || 'sandbox').toLowerCase();
  const APP = process.env.CASHFREE_APP_ID, SEC = process.env.CASHFREE_SECRET_KEY;
  if (!APP || !SEC) return resp(500, { paid: false, error: 'Cashfree keys not configured' });
  const order_id = (event.queryStringParameters || {}).order_id;
  if (!order_id) return resp(400, { paid: false, error: 'order_id required' });

  try {
    const r = await fetch(BASE[env] + '/orders/' + encodeURIComponent(order_id), {
      headers: { 'x-client-id': APP, 'x-client-secret': SEC, 'x-api-version': '2023-08-01' }
    });
    const d = await r.json();
    if (!r.ok) return resp(r.status || 502, { paid: false, error: 'lookup failed', detail: d });
    const paid = d.order_status === 'PAID' && Number(d.order_amount) === VIP_AMOUNT;
    return resp(200, { paid, order_status: d.order_status, vip_days: VIP_DAYS });
  } catch (e) {
    return resp(502, { paid: false, error: 'Network error', detail: String(e) });
  }
};
