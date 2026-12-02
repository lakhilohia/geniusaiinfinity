# CoserveU — Payments & Access Setup (Cashfree + Netlify)

## Access model (built in)
- **First 10 days FREE** — anyone can use every feature (trial clock starts on first open, stored on the device).
- **Day 11 onwards** — premium tabs (Diagnosis Helper, Symptom Checker, Diet Plan, Herbs, Sujok, Mantra/Tantra, Reference Library) lock. Home, Donate, Emergency and About stay free.
- **VIP pass = ₹100 / week.** After a successful Cashfree payment the VIP pass **auto-activates** (the app verifies the payment server-side, then unlocks for 7 days). During the VIP week the app also works **offline**.
- **Admin login** — admin email + passcode unlocks everything with no payment.

## Admin login
- **Username:** `lakhilohia` (admin emails `advlakhilohia@gmail.com` / `lakhilohia23@gmail.com` also work)
- **Passcode:** `Lohia@2026`
- To change later, edit `index.html` (search `ADMIN_USER` / `ADMIN_PASS`). Note: this is a client-side gate (visible in the page source), so keep it private; it is a soft lock, not bank-grade security.

## Deploy with working payments (recommended: connect Git)
Payments need the serverless functions in `netlify/functions/`, so deploy from the repo (not just drag-drop):
1. Netlify → **Add new site → Import an existing project → GitHub** → pick `lakhilohia/geniusaiinfinity`, branch `claude/holistic-diet-android-app-02as0m`.
2. Build command: *(empty)* · Publish directory: `.` · Functions directory: `netlify/functions` (netlify.toml already sets these).
3. **Add environment variables** (Site configuration → Environment variables), *"Contains secret values" UNticked* on free plan:
   - `CASHFREE_APP_ID` = your Cashfree App ID
   - `CASHFREE_SECRET_KEY` = your Cashfree Secret Key
   - `CASHFREE_ENV` = `sandbox` (testing) or `production` (live)
4. **Redeploy** after adding the variables.
5. In the **Cashfree dashboard**: add your Netlify domain to **whitelisted domains**; production also needs KYC approved.

> Drag-drop (app.netlify.com/drop) also works for the **app itself** — trial, admin login and (already-activated) VIP all run. But live card/UPI payment needs the functions + env vars above, which the Git deploy sets up properly.

## Test (do this first in sandbox)
- Set `CASHFREE_ENV=sandbox`, use Cashfree test cards/UPI.
- Verify: a successful payment returns to the site and the banner shows "⭐ VIP active — 7 din".
- Verify a cancelled/failed payment does NOT unlock.
- Only switch to `production` after sandbox works and KYC + domain whitelist are done.

## Flow (how it works)
1. User logs in (name, email, 10-digit mobile) on Home.
2. "Pay ₹100/week" → `POST /.netlify/functions/create-order` (amount fixed at ₹100 server-side) → Cashfree order → Cashfree Checkout opens.
3. After paying, Cashfree returns to `/?cf_order=...`; the app calls `GET /.netlify/functions/verify-order` which confirms `order_status == PAID` and amount == ₹100, then sets a 7-day VIP locally.

## Compliance to add before going live
- Privacy policy mentioning **Cashfree** and **DPDP Act 2023** consent.
- Refund/contact info in the footer.
- (Optional, more robust) add a Cashfree **webhook** + a small database so a VIP survives across devices; current design stores VIP per-device.
