# Beebies Bites: Supabase setup

Project ref: `wxwdyojedjkcpselsblz`

## Why the admin was showing sample values

The old preview URL used `?admin-preview=1`, which explicitly loaded illustrative dashboard numbers. That preview mode has been removed. The live database has the restaurant schema and 35 seeded menu products, but the browser configuration still has an empty `anonKey`. Without the public anon/publishable key, the website cannot call Supabase Auth or read live rows.

Add the project URL and **public** anon/publishable key to `supabase-config.js`. Never put a service-role key, database password, or Paystack secret in that file. After configuration, open `http://localhost:4173/#admin`, sign in with an invited Supabase Auth user, and give that user an active `owner` or `admin` profile.

## SQL migrations

The management schema migration and seed are already applied to the linked project. The updated menu migration is also applied there. It is safe to run the latest migration again; it updates the three changed combo prices, adds rice to Golden Hour II, and creates the reservations table and its row-level security policies.

Files to run in Supabase SQL Editor, in order, **only when setting up a fresh project**:

1. `migrations/20261209000100_management_foundation.sql`
2. `seed.sql`
3. `migrations/20261210000200_menu_updates_and_reservations.sql`

For the already-linked Beebies project, run only step 3 if you need to reapply the latest changes. The 35 product rows are already in `public.products`.

After inviting the restaurant owner in Supabase Auth, run this SQL with the invited email substituted:

```sql
insert into public.profiles (id, display_name, role, is_active)
select id, 'Restaurant Owner', 'owner', true
from auth.users
where email = 'OWNER_EMAIL'
on conflict (id) do update
set role = 'owner', is_active = true;
```

## Edge Functions

The payment and order function sources are included:

- `functions/create-order/index.ts` creates a pending order using server-side product prices.
- `functions/init-paystack/index.ts` initializes a Ghana Cedi Paystack checkout.
- `functions/verify-paystack/index.ts` verifies the transaction with Paystack before settling an order.
- `functions/paystack-webhook/index.ts` verifies and processes Paystack webhooks.

Table reservations do not need an Edge Function: the migration allows a constrained public insert and reserves record reading and status changes to admins.

Install and authenticate the Supabase CLI with the account that owns the project, then deploy each function:

```powershell
supabase functions deploy create-order --project-ref wxwdyojedjkcpselsblz
supabase functions deploy init-paystack --project-ref wxwdyojedjkcpselsblz
supabase functions deploy verify-paystack --project-ref wxwdyojedjkcpselsblz
supabase functions deploy paystack-webhook --project-ref wxwdyojedjkcpselsblz
```

Set Paystack secrets in Supabase Edge Function secrets, never in browser files. At minimum, initialize `PAYSTACK_SECRET_KEY` and `APP_SITE_URL`; the functions use Supabase's project URL and service-role key server-side. Configure the Paystack webhook URL to point to `/functions/v1/paystack-webhook`.

The payment functions must be deployed and configured before a real payment can be taken. The storefront continues to show a pending-payment state when this setup is incomplete.
