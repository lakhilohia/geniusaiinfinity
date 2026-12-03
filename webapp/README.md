# GeniusAI Infinity — Offline PWA (webapp/)

A single self-contained **`index.html`** progressive web app: configurable AI
provider/endpoint console, a Cashfree **₹-per-day pass gate** with zero-click
auto-unlock, an admin CMS, 7-language UI, a Legal/DPDP tab, and **full offline
support** via a service worker. All CSS/JS is inlined — **no CDN**.

> Built to the design you approved: **soft gate now + serverless verify later.**

## Run it

- **Offline test locally:** serve the folder over `http(s)://` (the service
  worker won't register on `file://`):
  ```bash
  cd webapp && python3 -m http.server 8080   # then open http://localhost:8080
  ```
- **Deploy (gets you HTTPS, needed for the SW + payments):** zip the `webapp/`
  folder and drag-drop at **app.netlify.com/drop**, or connect the repo with
  `netlify.toml` (already included; publish dir `.`, functions `netlify/functions`).

## Logins

| Role | How | Access |
|---|---|---|
| **Visitor** | Name + 10-digit mobile + consent | 24-hour free trial, then pay gate |
| **Admin** | `LAKHILOHIA` / `Lohia@2026` | Unlimited — bypasses trial & fees; sees Providers + Admin Studio |
| **VIP (preview)** | "Simulate VIP" button | Instant unlock for testing, no payment |

## Payment & zero-click unlock

Pricing is **₹1 = 1 day, ₹9 = 9 days** (one rupee per day). Flow:

1. **Pay via Cashfree** opens the admin-configured Cashfree form (set it in
   Admin Studio → Settings → *Cashfree payment form URL*).
2. On return, the app auto-syncs through **any** of:
   - return-URL params `?payment_status=SUCCESS` / `?cf_status=paid` / `?order_status=PAID` / `#paid`
   - `postMessage({type:'gi-paid',days})` from a same-deploy success page
   - cross-tab (`storage` event / `BroadcastChannel`)
   - **Hermes endpoint polling** (toggle + status URL in Settings)
3. **Manual fallback** if auto-sync fails or the server is down: enter the
   6-char Reference ID/UTR, send a WhatsApp screenshot, or redeem a VIP code.
4. **Simulate Hermes webhook push** button tests instant zero-click unlocking.

### Make it truly secure (serverless verify — the "later" half)
The browser gate is a *soft* gate (crackable). For real verification, deploy the
included Netlify Functions and set env vars (Netlify → Site → Environment,
leave *"Contains secret values"* unticked on free plan, then redeploy):

- `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_ENV` = `sandbox`|`production`
- `netlify/functions/pay-verify.js` — verifies `order_status === PAID` **and**
  amount against Cashfree; the client calls it before unlocking.
- `netlify/functions/hermes-webhook.js` — receives Cashfree's Payment-Success
  webhook (HMAC-verified, timing-safe) and serves paid status to the poller.
  Add the webhook URL `…/api/cashfree/webhook` in the Cashfree dashboard.
  > Netlify Functions are stateless — persist paid status to Supabase/Netlify
  > Blobs for durability (see the TODO in the file).

**Never** put the Cashfree secret or any API key in the browser.

## AI providers & custom endpoints (MCP)

Admin → **Providers** tab. Built-in Gemini + OmniRouter MCP, plus custom
endpoints with: Name, Provider ID, URL, API Mode (Auto / Chat Completions /
Responses / Anthropic Messages / OmniRouter MCP), Default Model, Context, and a
**Secret Variable Reference** (`${OMNIROUTER_API_KEY}`, `${CUSTOM_PROVIDER_API_KEY}`,
`${GEMINI_API_KEY}` …). Use / Edit / Delete / **Test** (latency probe) /
**Discover models**. OmniRouter MCP drop-in: paste the MCP URL, discover tools,
copy the drop-in JSON config.

> Keys live **only** on the server. The browser stores the *name*; the
> `netlify/functions/ai-proxy.js` proxy resolves it from `process.env`, enforces
> **https-only**, and blocks private/metadata hosts and redirect-based SSRF.
> Set the key env vars (e.g. `OMNIROUTER_API_KEY`, `GEMINI_API_KEY`) in Netlify.

The live AI Generator, Test, and Discover all route through this proxy, so they
show a clear "needs backend" message in offline/preview — that's expected.

## Admin Studio (Blogger-style CMS)

Write **HTML / CSS / JS / Markdown / Code** posts (draft/published) with an
image or YouTube URL each; they render on Home (gated) and the Research tab
(public, with YouTube/thumbnail detection and an optional RSS/JSON feed).
Settings: live hero headline, accent color, **Show Banner Ads** toggle +
AdMob/AdSense slot, WhatsApp link, Cashfree form, feed URL, Hermes auto-sync.
Analytics dashboard: total/today views, logins, visitors, UTR claims.

Posts/settings/visitors/claims persist in `localStorage` (works offline). For
multi-device sync, wire the optional `google-apps-script.gs` (consent-gated
Google Sheet) or a Supabase backend.

## Privacy / DPDP

Personal data (name/phone/address) is collected **only after explicit consent**
at login, minimised, admin-read only, over HTTPS. Legal tab carries Privacy,
Refund, Terms, Medical Disclaimer and Grievance Officer. Not legal advice —
confirm your own position with counsel and keep the admin data private.

## Files

```
webapp/
  index.html                     the whole app (inlined CSS/JS)
  sw.js                          service worker (offline shell cache)
  manifest.webmanifest, icon.svg installable PWA
  netlify.toml                   publish + functions + redirects + headers
  netlify/functions/
    ai-proxy.js                  server-side AI proxy (keys stay server-side, SSRF-guarded)
    pay-verify.js                Cashfree order verification
    hermes-webhook.js            Cashfree webhook + paid-status poll endpoint
  google-apps-script.gs          optional consent-gated Google Sheet login sync
```

Verified with a headless-Chromium smoke test: boots with zero JS errors; trial →
lock → admin → VIP → ₹9 return-URL auto-unlock; and offline reload via the
service worker.
