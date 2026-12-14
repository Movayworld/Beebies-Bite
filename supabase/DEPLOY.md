# Beebies Bites: Supabase setup

Project ref: `wxwdyojedjkcpselsblz`

## Why the admin was showing sample values

The old preview URL used `?admin-preview=1`, which explicitly loaded illustrative dashboard numbers. That preview mode has been removed. The live database has the restaurant schema and 35 seeded menu products. The browser configuration must contain the project URL and public anon/publishable key for Supabase Auth and live data reads.

Add the project URL and **public** anon/publishable key to `supabase-config.js`. Never put a service-role key, database password, or Paystack secret in that file. After configuration, open `http://localhost:4173/#admin`, sign in with an invited Supabase Auth user, and give that user an active `owner` or `admin` profile.

## SQL migrations

The management schema migration and seed are already applied to the linked project. The updated menu migration is also applied there. It is safe to run the latest migration again; it updates the three changed combo prices, adds rice to Golden Hour II, and creates the reservations table and its row-level security policies.

Files to run in Supabase SQL Editor, in order, **only when setting up a fresh project**:

1. `migrations/20261209000100_management_foundation.sql`
2. `seed.sql`
3. `migrations/20261210000200_menu_updates_and_reservations.sql`
4. `migrations/20261210000300_product_images.sql`
5. `migrations/20261210000400_site_content_starter.sql`

For the already-linked Beebies project, all five SQL files have been applied. The 35 published product rows and image URLs are in `public.products`; the content migration seeds fourteen editable sections. For a fresh project, run all five SQL files in order.

After inviting the restaurant owner in Supabase Auth, run this SQL with the invited email substituted:

```sql
insert into public.profiles (id, display_name, role, is_active)
select id, 'Restaurant Owner', 'owner', true
from auth.users
where email = 'OWNER_EMAIL'
on conflict (id) do update
set role = 'owner', is_active = true;
```

For the currently configured Beebies Bites admin account, the migration `migrations/20261214000900_assign_initial_owner.sql` assigns the existing `giddelotabil30@gmail.com` Auth user the active owner role. Apply it only after that Auth account exists. It does not create or change the password; set/reset the password in Supabase Auth and enter it only in the secure sign-in form. The site opens that sign-in form when `admin` is entered in either food search box, and the dashboard remains hidden until Supabase verifies both the login and owner role.

## Edge Functions

The payment and order function sources are included:

- `functions/create-order/index.ts` creates a pending order using server-side product prices.
- `functions/init-paystack/index.ts` initializes a Ghana Cedi Paystack checkout.
- `functions/verify-paystack/index.ts` verifies the transaction with Paystack before settling an order.
- `functions/paystack-webhook/index.ts` verifies and processes Paystack webhooks.

Reservations are created and notifications are dispatched through the `create-reservation` Edge Function listed below. Admin access to reservation records remains protected by RLS.

Install and authenticate the Supabase CLI with the account that owns the project, then deploy each function:

```powershell
supabase functions deploy create-order --project-ref wxwdyojedjkcpselsblz
supabase functions deploy init-paystack --project-ref wxwdyojedjkcpselsblz
supabase functions deploy verify-paystack --project-ref wxwdyojedjkcpselsblz
supabase functions deploy paystack-webhook --project-ref wxwdyojedjkcpselsblz
```

Set Paystack secrets in Supabase Edge Function secrets, never in browser files. At minimum, initialize `PAYSTACK_SECRET_KEY` and `APP_SITE_URL`; the functions use Supabase's project URL and service-role key server-side. Configure the Paystack webhook URL to point to `/functions/v1/paystack-webhook`.

The payment functions must be deployed and configured before a real payment can be taken. The storefront continues to show a pending-payment state when this setup is incomplete.

## Ordering, location, reservations, and courier workflows (new)

Apply `migrations/20261211000500_ordering_geo_courier.sql` after the existing migrations. This adds numeric delivery coordinates, server-side Accra polygon checks, the fixed GH₵50 delivery fee, reservation notes/history, notification recipients, and courier access policies. It deliberately starts with an empty delivery polygon: enter the restaurant's verified Accra service boundary in Admin → API Settings before accepting delivery orders. The empty boundary is not an approved service area.

Deploy these functions after the migration:

```powershell
supabase functions deploy create-order --project-ref wxwdyojedjkcpselsblz
supabase functions deploy create-reservation --project-ref wxwdyojedjkcpselsblz
supabase functions deploy update-order-status --project-ref wxwdyojedjkcpselsblz
supabase functions deploy update-reservation --project-ref wxwdyojedjkcpselsblz
supabase functions deploy assign-courier --project-ref wxwdyojedjkcpselsblz
supabase functions deploy invite-courier --project-ref wxwdyojedjkcpselsblz
supabase functions deploy courier-update-delivery --project-ref wxwdyojedjkcpselsblz
supabase functions deploy save-integration-secret --project-ref wxwdyojedjkcpselsblz
supabase functions deploy test-integration --project-ref wxwdyojedjkcpselsblz
supabase functions deploy retry-notification --project-ref wxwdyojedjkcpselsblz
```

Set an encryption key for the provider keys managed in Admin → API Settings. Generate a random 32-byte key and store the base64 output as a Supabase Edge Function secret. Do not put it in frontend files or commit it:

```powershell
$integrationBytes = New-Object 'Byte[]' 32
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($integrationBytes)
$integrationKey = [Convert]::ToBase64String($integrationBytes)
supabase secrets set "INTEGRATION_ENCRYPTION_KEY=$integrationKey" --project-ref wxwdyojedjkcpselsblz
Remove-Variable integrationKey, integrationBytes
```

The admin form stores Sailup and Resend credentials encrypted in `integration_secrets`; sender ID and verified sender email are non-secret provider settings. Geoapify's browser key is public by provider design and can be saved in Admin → API Settings. Restrict its allowed origins to the live website and localhost during development. Add and enable business phone numbers and event preferences in Admin → Notification Recipients. Use the real test message form to verify provider delivery. Messages are not considered delivered until real credentials and approved sender details have been configured and the provider accepts the send.

Paystack continues to use `PAYSTACK_SECRET_KEY` and `APP_SITE_URL` Edge Function secrets. Order payment state remains authoritative from Supabase and Paystack verification.

Courier invitations require Supabase Auth email delivery to be configured. Open `courier.html` for the courier-only portal. Invite accounts from Admin → Courier Management and assign deliveries with the Courier selector in the Orders table. Couriers can see only their own assignments and associated delivery coordinates.
