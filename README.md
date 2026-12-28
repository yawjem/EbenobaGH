# Ebenoba GH — marketplace (v1 build)

```
supabase/migrations/   001 schema · 002 sample data (delete before launch) · 003 order number on packages · 004 create_order (checkout) · 005 seller portal · 006 delivery PIN · 007 phone login · 008 photo slots + offer page · 009 delivery options
supabase/functions/   Edge Functions: checkout, paystack-webhook, send-notifications, promo-notifier, send-sms-hook (+ _shared, _tests)
app-src/               React Native (Expo) buyer app — source files that setup.sh drops into a fresh Expo project
web/                   Next.js: admin dashboard (/admin) + rider site (/rider) — deploy to Vercel
```

## 1. Database (10 min)
1. Supabase → SQL editor → run `001_init_schema.sql`, then `002_seed.sql` (optional), then `003_package_order_number.sql`, then `004_create_order.sql`, then `005_seller_portal.sql`, then `006_delivery_pin.sql`, then `007_phone_login.sql`, then `008_photo_slots_campaign_page.sql`, then `009_delivery_options.sql`.
2. Sign up once (any way), then promote yourself:
   `update public.profiles set role = 'admin' where email = 'you@example.com';`
3. Database → Extensions → enable `pg_cron`, then uncomment the 3 jobs at the bottom of file 001.
4. Auth → Providers → Email: turn **off** "Confirm email" while testing.

## 2. Web (admin + rider) on Vercel
1. Push the repo to GitHub → vercel.com → **Add New Project** → pick the repo.
2. **Root Directory: `web`**. Framework: Next.js (auto).
3. Environment variables (Project → Settings → Environment Variables):
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` — server only. Used by `/api/admin/create-user` to create shop-owner and rider logins. Do **not** prefix with `NEXT_PUBLIC_`.
4. Deploy. Admin signs in at `/login` → `/admin`. Riders use the same login page → `/rider`.

Local run: `cd web && cp .env.example .env.local && npm install && npm run dev`

## 3. Mobile app
On your computer (Node 20+): `cd app-src && bash setup.sh ebenoba-app`, put the Supabase URL and anon key in `ebenoba-app/.env`, then `npx expo start`.
Play Store build later: `npx eas-cli build -p android` (needs a free Expo account).

## Order numbers
Every order has a number like `EB-261104-10000`. Every package carries it (`packages.order_number`), so admin, rider and seller can all search and mark statuses by it, and customers see it in the app.

## 4. Payments and notifications (Edge Functions)
Install the Supabase CLI, then `supabase login` and `supabase link --project-ref <your-ref>`.

**Secrets** (never put these in the app or in `NEXT_PUBLIC_` variables):
```
supabase secrets set PAYSTACK_SECRET_KEY=sk_test_xxx CRON_SECRET=<long random string> \
  SMS_SENDER_ID=EbenobaGH BREVO_API_KEY=xkeysib-xxx EMAIL_FROM="Ebenoba GH <orders@yourdomain.com>"
```
**Deploy:**
```
supabase functions deploy checkout
supabase functions deploy paystack-webhook --no-verify-jwt   # Paystack has no Supabase login; the signature is checked in code
supabase functions deploy send-notifications --no-verify-jwt
supabase functions deploy promo-notifier --no-verify-jwt
supabase functions deploy send-sms-hook --no-verify-jwt     # texts the login codes (see Phone login below)
```
**Paystack dashboard** → Settings → API Keys & Webhooks → webhook URL:
`https://<project-ref>.supabase.co/functions/v1/paystack-webhook`. Start with test keys; switch to live keys only after a full test order.

**Schedules** (SQL editor, needs `pg_cron` + `pg_net`; replace the URL and secret):
```sql
select cron.schedule('send-notifications','* * * * *', $$ select net.http_post(
  url:='https://<ref>.supabase.co/functions/v1/send-notifications',
  headers:='{"x-cron-secret":"<CRON_SECRET>"}'::jsonb) $$);
select cron.schedule('promo-notifier','0 */4 * * *', $$ select net.http_post(
  url:='https://<ref>.supabase.co/functions/v1/promo-notifier',
  headers:='{"x-cron-secret":"<CRON_SECRET>"}'::jsonb) $$);
```
Plus the 3 SQL jobs from file 001 (interest refresh, earnings release, expire unpaid orders).

**Push notifications:** in the app folder run `npx eas-cli init` once (creates the Expo project ID the push registration needs).
**SMS:** register the sender ID for Ghana in Brevo (Settings > Campaigns > SMS Sender ID) before launch, otherwise messages may be rejected or rewritten. Check one real SMS end to end.

## Seller portal ("My Shop" tab)
1. A buyer opens **Account → Sell on Ebenoba GH** and sends an application (shop name, description, phone, region, city).
2. You approve it in the admin dashboard → **Seller applications** (optionally set that shop's commission). This creates the shop, makes the person a seller and sends them a push + email.
3. When they next open the app, a **My Shop** tab appears (only for approved sellers). It has:
   - dashboard: orders to pack, ready for pickup, return requests, low stock; sales graph (7/30/90 days) with comparison to the previous period; monthly goal progress bar; money on hold / ready to pay out / paid out; best sellers
   - **Add product / My products**: up to 6 pictures, description, category, brand, price, sale price with an end date, options (size/colour) with stock, Live/Hidden/Archived
   - **Business profile**: picture, name, about, phone, address, monthly goal, MoMo or bank details for payouts
   - **Shop orders**: search by order number; Start packing → Packed; "Can't supply"; approve or reject returns
   Sellers get a push notification for every new paid order. Admin-created owners (Shops page) see the tab too.
After updating an existing app project run `npx expo install expo-image-picker` and rebuild the dev client (new native module).

## Phone login (SMS code) and guest browsing
The login screen offers **Phone number** (a 6-digit code texted to the person, no password) and **Email + password**. A "Continue browsing" button closes it: anyone can open the app and browse, search and fill a cart with no account. An account is asked for only at checkout, orders, wishlist and selling.
Supabase sends the code through our `send-sms-hook` function, which texts it with Brevo SMS (Ghana numbers only). One-time setup:
1. Run `007_phone_login.sql` and deploy `send-sms-hook` (command above).
2. Supabase dashboard → Authentication → Sign In / Providers → **Phone**: turn it on. We do not use Twilio; the hook below does the sending. (If the page insists on choosing a provider, pick any: the hook replaces it.)
3. Authentication → **Hooks** → Send SMS → type HTTPS → URL `https://<ref>.supabase.co/functions/v1/send-sms-hook` → generate the secret, then run `supabase secrets set SEND_SMS_HOOK_SECRET="v1,whsec_..."` (paste exactly what the dashboard shows).
4. Authentication → Rate limits: raise "SMS sent per hour" (the default is low and a busy launch day can hit it). Set the code expiry to about 5 minutes (networks can be slow).
5. Your Brevo sender ID `EbenobaGH` must be approved for Ghana. Test with your own number before the client sees it.
A person who signs up by phone and another by email are separate accounts, even with the same number (we can add account linking later). Phone sign-ups have no email, so they get SMS and push updates only.

## Updating the app code
The runnable app is `app-src/ebenoba-app` (made by `setup.sh`), but the source of truth is `app-src`. After copying new files into `app-src`, run `bash sync-app.sh` in Git Bash from the main folder. It copies them into the runnable app and checks the result. Then `cd app-src/ebenoba-app && npx expo start -c`.

## Brevo (email codes + order emails)
1. Brevo account → *Senders, domains & dedicated IPs* → add and verify the sender address (e.g. orders@yourdomain.com).
2. *SMTP & API* → create an **API key** (for order emails) and note the **SMTP** login/key (for the sign-up code).
3. Supabase → Authentication → *SMTP Settings* → enable custom SMTP: host `smtp-relay.brevo.com`, port `587`, the SMTP login and key from Brevo, sender = the verified address.
4. Supabase → Authentication → *Email Templates* → **Confirm signup**: put `Your Ebenoba GH code is {{ .Token }}` in the body (remove the `{{ .ConfirmationURL }}` link). Authentication → Providers → Email: *Confirm email* ON, *OTP length* 6.
5. Secrets for the order emails: `supabase secrets set BREVO_API_KEY=xkeysib-... EMAIL_FROM="Ebenoba GH <orders@yourdomain.com>"`, then redeploy `send-notifications`.

## Google sign-in
1. Google Cloud Console → APIs & Services → OAuth consent screen (External), then Credentials → *Create OAuth client ID* → **Web application**. Authorised redirect URI: `https://<your-project-ref>.supabase.co/auth/v1/callback`.
2. Supabase → Authentication → Providers → Google → paste the Client ID and Secret, enable.
3. Supabase → Authentication → URL Configuration → add to *Redirect URLs*: `ebenoba://**` and (for Expo Go testing only) `exp://**`.

## Messages, fonts and linked accounts (update 6)
- **Themed messages.** Screens import `Alert` from `src/components/Dialog` (same shape as React Native's `Alert.alert`). No buttons gives a toast that slides in and fades; buttons give a themed dialog. `<DialogHost />` is mounted once in `app/_layout.tsx`. Also available: `toast()` and `confirm()`.
- **Fonts.** Poppins for bold text, Inter for the rest, applied through `Text` and `TextInput` in `src/components/Text.tsx` (import those instead of the React Native ones). One-time install: `npx expo install expo-font @expo-google-fonts/inter @expo-google-fonts/poppins`.
- **Linked accounts.** Account tab, "Ways to sign in": add email + password, a phone number, or Google to the same account. Run migration `010_link_accounts.sql` so a new email or phone is copied to the profile. In Supabase: Authentication, Sign In / Providers, turn on **Allow manual linking**; Authentication, Emails, Templates, **Change Email Address**: the body must contain `{{ .Token }}` so people get a 6-digit code. Adding a phone sends an SMS, so it needs the Brevo SMS sender ID to be approved.

## Customer status emails
Every package step sends the customer a push and an email (SMS too on the shipping steps): payment received, shop preparing, packed, rider assigned, shipped, picked up and on its way (with the delivery code for our riders), ready for pickup, delivered, cancelled. The email has a five-step progress strip. Wording and channels: `supabase/functions/_shared/templates.ts`. If a customer did not get a message, run in the SQL Editor:
`select id, kind, status, attempts, last_error, created_at from notification_outbox order by id desc limit 20;`
`last_error` shows why (for example an unverified sender in Brevo). After editing `templates.ts`, redeploy: `supabase functions deploy send-notifications --no-verify-jwt`. Needs migration `011_status_emails.sql`.

## Delivery options
Customers pick ONE method and ONE time for the whole order. Ghana: Ebenoba Rider, Shaq Express, Seamless Courier Service. Other countries: FedEx (only countries in an active zone).
Price = base x method factor x time multiplier; international base = zone base + per-kg x weight (sellers enter product weight). Everything is editable in the admin dashboard under **Delivery options**; the seeded FedEx zones and prices are placeholders.

## Product photos
Every product needs one picture **in the box** and one **out of the box / in use** before it can go Live, plus up to 4 extra views. Tapping an offer banner opens the list of products it applies to.

## Delivery PIN
Every package gets a 4-digit code that only the buyer can see (order screen in the app, and in the "on its way" SMS for our own riders). The rider enters it on the rider site to confirm delivery; the server checks it. 5 wrong tries lock the package. In the admin order page you can see the code, see failed tries, and press **New code / unlock**. Third-party couriers and pickups have no code: you mark those delivered by hand. After running 006, redeploy `send-notifications` (the SMS wording changed).

## Colour system
Crimson = brand, buttons, sale. Navy = structure and "we're preparing it". Teal = delivery and trust. Gold = stars, featured, needs attention. Green = success only. Small text on tinted backgrounds uses the darker `*Text` shades (contrast 4.5:1 or better). Edit in `app-src/src/lib/theme.ts` and `web/app/globals.css`.

## Tests
`bun test supabase/functions/_tests` runs 31 tests for the webhook signature, amount checks, idempotency, checkout errors and notification retries.

## What works now vs. what is still to build
| Done | Next |
|---|---|
| Buyer app + My Shop tab: browse, search, product page ("Sold by"), wishlist, cart, address, **checkout via Paystack**, orders + live tracking, consent-based tracking, recommendations, push token | Seller web version, bulk product upload, seller-created brands |
| Admin: overview, orders, shops + owners, products, riders, promotions, returns, complaints, earnings, settings | Live rider tracking, cars, account linking (phone + email), web storefront link |
| Server: atomic order creation, Paystack webhook, SMS/email/push on status change, capped promo pushes | Automatic Paystack split payouts and refunds (currently recorded manually by admin) |

**Not yet verified by me:** a real `npm install` / `expo start` / `next build` (my workspace could not reach the npm registry), the Edge Functions on a live Deno runtime, and Brevo SMS delivery to Ghana. Run the app and one test order on your machine before showing the client.

## Update 8: Smart Add
Seller photographs a product (up to 5 pictures); Claude drafts title, description, category, specs and weight (only if printed). The seller fills price/stock and ticks "I have checked every detail". Publish stays greyed out until everything required is filled.
1. Run `supabase/migrations/013_smart_add.sql` in the Supabase SQL editor.
2. `supabase secrets set ANTHROPIC_API_KEY=sk-ant-...` (optional `SMART_ADD_MODEL=claude-sonnet-5-5`; default is `claude-haiku-5-5`).
3. `supabase functions deploy smart-add` (keep JWT verification ON).
4. Copy the app files, then `bash sync-app.sh`, then rebuild/reload the app.
5. Admin dashboard → Settings: `smart_add_monthly_free` (per shop) and `smart_add_daily_cap`.
6. Official store: run `014_official_store.sql` (marks ebenoba.official@gmail.com's shop official: no Smart Add limits, 0% commission).

## Update 9: seller payouts
Flow: sales are held for the return window (default 7 days) -> every **payout day** (default Wednesday) a batch prepares one payout per shop that is owed at least the **minimum** (default GH₵20) and has complete payout details that were not changed in the last 48 hours -> you open **Admin → Earnings & payouts** and click **Approve & send** (Paystack Transfer), or pay by hand and click **Paid by hand**.
1. Run `supabase/migrations/015_seller_payouts.sql`.
2. `supabase functions deploy payouts` (WITH JWT verification) and `supabase functions deploy paystack-webhook --no-verify-jwt`.
3. In the Paystack dashboard: Settings → Webhooks already points at paystack-webhook; transfer events (transfer.success / failed / reversed) arrive on the same URL. Settings → Preferences: switch OFF "Confirm transfers before sending" (otherwise every transfer waits for an OTP).
4. Schedule the weekly batch once, in the SQL editor: `select cron.schedule('weekly-payout-batch', '0 7 * * *', 'select public.create_payout_batch()');` (it runs daily but only acts on the payout weekday). Check `release-earnings` is scheduled too.
5. Settings in admin Settings: `payout_weekday` (1 Mon … 7 Sun), `payout_min`, `payout_hold_days`, `payout_details_hold_hours`.
6. `bash sync-app.sh`, rebuild/reload the app. Sellers: Shop tab → Money → "Payout details" and "Earnings and payouts" (with Export).
Transfers need a funded Paystack balance and, for live mode, Transfers enabled on the account.
Update 9b: run `supabase/migrations/016_payout_notices.sql` too. Sellers now get a push + email (and SMS once live) when a payout is sent, and when a payout is reversed by Paystack the payout goes back to "Failed" on the admin page, the seller is told to check their details, and their money is theirs again.

## Update 11: SMS through mNotify
SMS (login codes, order updates, payout notices) is sent through mNotify by default. Email stays on Brevo.
1. `supabase secrets set MNOTIFY_API_KEY=<key from the mNotify dashboard>` and `supabase secrets set SMS_SENDER_ID=EBENOBA` (the sender ID exactly as approved).
2. Redeploy: `supabase functions deploy send-notifications --no-verify-jwt` and `supabase functions deploy send-sms-hook --no-verify-jwt`.
3. To go back to Brevo SMS: `supabase secrets set SMS_PROVIDER=brevo`.

## Update 12: the website store (same shop as the app)
The website (Next.js, in `web/`) now has the full buyer store: home, search and categories, product pages (search-engine friendly), cart, checkout with Paystack, orders and tracking, wishlist, account and sign-in. It uses the same Supabase project as the app, so accounts, orders, wishlist and addresses are the same on both. The cart is now stored in the database for signed-in people and follows them between phone and website.
1. **Delete `web/app/page.tsx`** (the old redirect). The new home page is `web/app/(store)/page.tsx`; keeping both stops the build.
2. Run `supabase/migrations/017_synced_cart.sql`.
3. Vercel → project → Settings → Environment Variables: add `NEXT_PUBLIC_SITE_URL` (the site address, no trailing slash). Redeploy.
4. `supabase secrets set WEB_ORIGINS=https://your-site-address` (comma-separate several), then `supabase functions deploy checkout`. This lets Paystack send buyers back to their order page.
5. Supabase → Authentication → URL Configuration: set Site URL to the website address and add `https://your-site-address/**` to Redirect URLs (needed for Google sign-in on the website).
6. App: copy `src/state/cart.tsx`, run `bash sync-app.sh`, rebuild/reload. Guest carts on the phone are moved over automatically.
Staff: admins and riders still use `/login`; `/admin` and `/rider` are unchanged.

---
## Update 13: Seller centre on the website

Sellers can now run the shop from a computer at `/seller` (same data as the app, so both stay in step):
Overview (sales chart, to-do tiles, money), Products (list, search, filters, add/edit with all rules of the app),
Smart Add (pictures to drafted listing, then checked and published), Orders (pack, ship-ready, cancel, returns approve/reject, live updates),
Earnings and payouts (balances, sales and payout history, CSV download), Payout details (mobile money or bank) and Shop profile.
Buyers who open `/seller` see the "Sell on Ebenoba GH" application form.

Install: unzip over the project, then run `cd web && npm run build` once to check. Push to GitHub; Vercel redeploys.
No new SQL and no new functions. Nothing else changes.
Pictures: "Upload a clear photo" or "Take a clear picture" (camera on phones and laptops).

### Update 13b: Duplicate product and spreadsheet upload (web seller centre)
- **Duplicate**: on Products (button on each product) or inside an edit page. Opens a new, unsaved product filled from the old one (same pictures, options, details). Stock is left empty on purpose. Nothing exists until Publish is pressed.
- **Upload a spreadsheet** (`/seller/bulk`): template download, list of categories and brands, up to 200 products per file, every row checked before anything is saved, products arrive as Hidden drafts, failed rows are rolled back and reported. No SQL or function changes.

---
## Update 14: 48-hour delivery, rider limits, packed size, banner, terms
Run `supabase/migrations/018_delivery_rules.sql` in the SQL editor, then `supabase functions deploy checkout`.
- Same-day delivery is switched off. A "48 hours" speed (1 to 2 days, price multiplier 1.3 as a placeholder) replaces it. Set the real multiplier in Admin > Delivery.
- Ebenoba Rider is unavailable when the order is over 15 kg, an item is larger than 55 x 45 x 45 cm (turned any way), or the items together are too bulky. It stays in the list, greyed out; tapping it explains why. The server refuses it too, so it cannot be forced.
- The limits are in Admin > Settings: rider_max_weight_kg, rider_max_length_cm, rider_max_width_cm, rider_max_height_cm.
- Products now have a packed size (length, width, height in cm) in the app, the website and the spreadsheet upload. It is required to go Live. Products without a size are judged by weight only.
- Website: new home banner text with "T&Cs apply" linking to the new /terms page (draft, needs legal review).
- Rebuild the app for the new fields (`bash sync-app.sh`, then a new EAS build or OTA update).

## Update 15: delivery time from the route (48 hours = Kumasi)
Run `supabase/migrations/019_route_delivery_times.sql` after 018, then push to GitHub (website) and run `bash sync-app.sh` (app).
- Delivery time = days from the shop to the Kumasi hub + hub handling + days from the hub to the customer. Anything in Kumasi is 0 days from the hub.
- A speed is offered only if the route can meet it. 48 hours therefore appears only for Kumasi to Kumasi (and very near). Accra to Kumasi starts at 3 days; far north routes start at 1 week.
- Checkout shows dates ("Arrives Sat 12 Dec - Mon 14 Dec"). Sundays and holidays are skipped; orders after the cut-off hour (default 2 pm) start the next working day.
- Admin > Delivery: days to the hub per region, holidays. Admin > Settings: hub_handling_min_days, hub_handling_max_days, order_cutoff_hour.
- The day figures are placeholders until checked against real courier times.

## Update 16: reviews, delivery date on product pages, fast browsing for 10,000+ products

**Run first (Supabase SQL editor, after 019):** `supabase/migrations/020_reviews_estimates_scale.sql` (whole file).

**Then:** push the `web/` changes to GitHub (Vercel redeploys), run `bash sync-app.sh` and make a new app build.

What it does, in plain words:
- **Browsing in pages of 30.** Home ("More to explore"), search and the seller product list load 30 items at a time and fetch the next 30 when the shopper nears the bottom, on the website and in the phone app. A database function (`catalog_page`) keeps each page fast with 20,000+ products (tested: about 3 to 20 milliseconds per page). Price sorting uses the seller's current price (platform campaign discounts are not applied to the sort order).
- **Estimated delivery date on every product page.** Uses the signed-in customer's default address, or a region/town picked on the page (remembered on that device). Shows the fastest available method, date range and the lowest delivery fee; exact figures are confirmed at checkout.
- **Reviews.** Only customers who received the item can review it (star rating plus optional comment, editable for 14 days). Names are shortened ("Kofi M."). The product page shows the average, a star breakdown with filters and "Show more". Sellers reply from Seller centre, Reviews. Admin can hide a review from Admin, Reviews. Hidden reviews do not count towards ratings.
- **Admin pages at scale.** Shop balances and rider statistics are now computed in the database, so they stay correct beyond 1,000 rows.

Not included yet: photos in reviews, notifying sellers of new reviews. Search now matches product titles and keywords (not full descriptions). Hub travel days, holidays and the 48-hour price multiplier remain placeholders to confirm.

## Update 16b: final inspection fixes
Run `supabase/migrations/021_fk_indexes.sql` in the SQL editor (extra indexes, safe to run). The app now shows "Product not available" / "Order not found" instead of loading forever when an item was removed. Push the web changes and run `bash sync-app.sh`.

## Update 17: "You seem to be offline" screen
When the internet is missing or too weak to reach the server, the app and the website show a full-screen "You seem to be offline" message with a **Try again** button. The connection is re-checked automatically (every 4 seconds while offline), and as soon as it is back the current screen reloads by itself. Push the web changes, run `bash sync-app.sh` and make a new app build (no database changes).

Update 17 also adds an illustration to the offline screen (`web/public/offline.svg`, `app-src/assets/offline.png`): the cart tipped over with its E on the ground.

## Update 18: Shopping assistant (chat with a professional sales person)

**What it is.** A chat in the phone app (the **Ask** button on Home, "Ask the assistant about this product" on product pages, Account → Shopping assistant). It finds and compares products from the live catalogue, answers product questions (specifications, stock, reviews, delivery date to the shopper's default address), offers an **Add to cart** button (always needs a tap; it never adds or buys by itself) and explains the shopper's own orders. Tone: polished and professional, no pressure tactics, never invents prices, discounts or dates. It cannot take payments, change addresses or issue refunds.

**Conversation starters.** Every few hours the assistant may open a chat by notification: a price drop on a product the shopper viewed, or a question about a category they browse. Rules (enforced in the database): not during quiet hours, at most one every 3 days, not within a day of an offer notification, never the same product/category twice in 14 days, only shoppers with offer notifications on and browsing personalisation allowed. In Account the shopper can **pause 1 day / 1 week** or switch starters **Off** completely (the chat itself can still be opened). These messages cost nothing (no AI call).

**Cost control.** Ebenoba pays. Each shopper has a daily message limit (default **30**, change in Admin → Settings: `assistant_daily_limit`). Default model is `claude-haiku-5-5` (low cost); set secret `ASSISTANT_MODEL=claude-sonnet-5-5` for more natural conversation at higher cost. Token use per shopper per day is recorded in the `assistant_usage` table (Supabase → Table editor) so cost can be watched.

**To apply:**
1. SQL editor: run `supabase/migrations/022_assistant.sql` (after 021).
2. `supabase secrets set ANTHROPIC_API_KEY=...` (already set if Smart Add works) and optionally `ASSISTANT_MODEL=...`.
3. `supabase functions deploy assistant` (JWT check ON) and `supabase functions deploy assistant-nudges --no-verify-jwt`.
4. Schedule the starters (SQL editor, same pattern as promo-notifier; 10:00, 14:00 and 18:00 Accra time):
```sql
select cron.schedule('assistant-nudges','0 10,14,18 * * *', $$ select net.http_post(
  url:='https://<ref>.supabase.co/functions/v1/assistant-nudges',
  headers:='{"x-cron-secret":"<CRON_SECRET>"}'::jsonb) $$);
```
5. Run `bash sync-app.sh` and make a new app build.

**Privacy.** Chat history is stored per shopper, readable only by that shopper, and can be cleared with the bin icon in the chat. Add a line about the assistant to the privacy policy (messages are processed by Anthropic to produce answers).
**Not included yet:** website version, voice, photo questions, admin screen for assistant cost (use the table for now).

**Update 18b (assistant button).** The Ask button on Home is now a floating crimson round button with two gold eyes that glow in changing patterns (together, alternating, quick blinks, winks, slow breathing). It can be dragged anywhere; on release it slides to the nearest left or right edge, and the position is remembered on that phone. A tap opens the chat. File: `app-src/src/components/AssistantFab.tsx`.

## Update 19: Returns (item broke in transport, proven by a photo with the rider)

**The rule.** A return is accepted only when an item broke while being transported. The customer must report it at delivery, with a live camera photo of the **delivery rider holding the broken item, the rider's face clearly visible**. No other return reason exists (the old "changed my mind / defective / wrong item" options are gone; the seller's "customers can return this item" switch was removed).

**Customer flow (app, Orders → the order).** While the package is out for delivery, or for 120 minutes after delivery is confirmed (setting `return_report_minutes`), the package shows **"Item broke in transport? Report it"**. The screen explains the three steps, opens the **camera only** (no gallery), accepts up to 2 extra close-ups, and sends the report. The photo is checked automatically (advisory): a clear failure (no face, item not held, damage not visible, photo of a screen) asks for a retake with reasons. After 2 failed tries the customer may send it for review by a person; if the automatic check is unavailable, the report goes to a person automatically. At most 8 tries per package.

**What happens next.** The shop owner is notified (push) and sees the photo in My Shop → Orders → Returns (app and website); the shop approves or rejects within 48 hours (reject needs a reason). A rejected report can be appealed to Ebenoba GH. Admin → Returns shows the photo, the rider's name, the automatic check result and a "needs a person to check the photo" flag; admin sets the refund amount and status. The customer gets push/email notices for approved, not approved and refunded. **While a report is open the rider cannot confirm delivery** (the rider page explains why) so a damaged package is never marked delivered by mistake. Money refunds are still paid from the Paystack dashboard.

**To apply:**
1. SQL editor: run `supabase/migrations/023_returns.sql`.
2. `supabase functions deploy return-request` (JWT check ON). `supabase functions deploy send-notifications --no-verify-jwt` (new notice wording).
3. Optional cost secret: `RETURN_CHECK_MODEL` (default `claude-haiku-5-5`). Uses the existing `ANTHROPIC_API_KEY`; without it every report goes to manual review.
4. Push the web changes; run `bash sync-app.sh`; make a new app build (the camera permission text changed).

**Privacy and riders.** The photo shows the rider's face. It is stored in a private bucket (seen only by the customer, the shop owner for that return, and admin), sent to Anthropic for the automatic check, and used only to decide the return. Riders should be told about this when they are onboarded, and the privacy policy should mention it.
**Not included yet:** automatic refunds through Paystack, a rider-side statement, return pickup scheduling.

## Update 20: Refunds through Paystack (admin website only)

**What it does.** In Admin → Returns, open an approved return. A "Refund to customer" panel shows what was paid, the most that can be refunded and any earlier attempts. Choosing the amount and pressing "Refund customer via Paystack" sends the money back to the customer's original payment method. The customer is notified automatically when it completes. Payouts to sellers already go through Paystack Transfers from Admin → Earnings.

**What is refunded.** Only the price of the item(s). The delivery fee is never refunded: if Kofi paid GH₵30 for an item plus GH₵20 delivery, the refund is at most GH₵30.

**Who bears the cost.** By default the loss is shared: half the seller, half Ebenoba GH. Admin can instead choose "Ebenoba GH pays all" or "Seller pays all". The seller's half is deducted from their balance (in proportion to what they earn from the item) once the refund completes.

**Safeguards.** Only one refund per return; the amount cannot exceed the item or the amount paid; a return cannot be marked "refunded" by hand any more, only by a real refund.

**Apply.**
1. Supabase SQL editor: run `supabase/migrations/024_refunds.sql`.
2. `supabase functions deploy refunds` (sign-in required, default).
3. `supabase functions deploy paystack-webhook --no-verify-jwt`.
4. Paystack dashboard → Settings → API Keys & Webhooks: the existing webhook URL receives refund events automatically; confirm it is saved.
5. Push to GitHub (Vercel redeploys). No new app build is needed.

**Notes.** Test with Paystack test keys first. Refunds can take up to 10 business days to reach the customer. If Paystack reports "needs attention" (bank details required), complete it in the Paystack dashboard, then press "Mark as paid" on the page. "Check status" re-reads the state from Paystack.

**Seller terms.** The public Terms page (web/app/(store)/terms) now has section 5A "Refunds and sellers" stating the 50/50 split, and section 4 states that refunds cover the item price only (delivery not refunded). Legal review is still advised.

## Update 21: Smarter assistant, smarter Smart Add, screens that respect the phone's buttons

**Crash fixed.** Dragging the floating assistant button threw "Attempting to run JS driven animation on animated node…". The button now uses two separate layers (moving and squashing), so the error is gone.

**Assistant (Ebo).** Now answers like a person: follows "the second one", "something cheaper", "in black" (product cards shown earlier are passed back to it with their ids), replies in the shopper's language when confident, gets straight to the answer, and keeps 30 messages of history instead of 16. It also keeps short saved notes about the shopper (budget, brands, who they shop for) in the new table `assistant_memory`; "Clear" in the chat deletes both the chat and these notes. Default model is now `claude-sonnet-5-5` (more natural, costs more than Haiku). To save money: `supabase secrets set ASSISTANT_MODEL=claude-haiku-5-5`.

**Smart Add.** Reads packaging in any language or script (translates to English), describes the product directly instead of narrating the photo ("printed on the box…" is no longer allowed), and remembers the seller's last 8 listings so brand spelling, categories and spec names stay consistent (never copying facts). Default model is now `claude-sonnet-5-5`; `SMART_ADD_MODEL=claude-haiku-5-5` goes back to the cheaper one.

**Phone buttons and keyboard.** New `KeyboardInset.tsx` measures the phone's navigation bar live: screens sit on the bar when it is there and reach the bottom edge when it is hidden or absent. When the keyboard opens, the whole screen (the chat message bar included) rises just above it, and the tab bar hides while typing. Product page "Add to cart" bar and the seller "Smart Add / Add by hand" buttons lift above the nav bar too.

**Apply.** 1. Run `supabase/migrations/025_assistant_memory.sql`. 2. `supabase functions deploy assistant` and `supabase functions deploy smart-add`. 3. `bash sync-app.sh`, then `npx expo start -c` (JS only, no new build is needed unless a store build is wanted). Test the keyboard and nav bar on a phone with 3-button navigation and one with gestures.

## Update 23: Precise delivery addresses with a map pin

**What customers enter (Ghana):** Region, City, Town / neighbourhood, Street name, Address line 1 (house or building number and name), Address line 2 (optional: describe where they are with the nearest landmarks), optional Ghana Post digital address, and a **map pin**. The pin is required: a full-screen OpenStreetMap map with a fixed red pin; the customer drags the map until the pin is on the door, or taps "Use my current location" and then adjusts. The pin only counts once the map is zoomed in to street level. Existing addresses without a pin show "Pin this address on the map (needed for delivery)" at checkout, and payment is blocked until it is pinned. International addresses keep the simple form.

**What the rider sees (website, Rider page):** every field in a table, the landmark description, the pinned coordinates, a small map with the marker, a "Navigate to the pin" button (opens Google Maps directions to the exact point) and Call. If an old order has no pin the rider is told to call the customer. Admin → Order detail also shows the details and an "Open pinned location" link.

**Apply.**
1. Run `supabase/migrations/026_address_details.sql` (adds the new columns and makes new orders carry them; safe to run twice).
2. Push the web changes to GitHub (Vercel redeploys).
3. App: `bash sync-app.sh`, then in `app-src/ebenoba-app` run `npx expo install react-native-webview expo-location`, copy `app-src/app.json` over the app's `app.json` (location permission text), and **make a new app build** (two new native modules).

**Notes.** The map uses the free OpenStreetMap tile server, which is fine for launch. Heavy traffic needs a paid tile provider (MapTiler, Mapbox, Stadia) and one changed URL in `MapPinPicker` (app and web). Region and city only decide where the map first opens (a small list of Ghana cities is built in; the rest fall back to the regional capital). Privacy policy: location pins are collected as part of the delivery address, which the policy already covers.

## Update 26: Varied home page, phone-width fixes, keyboard lift

**Home page variety (app and website).** The same product no longer appears in Featured, Hot deals, New arrivals and More to explore. Each row first takes products no earlier row used and reuses at most 2 if there are not enough (small shops still fill every row). "More to explore" hides what the rows above already showed. Rows are shuffled with a seed that changes daily (and per shopper), stable during the day. New rows: Top rated by shoppers, Under GH₵100, and two "Popular in <category>" rows. Code: `lib/homeMix.ts` (app and web copy). Website Home also gained Hot deals.

**Website on phones.** One wide row (the strip of product thumbnails) stretched the page past the screen, so phones zoomed out and cut the layout off. Fixed with `min-width: 0` on grid children, a clip on horizontal overflow, wrapping of long words, tighter spacing under 420 px and a 2-column grid down to 320 px. Verified in a headless browser at 320, 360 and 412 px (page width equals screen width).

**App.** The message bar did not lift enough on phones with a navigation bar: Android reports the keyboard height without the navigation bar the keyboard sits above, so the bar is now added back. The chat also scrolls to the newest message when the keyboard opens. Text size is capped at 120 % of the normal size so phones set to "large text" no longer break layouts.

**Apply.** Website: push to GitHub. App: `bash sync-app.sh` then `npx expo start -c` (no new build needed). No database or function changes.

## Update 27: Home screen speed

**Causes found.** (1) The Home screen waited for about 12 requests in 4 rounds (categories, sub-categories, one request per category row, personal picks) before showing anything, and repeated all of them every time the Home tab was opened again, for example when coming back from a product page. (2) "More to explore" drew every product in one plain list, so after a few screens of scrolling hundreds of tiles were alive at once. (3) Photos were decoded at full size, and the assistant button's eyes kept animating while another tab was showing.

**Fixes.** The first screen now needs 4 quick requests and appears as soon as they arrive; category rows and "Picked for you" load afterwards in the background. The result is kept for 2 minutes, so coming back to Home is instant (pull down to refresh at any time). Home is now one virtualised list: only the tiles near the screen exist. Photos are decoded at tile size, tiles are not redrawn unless they change, the first page is 40 products instead of 60, and the eyes animate only while Home is showing.

**Apply.** `bash sync-app.sh`, then `npx expo start -c`. No database or function changes.

## Update 28: Buy now, and sample data removal

- **Buy now** (web) opens checkout for that one product only (`/checkout?buy=<variant>&qty=<n>`). Signed-out shoppers go to sign in first and land back on that same checkout. The rest of the cart is left untouched, and only the purchased item leaves the cart after payment.
- `supabase/migrations/027_remove_sample_data.sql`: run once in the Supabase SQL editor. It removes the three sample shops (Kumasi Gadgets, Accra Home Hub, Sole Street GH), their random-picture products and the "Welcome Week" campaign. Real shops are not touched.

## Update 29: Verification codes no longer create registered users

Requesting an SMS/email code made Supabase Auth add a placeholder row to `auth.users`, and that row immediately got a profile, so the person looked registered. `supabase/migrations/028_profile_only_when_verified.sql` creates the profile only once the phone/email is confirmed (Google sign-ins arrive confirmed, so they are unaffected), and removes existing unverified placeholders. Run it once in the Supabase SQL editor; no app or function changes.

## Update 30: Packing slips

When a seller taps **Packed — ready to ship**, the packing slip opens (also available later from the **Packing slip** button on the order).
- The slip shows the order number in very large type, **Fulfilled by** the shop, order date, package x of y, the buyer's name, phone and full address, the delivery method and expected date, and a tick-list of items with SKU and quantity. No prices and no delivery code are printed.
- It is read-only. A wrong detail is reported with **Something on this slip is wrong**; it appears for the admin under **Admin → Slip flags** (and as a notice on the Overview). The admin checks the order and closes the flag.
- **App:** view, **Print slip** (phone print dialog) and **Save as PDF** (share/save). Needs `npx expo install expo-print expo-sharing` once and a new build (`bash sync-app.sh` reminds you).
- **Web:** a print-ready page; **Print slip** opens the browser print window, where "Save as PDF" downloads it. No extra packages.
- Database: run `supabase/migrations/029_packing_slips.sql` (table `packing_slip_flags`, functions `packing_slip`, `flag_packing_slip`, `resolve_slip_flag`).

## Update 31: Emails for shop owners and admins

1. **New order → email to the shop owner** (as well as the app push), so web-only sellers are told too.
2. **Flagged packing slip → email + push to every admin.**
3. **Evening reminder:** every day at 18:00 (Accra time) each shop owner with orders that have been paid but not started for more than 24 hours gets one email + push listing them (at most one a day).

Apply:
- Run `supabase/migrations/030_seller_admin_emails.sql` in the SQL editor. If it prints "pg_cron is not enabled", schedule the reminder by hand: `select cron.schedule('seller-overdue-reminders','0 18 * * *','select public.queue_overdue_order_reminders()');`
- Redeploy the worker (new wording and email button): `supabase functions deploy send-notifications --no-verify-jwt`
- Optional secret for the email button link: `supabase secrets set SITE_URL=https://shopebenoba.com` (this is the default).
- Test the reminder now: `select public.queue_overdue_order_reminders();` then check `select kind, status, last_error from notification_outbox order by id desc limit 5;`

## Update 32: Buy now in the app, review alerts, slip QR code, delivery switches, noindex

- **App "Buy now"**: on a product, *Buy now* checks out only that product. Signed-out shoppers are sent to sign in and then land on that checkout. The rest of the cart is untouched.
- **Seller review alerts**: when a product gets a review the shop owner gets a push + email. In **My Shop → Products**, a product with reviews shows **View reviews (n)** (with "· n new" until opened). The Reviews screen (app and web) lets the seller read each review and post one public reply.
- **Buyer review reminder**: 10 hours after a package is delivered, each buyer who has not reviewed gets "How was “product”?" (push + email, once per package, text-only reviews). It runs hourly.
- **Packing slip QR code**: the slip now carries a QR code that opens `shopebenoba.com/scan/<package>`. It needs a sign-in and sends the person to the right screen (admin → the order, seller → the slip, rider → the rider page, buyer → their order). Nobody else sees anything. The app uses a small QR library that is included in the files, so nothing extra needs installing. The web uses `qrcode-generator` (already in `package.json`; Vercel installs it).
- **Delivery methods**: Admin → Delivery options now has a clear *Available / Unavailable* label with a *Switch off / Switch on* button per method. A switched-off method disappears from checkout and the server refuses orders with it.
- **Search results**: the sign-in, cart, checkout, account, orders and saved-items pages now carry a "noindex" tag, and `robots.txt` no longer blocks them so Google can read that tag.

Apply: run `supabase/migrations/031_review_alerts.sql` (if it says pg_cron is not enabled, schedule by hand: `select cron.schedule('review-reminders','15 * * * *','select public.queue_review_reminders()');`), redeploy `supabase functions deploy send-notifications --no-verify-jwt`, copy the files, push to GitHub, `bash sync-app.sh`, new app build is not needed for these (JS only).

### Update 33
Admins and riders who sign in on the normal web sign-in page are now sent straight to /admin or /rider.

### Update 34
Maintenance switch + payment note. Run `supabase/migrations/032_maintenance_mode.sql`, redeploy `checkout` (`npx supabase functions deploy checkout`), push to GitHub, `bash sync-app.sh`.
- Admin → Settings has a "Maintenance mode" card: one button pauses checkouts for everyone except admins (who can still test); the message shoppers see is editable.
- Shoppers can still browse, search and chat with Ebo. Payments already in progress still complete.
- Cart and checkout (web and app) show the notice; Pay is disabled; the server refuses too (so old app builds are blocked as well).
- Checkout shows "All payments are temporarily powered by Ase Studio."

### Update 35
Opening splash + Android download page. Run `supabase/migrations/033_app_download.sql`, push to GitHub, `bash sync-app.sh`.
- App: `AnimatedSplash.tsx` (logo settles in, crimson bar fills, fades out) shown over the app at launch.
- Web: `/download` page (reasons to use the app, install steps), a footer-menu link, and a slim banner for Android visitors once a link is set.
- Admin → Settings → "Android app download": paste the direct .apk link (+ optional version). Empty = button shows "coming soon".
- Build the APK: inside `app-src/ebenoba-app` run `npx eas-cli build -p android --profile preview` (uses `eas.json`, which `sync-app.sh` adds). Download the .apk from the Expo link, upload it to Supabase → Storage → `downloads` (public bucket; free plan limit 50 MB per file), copy its public link into Admin.

### Update 36
App → Account: admins and riders get an "Open the admin/rider portal" row that opens shopebenoba.com/admin or /rider in the phone browser (signs in once there; the web sign-in sends them to their screen).

### Update 37
SMS for shop owners (new paid order) and riders (a delivery assigned to them). Run `supabase/migrations/034_sms_orders_assignments.sql`, then `npx supabase functions deploy send-notifications`.
- Shop owners: push + email + SMS. Riders: push + SMS (new notification kind `rider_new_assignment`; sent once per assignment, not when the same rider is re-saved).
- SMS uses a shorter text than the push/email (`sms` field in `_shared/templates.ts`) to keep each message to one SMS part.
- Needs the mNotify key to work from any IP (see the 403 error seen on login codes) and SMS credit.
