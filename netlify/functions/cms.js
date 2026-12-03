/*
 * CoserveU — Admin CMS + Custom-API auto-populate (one Netlify Function)
 * Actions via ?action= :
 *   login        POST  {password}                         -> {token}
 *   posts        GET                                       -> published posts (all if admin token)
 *   save_post    POST  {token, post}                       -> {ok}
 *   delete_post  POST  {token, id}                         -> {ok}
 *   settings     GET                                       -> {feedUrl, customHtml, customCss, customJs}
 *   save_settings POST {token, settings}                   -> {ok}
 *   feed         GET                                       -> normalized items from the admin's API/RSS URL
 *
 * Secrets live ONLY in env vars (Netlify → Site settings → Environment variables):
 *   ADMIN_PASSWORD            (required to publish)
 *   CMS_SECRET                (any long random string, for signing tokens)
 *   SUPABASE_URL              (optional; without it an in-memory store is used = NOT persistent)
 *   SUPABASE_SERVICE_KEY      (optional)
 *
 * Supabase table (SQL to run once in Supabase → SQL editor):
 *   create table docs ( col text, id text, data jsonb, primary key (col,id) );
 *   alter table docs enable row level security;   -- service key bypasses RLS
 */
const crypto = require('crypto');
const mem = { post: {}, setting: {} };           // in-memory fallback (demo only)
const rate = {};                                  // naive login rate-limit

function resp(code, obj) {
  return { statusCode: code, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(obj) };
}
function sb() {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_KEY;
  return (url && key) ? { url: url.replace(/\/$/, ''), key } : null;
}
async function dbList(col) {
  const s = sb();
  if (!s) return Object.values(mem[col] || {});
  const r = await fetch(s.url + '/rest/v1/docs?col=eq.' + encodeURIComponent(col) + '&select=data',
    { headers: { apikey: s.key, Authorization: 'Bearer ' + s.key } });
  const rows = await r.json();
  return Array.isArray(rows) ? rows.map(x => x.data) : [];
}
async function dbPut(col, id, data) {
  const s = sb();
  if (!s) { (mem[col] = mem[col] || {})[id] = data; return; }
  await fetch(s.url + '/rest/v1/docs', {
    method: 'POST',
    headers: { apikey: s.key, Authorization: 'Bearer ' + s.key, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify([{ col, id, data }])
  });
}
async function dbDel(col, id) {
  const s = sb();
  if (!s) { if (mem[col]) delete mem[col][id]; return; }
  await fetch(s.url + '/rest/v1/docs?col=eq.' + encodeURIComponent(col) + '&id=eq.' + encodeURIComponent(id),
    { method: 'DELETE', headers: { apikey: s.key, Authorization: 'Bearer ' + s.key } });
}
function sign(payload) {
  const secret = process.env.CMS_SECRET || 'change-me';
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return body + '.' + mac;
}
async function bump(field) {
  const a = (await dbList('analytics')).find(x => x && x.id === 'main') || { id: 'main', total: 0, logins: 0, days: {} };
  const day = new Date().toISOString().slice(0, 10);
  a.days = a.days || {};
  if (field === 'view') { a.total = (a.total || 0) + 1; a.days[day] = (a.days[day] || 0) + 1; }
  if (field === 'login') { a.logins = (a.logins || 0) + 1; }
  await dbPut('analytics', 'main', a);
  return a;
}
function verify(token) {
  if (!token || token.indexOf('.') < 0) return false;
  const secret = process.env.CMS_SECRET || 'change-me';
  const [body, mac] = token.split('.');
  const good = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  if (mac.length !== good.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(good))) return false;
  try { const p = JSON.parse(Buffer.from(body, 'base64url').toString()); return p.exp > Date.now(); } catch (e) { return false; }
}

/* --- Feed: parse RSS/Atom or JSON into {title,link,image,video,desc} --- */
function pick(re, s) { const m = re.exec(s); return m ? (m[1] || m[2] || '').trim() : ''; }
function stripTags(s) { return (s || '').replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240); }
function ytEmbed(link) { const m = /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/v\/)([\w-]{6,})/.exec(link || ''); return m ? 'https://www.youtube.com/embed/' + m[1] : ''; }
function parseFeed(body) {
  const items = [];
  if (/^\s*</.test(body)) {
    const blocks = body.match(/<(item|entry)[\s\S]*?<\/\1>/gi) || [];
    for (const b of blocks.slice(0, 20)) {
      const title = stripTags(pick(/<title[^>]*>([\s\S]*?)<\/title>/i, b));
      let link = pick(/<link[^>]*href=["']([^"']+)["']/i, b) || stripTags(pick(/<link[^>]*>([\s\S]*?)<\/link>/i, b));
      const desc = stripTags(pick(/<(?:description|summary|content)[^>]*>([\s\S]*?)<\/(?:description|summary|content)>/i, b));
      let image = pick(/<media:thumbnail[^>]*url=["']([^"']+)["']/i, b) || pick(/<enclosure[^>]*url=["']([^"']+)["'][^>]*type=["']image/i, b) || pick(/<img[^>]*src=["']([^"']+)["']/i, b);
      const video = ytEmbed(link);
      if (title) items.push({ title, link, desc, image, video });
    }
    return items;
  }
  try {
    const j = JSON.parse(body);
    let arr = Array.isArray(j) ? j : (j.items || j.articles || j.results || j.data || j.entries || []);
    if (!Array.isArray(arr)) arr = [];
    for (const it of arr.slice(0, 20)) {
      const title = it.title || it.name || it.headline || '';
      const link = it.url || it.link || it.webUrl || '';
      const image = it.image || it.thumbnail || it.urlToImage || it.cover || (it.images && it.images[0]) || '';
      const desc = stripTags(it.description || it.summary || it.abstract || it.content || '');
      if (title) items.push({ title: String(title), link: String(link), image: String(image || ''), video: ytEmbed(link), desc });
    }
  } catch (e) {}
  return items;
}

exports.handler = async (event) => {
  const q = event.queryStringParameters || {};
  const action = q.action || '';
  let body = {};
  if (event.httpMethod === 'POST') { try { body = JSON.parse(event.body || '{}'); } catch (e) {} }
  const authed = () => verify(body.token || q.token);
  try {
    if (action === 'login') {
      const ip = (event.headers['x-forwarded-for'] || 'x').split(',')[0];
      const now = Date.now(); rate[ip] = (rate[ip] || []).filter(t => now - t < 60000);
      if (rate[ip].length >= 6) return resp(429, { error: 'Too many attempts, wait a minute' });
      rate[ip].push(now);
      const pw = (body.password || '');
      const real = process.env.ADMIN_PASSWORD || '';
      if (!real) return resp(500, { error: 'ADMIN_PASSWORD not set on server' });
      const ok = pw.length === real.length && crypto.timingSafeEqual(Buffer.from(pw), Buffer.from(real));
      if (!ok) return resp(401, { error: 'Wrong password' });
      return resp(200, { token: sign({ exp: now + 12 * 3600 * 1000 }) });
    }
    if (action === 'posts') {
      const all = await dbList('post');
      const list = authed() ? all : all.filter(p => p && p.published);
      list.sort((a, b) => (b.ts || 0) - (a.ts || 0));
      return resp(200, { posts: list });
    }
    if (action === 'save_post') {
      if (!authed()) return resp(401, { error: 'Login required' });
      const p = body.post || {};
      p.id = p.id || ('p' + Date.now() + Math.random().toString(36).slice(2, 6));
      p.ts = p.ts || Date.now();
      await dbPut('post', p.id, p);
      return resp(200, { ok: true, id: p.id });
    }
    if (action === 'delete_post') {
      if (!authed()) return resp(401, { error: 'Login required' });
      await dbDel('post', String(body.id || ''));
      return resp(200, { ok: true });
    }
    if (action === 'settings') {
      const s = (await dbList('setting')).find(x => x && x.id === 'main') || {};
      return resp(200, { settings: { feedUrl: s.feedUrl || '', customHtml: s.customHtml || '', customCss: s.customCss || '', customJs: s.customJs || '', adCode: s.adCode || '', whatsappLink: s.whatsappLink || '', cashfreeForm: s.cashfreeForm || '' } });
    }
    if (action === 'save_settings') {
      if (!authed()) return resp(401, { error: 'Login required' });
      const s = Object.assign({ id: 'main' }, body.settings || {});
      await dbPut('setting', 'main', s);
      return resp(200, { ok: true });
    }
    if (action === 'feed') {
      const s = (await dbList('setting')).find(x => x && x.id === 'main') || {};
      const url = (q.url || s.feedUrl || '').trim();
      if (!/^https?:\/\//.test(url)) return resp(200, { items: [], note: 'No feed URL set' });
      const r = await fetch(url, { headers: { 'User-Agent': 'CoserveU-Feed/1.0' } });
      const txt = await r.text();
      return resp(200, { items: parseFeed(txt) });
    }
    if (action === 'hit') {                       // count a page view (no PII)
      await bump('view'); return resp(200, { ok: true });
    }
    if (action === 'log_visitor') {               // consented visitor login (PII) — admin-only to read
      const v = body.visitor || {};
      if (!v.name && !v.phone) return resp(200, { ok: false });
      const id = 'v' + Date.now() + Math.random().toString(36).slice(2, 6);
      await dbPut('visitor', id, { id, name: String(v.name || '').slice(0, 80), phone: String(v.phone || '').slice(0, 20), address: String(v.address || '').slice(0, 120), email: String(v.email || '').slice(0, 120), ts: Date.now() });
      await bump('login');
      return resp(200, { ok: true });
    }
    if (action === 'claim_payment') {             // manual UTR claim when auto-sync fails
      const c = body.claim || {};
      if (!/^[A-Za-z0-9]{6,30}$/.test(String(c.utr || ''))) return resp(400, { error: 'Enter a valid UTR / reference number' });
      const id = 'c' + Date.now() + Math.random().toString(36).slice(2, 6);
      await dbPut('payment_claim', id, { id, name: String(c.name || '').slice(0, 80), phone: String(c.phone || '').slice(0, 20), utr: String(c.utr).slice(0, 30), amount: 100, status: 'pending', ts: Date.now() });
      return resp(200, { ok: true });
    }
    if (action === 'redeem') {                    // user redeems a VIP code the admin shared on WhatsApp
      const ip = (event.headers['x-forwarded-for'] || 'x').split(',')[0];
      const now = Date.now(); rate[ip] = (rate[ip] || []).filter(t => now - t < 60000);
      if (rate[ip].length >= 10) return resp(429, { ok: false, error: 'Too many tries, wait a minute' });
      rate[ip].push(now);
      const code = String(body.code || ''); const real = process.env.VIP_CODE || '';
      let ok = false;
      if (real && code.length === real.length) { try { ok = crypto.timingSafeEqual(Buffer.from(code), Buffer.from(real)); } catch (e) {} }
      return resp(200, { ok, vip_days: 7 });
    }
    if (action === 'visitors') {                  // admin dashboard: analytics + visitors + claims
      if (!authed()) return resp(401, { error: 'Login required' });
      const visitors = (await dbList('visitor')).sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, 300);
      const claims = (await dbList('payment_claim')).sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, 200);
      const analytics = (await dbList('analytics')).find(x => x && x.id === 'main') || { total: 0, logins: 0, days: {} };
      return resp(200, { visitors, claims, analytics });
    }
    return resp(400, { error: 'Unknown action' });
  } catch (e) {
    return resp(500, { error: String(e) });
  }
};
