-- Grant the existing Supabase Auth account owner access to the Beebies Bites admin.
-- This does not create or change the account password. The account must already
-- exist in Supabase Auth and authenticate through the normal sign-in form.
insert into public.profiles (id, display_name, role, is_active)
select id, coalesce(nullif(raw_user_meta_data->>'full_name',''), 'Giddel Otabil'), 'owner', true
from auth.users
where lower(email) = lower('giddelotabil30@gmail.com')
on conflict (id) do update
set role = 'owner', is_active = true, updated_at = now();
