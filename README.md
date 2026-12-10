# Beebies Bites

A responsive Beebies Bites restaurant website. The home screen now follows the latest supplied reference: warm gold background, maroon and cream curved brand panel, Beebies logo, top navigation, food search, delivery call to action, original-brand capsule, and social link.

## Run locally

Open `index.html` in a browser, or serve this folder with a local static web server. The preview is available at http://localhost:4173/.

## Website features

- Home navigation for the food menu, combos, about, and contact pages.
- Working food search and delivery request entry point.
- Menu browsing, options, cart, pickup and delivery order requests, table requests, and the kitchen desk.
- Ghanaian food imagery from Pexels on menu and supporting pages.

## Current limits

Orders, bookings, messages, menu edits, and settings are saved only in the current browser. Shared restaurant storage, admin sign-in, restaurant notifications, and online payment still need to be connected before accepting live orders.

## Supabase connection status

Connected to Supabase project `wxwdyojedjkcpselsblz` (eu-west-1) on 2026-12-10:

- `.env` (gitignored) holds `DATABASE_URL` (transaction pooler, port 6543) and `DIRECT_URL` (session pooler, port 5432, used for migrations) plus `SUPABASE_URL=https://wxwdyojedjkcpselsblz.supabase.co`. Never commit `.env`.
- Migration `20261209000100_management_foundation.sql` has been applied (36 public tables) and `supabase/seed.sql` has been run (3 categories, 3 site settings, 35 products). Applied via `supabase db push --db-url "$env:DIRECT_URL"`.
- `supabase-config.js` has the project URL set. Still required before the browser/admin can read data: paste the anon/publishable key from Dashboard → Project Settings → API Keys into `anonKey` there (public and safe for browser use; never put the service-role key in browser code). This could not be fetched automatically because the locally stored Supabase CLI login belongs to a different account (Management API returns 403) — run `supabase login` with the account that owns this project if you want CLI key/function deploys.
- GitHub: pushed to `https://github.com/Movayworld/Beebies-Bite.git` (private, `main`) on 2026-12-10. The remote's original 2-line placeholder README commit was merged in, keeping the full project tree. Future pushes work from this machine via the stored `gh` credential; elsewhere use a fine-grained PAT with Contents → Read and write (and Metadata → Read) for this repo. Do not commit tokens or `.env`.

Still to do before accepting live orders:

1. Paste the anon/publishable key into `supabase-config.js` (above).
2. Invite the owner in Supabase Authentication, then run the profile SQL in step 5 below.
3. Deploy the Edge Functions (`create-order`, `init-paystack`, `verify-paystack`, `paystack-webhook`) and set server secrets (`SUPABASE_SERVICE_ROLE_KEY`, `PAYSTACK_SECRET_KEY`, `APP_SITE_URL`, etc.) with `supabase secrets set`; never expose them in browser code. Test Paystack in test mode first — do not accept live payments until verified.

## Supabase management foundation

The management prompt requires real database-backed admin access and business records. This repository now includes the initial schema, restrictive row-level security policies, public media buckets, order status history, and an authenticated admin sign-in gate. The dashboard reads orders, products, customers, payment records, and website settings from Supabase after a verified owner/admin sign-in.

To connect your own Supabase project:

1. Create a Supabase project and copy its project URL and anon/publishable key.
2. Add those two public values to `supabase-config.js`. Never add a service-role key or payment/email/SMS secret there.
3. Install the Supabase CLI, link this folder to the project with `supabase link --project-ref YOUR_PROJECT_REF`, then apply the schema using `supabase db push`.
4. Run `supabase/seed.sql` once in the Supabase SQL Editor to create the three menu categories, initial site settings, and the client's 35 main dish, extra, and combo products. Add the restaurant's approved food photos in Admin → Media, then assign them to products before publishing.
5. Invite the owner from Supabase Authentication. After the user exists, run this in the SQL Editor, replacing the email:

   ```sql
   insert into public.profiles (id, display_name, role, is_active)
   select id, 'Restaurant Owner', 'owner', true
   from auth.users where email = 'OWNER_EMAIL'
   on conflict (id) do update set role = 'owner', is_active = true;
   ```

The migration is `supabase/migrations/20261209000100_management_foundation.sql`. It creates the management tables, role policies, server-side order pricing, and atomic payment settlement. Deploy the Edge Functions with the Supabase CLI: `create-order`, `init-paystack`, `verify-paystack`, and `paystack-webhook`. Configure `SUPABASE_SERVICE_ROLE_KEY`, `PAYSTACK_SECRET_KEY`, `APP_SITE_URL`, and the other server secrets with `supabase secrets set`; never expose them in browser code. `.env.example` is a names-only deployment checklist, not a file to load into the website.

The admin workspaces cover the connected records for products, categories, media, homepage content, settings, delivery areas, inventory, expenses, promotions, reviews, contact messages, integrations, staff roles, orders, and customers. Some advanced operations still require completion before production, including booking workflow, refunds, scheduled publishing, inventory-to-recipe deductions, message delivery integrations, and full reporting exports. The payment functions cannot run until a Supabase project and Paystack credentials are supplied and deployed; no local preview can verify a real charge. Do not accept live customer payments until the project has been configured and the gateway flow has been tested in Paystack test mode.

## Supabase migration and function deployment

The admin sample-data route has been removed. The real admin route is [http://localhost:4173/#admin](http://localhost:4173/#admin). The Supabase database contains all 35 menu products and the latest combo prices. The browser needs the public anon/publishable key in supabase-config.js before it can sign in or read those records. See [supabase/DEPLOY.md](supabase/DEPLOY.md) for the SQL migration order, owner profile SQL, and exact Edge Function deploy commands.
