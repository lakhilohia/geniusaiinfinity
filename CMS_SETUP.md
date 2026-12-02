# CoserveU — Admin CMS & Custom-API (Research/Updates) Setup

The **Research & Updates** tab shows admin posts + a live web feed (auto-populated).
The **Admin Studio** (visible only after admin login) lets the admin write
HTML/CSS/JS/Markdown/code posts and set a custom API/RSS feed.

> Needs the Netlify Functions + a free Supabase database (for content that all
> users see and that survives restarts). Without Supabase it still runs, but the
> content is **in-memory only (not saved)** — fine for testing, not for real use.
> Deploy via **Git** (not drag-drop) because functions are involved.

## 1. Create a free Supabase project
1. supabase.com → New project (free tier).
2. Project → **SQL editor** → run:
   ```sql
   create table docs ( col text, id text, data jsonb, primary key (col,id) );
   alter table docs enable row level security;
   ```
3. Project settings → **API** → copy the **Project URL** and the **service_role** key (secret).

## 2. Netlify environment variables
Site settings → Environment variables (leave "Contains secret values" unticked on free plan), then **redeploy**:
- `ADMIN_PASSWORD` = a strong password for publishing (this is the **server** editor password).
- `CMS_SECRET` = any long random string (used to sign login tokens).
- `SUPABASE_URL` = your Supabase Project URL.
- `SUPABASE_SERVICE_KEY` = your Supabase service_role key.
- (payments, from before) `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_ENV`.

## 3. Use it
1. Open the site → **Home → Admin login** (`lakhilohia` / `Lohia@2026`) so the Studio becomes visible.
2. **Research & Updates → Admin Studio → Unlock editor** with the server `ADMIN_PASSWORD`.
3. Write a post (HTML / Markdown / Code), optionally add an image or YouTube URL, tick Published, Save.
4. In **Custom API / RSS feed**, paste a feed URL to auto-populate the "Latest from the web" section. Good sources:
   - **YouTube channel RSS** (brings videos): `https://www.youtube.com/feeds/videos.xml?channel_id=CHANNEL_ID`
   - **PubMed / journal RSS**, health-news RSS, or any JSON API that returns a list of items.
5. Add **Custom HTML/CSS/JS** that renders on the Research tab (admin-trusted).

## Honest limits
- **Server-side languages (PHP/Python/Node) do NOT run** on Netlify — they are shown as code. **Browser JS/HTML/CSS runs.**
- **CORS:** some JSON APIs block browsers; the feed is fetched **server-side** by the function, which avoids that and keeps any API key on the server.
- The admin password and feed run online; the **last loaded content is cached** so users can read it offline.
- Raw HTML/JS is **admin-trusted** (your own site). Don't paste code you don't trust.

## Security tests already done (mock events)
Wrong password rejected; forged token rejected on save/delete; drafts hidden from the public; published filter; login rate-limit; RSS + JSON feed parsing.

## New in this version
- **Visitor tracker + analytics:** page-view counter and consented visitor logins
  (name/phone/address) go to the DB; the admin sees totals, today's views, logins,
  recent visitors and payment claims under **Admin Studio → Analytics & Visitors**.
  Visitor PII is admin-only (server login) and only stored with consent (DPDP).
- **Ad slot:** Admin Studio → "Ad code" — paste AdSense/ad HTML; it shows as a
  banner. (AdMob is Android-app only; for the web use AdSense/ad HTML.)
- **Manual payment sync:** if Cashfree auto-sync fails, the user can (1) message the
  **WhatsApp group** (set the invite link in Admin Studio), (2) **Submit UTR** (stored
  for the admin to verify), and (3) redeem a **VIP code** you share after verifying.
  Set the weekly code in Netlify env `VIP_CODE` (e.g. `VIP-7788`); change it each week.
- **Legal & Privacy tab:** Privacy Policy (DPDP Act 2023), Refund & Cancellation,
  Terms of Use, Medical Disclaimer, Grievance Officer — required for Cashfree go-live.

## Extra Netlify env var
- `VIP_CODE` = the weekly VIP code you share on WhatsApp after verifying a UTR.
