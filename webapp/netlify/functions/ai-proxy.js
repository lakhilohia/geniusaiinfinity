// netlify/functions/ai-proxy.js
// Server-side AI provider proxy. The browser sends only an endpoint CONFIG
// (url, mode, model, and a secret NAME like "${OMNIROUTER_API_KEY}"). This
// function resolves the real key from process.env, validates the URL to block
// SSRF (https-only, no private/metadata hosts), and forwards the request.
//
// Supported modes: chat (OpenAI-style), responses (OpenAI Responses API),
// anthropic (Messages API), mcp (OmniRouter MCP tools/list + tools/call),
// and auto (best-effort). Never returns the key to the client.

const PRIVATE = [
  /^127\./, /^10\./, /^192\.168\./, /^169\.254\./, /^::1$/, /^fc00:/, /^fe80:/,
  /^172\.(1[6-9]|2\d|3[01])\./, /^0\./,
];

function resolveSecret(ref) {
  if (!ref) return '';
  const name = String(ref).replace(/^\$\{?/, '').replace(/\}$/, '').trim();
  return process.env[name] || '';
}

function assertSafeUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { throw new Error('invalid url'); }
  if (u.protocol !== 'https:') throw new Error('url must be https');
  const host = u.hostname.toLowerCase();
  if (host === 'localhost' || host === 'metadata.google.internal') throw new Error('blocked host');
  if (PRIVATE.some((re) => re.test(host))) throw new Error('blocked private host');
  return u;
}

async function forward(url, opts, ms = 25000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    // redirect:'error' stops a crafted 302 → internal host (SSRF via redirect).
    return await fetch(url, { ...opts, redirect: 'error', signal: ctl.signal });
  } finally { clearTimeout(timer); }
}

exports.handler = async (event) => {
  const H = { 'content-type': 'application/json' };
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers: H, body: '{"error":"POST only"}' };

  let body;
  try { body = JSON.parse(event.body || '{}'); } catch { return { statusCode: 400, headers: H, body: '{"error":"bad json"}' }; }
  const { action, provider = {}, prompt, maxTokens = 400, url: mcpUrl } = body;

  try {
    // ── MCP tools/list ───────────────────────────────────────────────
    if (action === 'mcp-tools') {
      const u = assertSafeUrl(mcpUrl);
      const key = resolveSecret('${OMNIROUTER_API_KEY}');
      const r = await forward(u.href, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(key ? { authorization: 'Bearer ' + key } : {}) },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      });
      const j = await r.json().catch(() => ({}));
      const tools = (j.result?.tools || j.tools || []).map((t) => t.name).filter(Boolean);
      return { statusCode: 200, headers: H, body: JSON.stringify({ tools }) };
    }

    const key = resolveSecret(provider.secretRef);
    const base = provider.url ? assertSafeUrl(provider.url).href.replace(/\/$/, '') : '';

    // ── Discover models ──────────────────────────────────────────────
    if (action === 'models') {
      if (!base) return { statusCode: 400, headers: H, body: '{"error":"url required"}' };
      const r = await forward(base + '/models', { headers: key ? { authorization: 'Bearer ' + key } : {} });
      const j = await r.json().catch(() => ({}));
      const models = (j.data || j.models || []).map((m) => m.id || m.name).filter(Boolean);
      return { statusCode: 200, headers: H, body: JSON.stringify({ models }) };
    }

    // ── Completion ───────────────────────────────────────────────────
    if (!prompt) return { statusCode: 400, headers: H, body: '{"error":"prompt required"}' };
    const mode = provider.mode === 'auto' ? (provider.providerId === 'anthropic' ? 'anthropic' : 'chat') : provider.mode;

    let endpoint, payload, headers = { 'content-type': 'application/json' };
    if (mode === 'anthropic') {
      endpoint = (base || 'https://api.anthropic.com') + '/v1/messages';
      headers['x-api-key'] = key; headers['anthropic-version'] = '2023-06-01';
      payload = { model: provider.model || 'claude-3-5-haiku-latest', max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] };
    } else if (mode === 'responses') {
      endpoint = (base || 'https://api.openai.com/v1') + '/responses';
      headers.authorization = 'Bearer ' + key;
      payload = { model: provider.model || 'gpt-4o-mini', input: prompt, max_output_tokens: maxTokens };
    } else { // chat (OpenAI-compatible — also OmniRouter/most custom)
      endpoint = (base || 'https://api.openai.com/v1') + '/chat/completions';
      headers.authorization = 'Bearer ' + key;
      payload = { model: provider.model || 'gpt-4o-mini', max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] };
    }

    const r = await forward(endpoint, { method: 'POST', headers, body: JSON.stringify(payload) });
    const j = await r.json().catch(() => ({}));
    const text = j.choices?.[0]?.message?.content
      ?? j.output?.[0]?.content?.[0]?.text
      ?? j.content?.[0]?.text
      ?? j.output_text
      ?? JSON.stringify(j).slice(0, 500);
    return { statusCode: r.ok ? 200 : 502, headers: H, body: JSON.stringify({ text }) };
  } catch (e) {
    return { statusCode: 400, headers: H, body: JSON.stringify({ error: e.message }) };
  }
};
