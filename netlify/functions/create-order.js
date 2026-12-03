/*
 * CoserveU — Cashfree: create order (server-side, secret stays here)
 * Env vars (set in Netlify → Site settings → Environment variables):
 *   CASHFREE_APP_ID, CASHFREE_SECRET_KEY, CASHFREE_ENV = sandbox | production
 * Amount is fixed server-side (never trusted from the browser).
 */
const BASE = { sandbox: 'https://sandbox.cashfree.com/pg', production: 'https://api.cashfree.com/pg' };
const VIP_AMOUNT = 100;      // ₹100 for one week (server-controlled)
const VIP_DAYS = 7;

function resp(code, obj) {
  return { statusCode: code, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(obj) };
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return resp(405, { error: 'POST only' });
  const env = (process.env.CASHFREE_ENV || 'sandbox').toLowerCase();
  const APP = process.env.CASHFREE_APP_ID, SEC = process.env.CASHFREE_SECRET_KEY;
  if (!APP || !SEC) return resp(500, { error: 'Cashfree keys not configured on the server (set CASHFREE_APP_ID / CASHFREE_SECRET_KEY / CASHFREE_ENV in Netlify).' });

  let body = {};
  try { body = JSON.parse(event.body || '{}'); } catch (e) {}
  const name = (body.name || 'Patient').toString().trim().slice(0, 80);
  const email = (body.email || '').toString().trim();
  const phone = (body.phone || '').toString().trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return resp(400, { error: 'Invalid email' });
  if (!/^[6-9]\d{9}$/.test(phone)) return resp(400, { error: 'Enter a valid 10-digit Indian mobile' });

  const order_id = 'CU' + Date.now() + Math.random().toString(36).slice(2, 8);
  const site = process.env.URL || ('https://' + (event.headers.host || ''));
  const payload = {
    order_id,
    order_amount: VIP_AMOUNT,
    order_currency: 'INR',
    customer_details: {
      customer_id: 'cust_' + Math.random().toString(36).slice(2, 12),
      customer_email: email, customer_phone: phone, customer_name: name
    },
    order_meta: { return_url: site + '/?cf_order={order_id}' },
    order_note: 'CoserveU VIP ' + VIP_DAYS + ' days'
  };

  try {
    const r = await fetch(BASE[env] + '/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-client-id': APP, 'x-client-secret': SEC, 'x-api-version': '2023-08-01' },
      body: JSON.stringify(payload)
    });
    const data = await r.json();
    if (!r.ok || !data.payment_session_id) return resp(r.status || 502, { error: 'Cashfree order failed', detail: data });
    return resp(200, { payment_session_id: data.payment_session_id, order_id, env });
  } catch (e) {
    return resp(502, { error: 'Network error contacting Cashfree', detail: String(e) });
  }
};
