-- Bring published combo prices and contents in line with the client's updated menu.
update public.products set price_pesewas=27000,
 description='Assorted jollof rice and fried rice, grilled chicken, and potato chips with peppered gizzard.',
 updated_at=now() where slug='early-bird-two';
update public.products set price_pesewas=35000,
 description='Loaded fries, grilled chicken, assorted jollof, plain rice with vegetable stew, chicken soup, kenkey, waakye, and kelewele.',
 updated_at=now() where slug='golden-hour-one';
update public.products set price_pesewas=30000,
 description='Boiled yam and palava, plain rice with beef sauce, banku and okro, goat light soup, chips with peppered gizzards, and kelewele.',
 updated_at=now() where slug='golden-hour-two';

-- The updated PDF specifies plain rice with beef sauce in Golden Hour II.
insert into public.combo_items(combo_id,product_id,quantity)
select combo.id,rice.id,1
from public.products combo
join public.products rice on rice.slug='plain-rice-only'
where combo.slug='golden-hour-two'
on conflict(combo_id,product_id) do update set quantity=excluded.quantity;

create table if not exists public.table_reservations (
 id uuid primary key default gen_random_uuid(),
 reference text not null unique,
 customer_name text not null,
 customer_phone text not null,
 reservation_date date not null,
 reservation_time text not null,
 guest_count integer not null check(guest_count between 1 and 20),
 dining_area text not null default 'Indoor Dining',
 special_request text not null default '',
 status text not null default 'requested' check(status in ('requested','confirmed','declined','completed','cancelled')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(reservation_date >= current_date)
);
alter table public.table_reservations enable row level security;
drop policy if exists reservations_admin_all on public.table_reservations;
create policy reservations_admin_all on public.table_reservations for all to authenticated
 using(public.is_admin()) with check(public.is_admin());
drop policy if exists reservations_public_create on public.table_reservations;
create policy reservations_public_create on public.table_reservations for insert to anon,authenticated
 with check(status='requested' and length(trim(customer_name)) between 2 and 120
   and length(trim(customer_phone)) between 7 and 30
   and guest_count between 1 and 20
   and reservation_date between current_date and current_date+180
   and dining_area in ('Indoor Dining','Outdoor Dining'));
grant insert on public.table_reservations to anon,authenticated;
grant select,update,delete on public.table_reservations to authenticated;
drop trigger if exists touch_updated_at on public.table_reservations;
create trigger touch_updated_at before update on public.table_reservations
 for each row execute function public.touch_updated_at();
create index if not exists table_reservations_date_idx
 on public.table_reservations(reservation_date,reservation_time);
