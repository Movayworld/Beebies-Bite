-- Additive ordering, delivery-location, reservation, courier and notification foundation.
begin;

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('owner','admin','manager','staff','customer','courier'));

alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check check (status in ('pending_payment','paid','new','confirmed','received','preparing','ready','ready_for_collection','out_for_delivery','delivered','cancelled','refunded'));
alter table public.orders add column if not exists delivery_latitude numeric(10,7);
alter table public.orders add column if not exists delivery_longitude numeric(10,7);
alter table public.orders add column if not exists delivery_formatted_address text;
alter table public.orders add column if not exists delivery_location_metadata jsonb not null default '{}'::jsonb;
alter table public.orders add column if not exists delivery_location_captured_at timestamptz;
alter table public.orders add column if not exists delivery_location_confirmed boolean not null default false;
alter table public.orders add column if not exists cancellation_reason text;
alter table public.orders add column if not exists delivered_at timestamptz;

alter table public.table_reservations add column if not exists customer_email text;
alter table public.table_reservations add column if not exists internal_notes text;
alter table public.table_reservations drop constraint if exists table_reservations_status_check;
alter table public.table_reservations drop constraint if exists table_reservations_status_check1;
alter table public.table_reservations add constraint table_reservations_status_check check(status in ('requested','pending','confirmed','declined','rescheduled','completed','cancelled'));
create table if not exists public.reservation_status_history(
 id uuid primary key default gen_random_uuid(), reservation_id uuid not null references public.table_reservations(id) on delete cascade,
 old_status text, new_status text not null, changed_by uuid references public.profiles(id) on delete set null,
 note text, created_at timestamptz not null default now()
);
create or replace function public.record_reservation_status_change() returns trigger language plpgsql security definer set search_path=public as $$
begin if new.status is distinct from old.status then insert into public.reservation_status_history(reservation_id,old_status,new_status,changed_by) values(new.id,old.status,new.status,auth.uid()); end if; return new; end $$;
drop trigger if exists reservation_status_history_trigger on public.table_reservations;
create trigger reservation_status_history_trigger after update of status on public.table_reservations for each row execute function public.record_reservation_status_change();
drop policy if exists reservations_public_create on public.table_reservations;
create policy reservations_public_create on public.table_reservations for insert to service_role with check(true);
grant insert,select,update,delete on public.table_reservations to service_role;

create table if not exists public.admin_notification_recipients(
 id uuid primary key default gen_random_uuid(), label text not null default '', phone text not null,
 is_active boolean not null default true, is_primary boolean not null default false,
 events jsonb not null default '{"new_order":true,"reservation":true,"payment":true,"cancellation":true,"courier_assignment":true,"delivery_completed":true}'::jsonb,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(phone)
);
create table if not exists public.couriers(
 id uuid primary key default gen_random_uuid(), profile_id uuid unique references public.profiles(id) on delete set null,
 full_name text not null, phone text not null, email text, is_active boolean not null default true,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.delivery_assignments add column if not exists courier_id uuid references public.couriers(id) on delete set null;
alter table public.delivery_assignments add column if not exists assigned_by uuid references public.profiles(id) on delete set null;
alter table public.delivery_assignments add column if not exists assigned_at timestamptz;
alter table public.delivery_assignments add column if not exists completed_at timestamptz;
alter table public.delivery_assignments add column if not exists status text not null default 'unassigned';
alter table public.delivery_assignments add column if not exists courier_name text;
alter table public.delivery_assignments add column if not exists courier_phone text;
alter table public.notification_logs add column if not exists reservation_id uuid references public.table_reservations(id) on delete set null;
alter table public.notification_logs add column if not exists idempotency_key text;
create unique index if not exists notification_logs_idempotency_key_uq on public.notification_logs(idempotency_key) where idempotency_key is not null;
create index if not exists orders_location_idx on public.orders(delivery_latitude,delivery_longitude) where delivery_latitude is not null;
create index if not exists assignments_courier_idx on public.delivery_assignments(courier_id,status);
create unique index if not exists one_primary_notification_recipient on public.admin_notification_recipients(is_primary) where is_primary;

insert into public.site_settings(key,value) values
 ('delivery', jsonb_build_object('fee_pesewas',5000,'allowed_boundary',jsonb_build_object('type','Polygon','coordinates',jsonb_build_array(jsonb_build_array())),'boundary_label','Accra delivery boundary')),
 ('geoapify', jsonb_build_object('enabled',false,'public_key',''))
on conflict(key) do update set value=public.site_settings.value || excluded.value, updated_at=now();

insert into public.notification_templates(channel,template_key,subject,body,is_enabled) values
 ('sms','order_received',null,'Hey {{customer_name}}! ❤️ Thank you for ordering from {{restaurant_name}}. We received order #{{order_number}} and will keep you updated. Enjoy every bite!',true),
 ('sms','order_received_admin',null,'New Beebies Bites order #{{order_number}} for {{order_total}} from {{customer_name}}. Check the admin panel for details.',true),
 ('sms','payment_received',null,'Thank you, {{customer_name}}! Payment for order #{{order_number}} is confirmed. We are getting your meal ready!',true),
 ('sms','payment_received_admin',null,'Payment received for order #{{order_number}} ({{order_total}}).',true),
 ('sms','order_confirmed',null,'Great news, {{customer_name}}! Your order #{{order_number}} is confirmed. Thank you for choosing {{restaurant_name}}!',true),
 ('sms','order_preparing',null,'Good news, {{customer_name}}! Your order #{{order_number}} is being prepared. Thank you for choosing {{restaurant_name}}!',true),
 ('sms','order_ready',null,'{{customer_name}}, your order #{{order_number}} is ready. Thank you for choosing {{restaurant_name}}!',true),
 ('sms','order_dispatched',null,'Hey {{customer_name}}! Order #{{order_number}} is on its way. Thank you for choosing {{restaurant_name}}!',true),
 ('sms','order_delivered',null,'Your food has arrived, {{customer_name}}! ❤️ Thank you for choosing {{restaurant_name}}. Enjoy every bite!',true),
 ('sms','order_cancelled',null,'Hello {{customer_name}}, order #{{order_number}} has been cancelled. Please contact {{restaurant_name}} if you need help.',true),
 ('sms','order_cancelled_admin',null,'Order #{{order_number}} for {{customer_name}} was cancelled. Review it in the admin panel.',true),
 ('sms','courier_assignment',null,'Hi {{customer_name}}! You have been assigned delivery order #{{order_number}}. Open the Beebies Bites courier portal to view the saved location and order details.',true),
 ('sms','courier_assignment_admin',null,'Courier assigned to order #{{order_number}}.',true),
 ('sms','delivery_completed_admin',null,'Order #{{order_number}} has been delivered.',true),
 ('sms','reservation_received',null,'Hello {{customer_name}}! ❤️ We received your table request for {{reservation_date}} at {{reservation_time}}. We will be in touch shortly.',true),
 ('sms','reservation_received_admin',null,'New reservation request: {{customer_name}}, {{reservation_date}} at {{reservation_time}}, {{guest_count}} guests.',true),
 ('sms','reservation_confirmed',null,'Great news, {{customer_name}}! Your Beebies Bites table is confirmed for {{reservation_date}} at {{reservation_time}}. See you soon!',true),
 ('sms','reservation_rescheduled',null,'Hello {{customer_name}}! ❤️ Your Beebies Bites table request has been moved to {{reservation_date}} at {{reservation_time}}. Please contact us if this time does not work for you.',true),
 ('sms','reservation_declined',null,'Hello {{customer_name}}, we are sorry we cannot confirm your Beebies Bites table request for {{reservation_date}} at {{reservation_time}}. Please contact us to find another time.',true),
 ('email','order_received','We received your Beebies Bites order','<p>Hey {{customer_name}}! ❤️</p><p>Thank you for ordering. We received order <strong>#{{order_number}}</strong> for {{order_total}} and will keep you updated.</p>',true),
 ('email','payment_received','Your Beebies Bites payment is confirmed','<p>Thank you, {{customer_name}}! Payment for order <strong>#{{order_number}}</strong> is confirmed. We are preparing your meal.</p>',true),
 ('email','order_confirmed','Your Beebies Bites order is confirmed','<p>Great news, {{customer_name}}! Your order <strong>#{{order_number}}</strong> is confirmed. Thank you for choosing Beebies Bites.</p>',true),
 ('email','order_preparing','Your Beebies Bites order is being prepared','<p>Good news, {{customer_name}}! Your order <strong>#{{order_number}}</strong> is now being prepared.</p>',true),
 ('email','order_ready','Your Beebies Bites order is ready','<p>{{customer_name}}, your order <strong>#{{order_number}}</strong> is ready for collection.</p>',true),
 ('email','order_dispatched','Your Beebies Bites order is on its way','<p>Hey {{customer_name}}! Order <strong>#{{order_number}}</strong> is on its way to you.</p>',true),
 ('email','order_delivered','Your Beebies Bites order has arrived','<p>Your food has arrived, {{customer_name}}! ❤️ Thank you for choosing Beebies Bites. Enjoy every bite!</p>',true),
 ('email','order_cancelled','Your Beebies Bites order update','<p>Hello {{customer_name}}, order <strong>#{{order_number}}</strong> has been cancelled. Please contact Beebies Bites if you need help.</p>',true),
 ('email','reservation_received','Your Beebies Bites table request','<p>Hello {{customer_name}}! ❤️</p><p>We received your request for {{reservation_date}} at {{reservation_time}} for {{guest_count}} guests. We will be in touch shortly.</p>',true),
 ('email','reservation_confirmed','Your Beebies Bites table is confirmed','<p>Great news, {{customer_name}}! Your table is confirmed for {{reservation_date}} at {{reservation_time}}. We look forward to welcoming you.</p>',true),
 ('email','reservation_rescheduled','Your Beebies Bites table request has changed','<p>Hello {{customer_name}}! Your table request has been moved to {{reservation_date}} at {{reservation_time}}.</p>',true),
 ('email','reservation_declined','An update about your Beebies Bites table','<p>Hello {{customer_name}}, we are sorry we cannot confirm your request for {{reservation_date}} at {{reservation_time}}. Please contact us to find another time.</p>',true)
on conflict(channel,template_key) do nothing;

-- Public can read only the Geoapify browser key and fixed delivery fee; admins can edit delivery boundary/settings.
drop policy if exists public_site_settings_read on public.site_settings;
create policy public_site_settings_read on public.site_settings for select to anon,authenticated using (key in ('restaurant','delivery','homepage','social','seo','geoapify'));
drop policy if exists notification_recipient_admin_all on public.admin_notification_recipients;
create policy notification_recipient_admin_all on public.admin_notification_recipients for all to authenticated using(public.is_admin()) with check(public.is_admin());
alter table public.admin_notification_recipients enable row level security;
drop policy if exists profiles_self_read on public.profiles;
create policy profiles_self_read on public.profiles for select to authenticated using(id=auth.uid());
grant select on public.profiles to authenticated;
drop policy if exists couriers_admin_all on public.couriers;
create policy couriers_admin_all on public.couriers for all to authenticated using(public.is_admin()) with check(public.is_admin());
drop policy if exists couriers_self_read on public.couriers;
create policy couriers_self_read on public.couriers for select to authenticated using(profile_id=auth.uid());
alter table public.couriers enable row level security;
alter table public.reservation_status_history enable row level security;
drop policy if exists reservation_history_admin_read on public.reservation_status_history;
create policy reservation_history_admin_read on public.reservation_status_history for select to authenticated using(public.is_admin());
drop policy if exists assignment_courier_read on public.delivery_assignments;
create policy assignment_courier_read on public.delivery_assignments for select to authenticated using(exists(select 1 from public.couriers c where c.id=courier_id and c.profile_id=auth.uid()));
drop policy if exists assignment_courier_update on public.delivery_assignments;
create policy assignment_courier_update on public.delivery_assignments for update to authenticated using(exists(select 1 from public.couriers c where c.id=courier_id and c.profile_id=auth.uid())) with check(exists(select 1 from public.couriers c where c.id=courier_id and c.profile_id=auth.uid()));
drop policy if exists courier_assigned_orders_read on public.orders;
create policy courier_assigned_orders_read on public.orders for select to authenticated using(exists(select 1 from public.delivery_assignments da join public.couriers c on c.id=da.courier_id where da.order_id=orders.id and c.profile_id=auth.uid()));
drop policy if exists courier_assigned_items_read on public.order_items;
create policy courier_assigned_items_read on public.order_items for select to authenticated using(exists(select 1 from public.delivery_assignments da join public.couriers c on c.id=da.courier_id where da.order_id=order_items.order_id and c.profile_id=auth.uid()));
drop policy if exists courier_assigned_history_read on public.order_status_history;
create policy courier_assigned_history_read on public.order_status_history for select to authenticated using(exists(select 1 from public.delivery_assignments da join public.couriers c on c.id=da.courier_id where da.order_id=order_status_history.order_id and c.profile_id=auth.uid()));
grant select on public.couriers,public.delivery_assignments to authenticated;
grant update(status,tracking_note,completed_at) on public.delivery_assignments to authenticated;
grant select,insert,update,delete on public.admin_notification_recipients to authenticated;
grant select on public.reservation_status_history to authenticated;
grant select on public.orders,public.order_items,public.order_status_history to authenticated;

create or replace function public.courier_update_delivery(p_assignment_id uuid,p_user_id uuid,p_status text)
returns text language plpgsql security definer set search_path=public as $$
declare v_assignment public.delivery_assignments%rowtype; v_order_status text; v_next text;
begin
 if p_status not in ('picked_up','delivered') then raise exception 'Invalid delivery status' using errcode='22023'; end if;
 select da.* into v_assignment from public.delivery_assignments da join public.couriers c on c.id=da.courier_id where da.id=p_assignment_id and c.profile_id=p_user_id and c.is_active for update;
 if not found then raise exception 'This delivery is not assigned to your courier account' using errcode='42501'; end if;
 select status into v_order_status from public.orders where id=v_assignment.order_id for update;
 v_next:=case when p_status='delivered' then 'delivered' else 'out_for_delivery' end;
 perform set_config('request.jwt.claim.sub',p_user_id::text,true);
 update public.orders set status=v_next,delivered_at=case when p_status='delivered' then now() else delivered_at end where id=v_assignment.order_id;
 update public.delivery_assignments set status=p_status,completed_at=case when p_status='delivered' then now() else null end where id=p_assignment_id;
 insert into public.audit_logs(actor_id,action,entity_type,entity_id,details) values(p_user_id,'courier_delivery_updated','order',v_assignment.order_id::text,jsonb_build_object('from',v_order_status,'to',v_next));
 return v_next;
end $$;
revoke all on function public.courier_update_delivery(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.courier_update_delivery(uuid,uuid,text) to service_role;

-- Server-side geographic validation and price authority for all new orders.
create or replace function public.point_in_geojson(p_lon numeric,p_lat numeric,p_geo jsonb)
returns boolean language plpgsql immutable set search_path=public as $$
declare ring jsonb; i integer; j integer; n integer; xi numeric; yi numeric; xj numeric; yj numeric; inside boolean:=false;
begin
 ring:=p_geo->'coordinates'->0; if jsonb_typeof(ring)<>'array' or jsonb_array_length(ring)<4 then return false; end if;
 n:=jsonb_array_length(ring); j:=n-1;
 for i in 0..n-1 loop
  xi:=(ring->i->>0)::numeric; yi:=(ring->i->>1)::numeric; xj:=(ring->j->>0)::numeric; yj:=(ring->j->>1)::numeric;
  if ((yi>p_lat)<>(yj>p_lat)) and p_lon < (xj-xi)*(p_lat-yi)/nullif(yj-yi,0)+xi then inside:=not inside; end if;
  j:=i;
 end loop;
 return inside;
exception when others then return false;
end $$;

create or replace function public.create_order_secure(p_order jsonb)
returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare
 v_customer_id uuid; v_order_id uuid:=gen_random_uuid(); v_reference text:='BB-'||upper(substr(encode(gen_random_bytes(10),'hex'),1,12));
 v_name text:=trim(coalesce(p_order#>>'{customer,name}','')); v_phone text:=trim(coalesce(p_order#>>'{customer,phone}',''));
 v_email text:=nullif(trim(coalesce(p_order#>>'{customer,email}','')),''); v_type text:=coalesce(p_order->>'fulfilment_type','delivery');
 v_lat numeric; v_lon numeric; v_geo jsonb; v_fee integer:=0; v_subtotal integer:=0; v_line jsonb; v_product public.products%rowtype;
 v_qty integer; v_option text; v_addon_id uuid; v_addon record; v_addons jsonb; v_unit integer;
begin
 if jsonb_typeof(p_order->'items')<>'array' or jsonb_array_length(p_order->'items') not between 1 and 30 then raise exception 'An order must contain between 1 and 30 items.' using errcode='22023'; end if;
 if v_name='' or v_phone='' or v_email is null or v_type not in ('delivery','pickup') then raise exception 'Name, phone, email and a valid fulfilment type are required.' using errcode='22023'; end if;
 if v_type='delivery' then
  begin v_lat:=(p_order->>'delivery_latitude')::numeric; v_lon:=(p_order->>'delivery_longitude')::numeric; exception when others then raise exception 'Choose a delivery location on the map.' using errcode='22023'; end;
  if v_lat not between -90 and 90 or v_lon not between -180 and 180 or coalesce((p_order->>'delivery_location_confirmed')::boolean,false) is not true then raise exception 'Confirm a valid delivery location on the map.' using errcode='22023'; end if;
  select value into v_geo from public.site_settings where key='delivery';
  if not public.point_in_geojson(v_lon,v_lat,v_geo->'allowed_boundary') then raise exception 'This location is outside our current Accra delivery area.' using errcode='22023'; end if;
  v_fee:=5000;
 end if;
 select id into v_customer_id from public.customers where phone=v_phone or (v_email is not null and email=v_email) order by created_at limit 1;
 if v_customer_id is null then insert into public.customers(name,email,phone) values(v_name,v_email,v_phone) returning id into v_customer_id;
 else update public.customers set name=v_name,email=coalesce(v_email,email),phone=v_phone where id=v_customer_id; end if;
 insert into public.orders(id,reference,customer_id,status,fulfilment_type,customer_name,customer_phone,customer_email,delivery_address,delivery_formatted_address,delivery_latitude,delivery_longitude,delivery_location_metadata,delivery_location_captured_at,delivery_location_confirmed,notes,subtotal_pesewas,delivery_fee_pesewas,total_pesewas)
 values(v_order_id,v_reference,v_customer_id,'pending_payment',v_type,v_name,v_phone,v_email,nullif(p_order->>'delivery_formatted_address',''),nullif(p_order->>'delivery_formatted_address',''),v_lat,v_lon,coalesce(p_order->'delivery_location_metadata','{}'::jsonb),nullif(p_order->>'delivery_location_captured_at','')::timestamptz,coalesce((p_order->>'delivery_location_confirmed')::boolean,false),nullif(trim(coalesce(p_order->>'notes','')),''),0,v_fee,0);
 for v_line in select value from jsonb_array_elements(p_order->'items') loop
  v_qty:=coalesce((v_line->>'quantity')::integer,0); if v_qty not between 1 and 20 then raise exception 'Item quantity must be between 1 and 20.' using errcode='22023'; end if;
  select * into v_product from public.products where id=(v_line->>'product_id')::uuid and is_published and status='available' and deleted_at is null for share;
  if not found then raise exception 'A selected item is unavailable.' using errcode='22023'; end if;
  v_unit:=v_product.price_pesewas; v_option:=nullif(trim(coalesce(v_line->>'option','')),'');
  if jsonb_typeof(v_product.options)='array' and jsonb_array_length(v_product.options)>0 and (v_option is null or not(v_product.options?v_option)) then raise exception 'Choose a valid option for %.',v_product.name using errcode='22023'; end if;
  v_addons:='[]'::jsonb;
  for v_addon_id in select value::uuid from jsonb_array_elements_text(coalesce(v_line->'addon_ids','[]'::jsonb)) loop
   select id,name,price_pesewas into v_addon from public.product_addons where id=v_addon_id and product_id=v_product.id and is_active;
   if not found then raise exception 'An add-on is unavailable.' using errcode='22023'; end if;
   v_unit:=v_unit+v_addon.price_pesewas; v_addons:=v_addons||jsonb_build_array(jsonb_build_object('id',v_addon.id,'name',v_addon.name,'price_pesewas',v_addon.price_pesewas));
  end loop;
  insert into public.order_items(order_id,product_id,product_name,unit_price_pesewas,quantity,selected_options,addons,line_total_pesewas) values(v_order_id,v_product.id,v_product.name,v_unit,v_qty,jsonb_build_object('choice',v_option),v_addons,v_unit*v_qty);
  v_subtotal:=v_subtotal+v_unit*v_qty;
 end loop;
 update public.orders set subtotal_pesewas=v_subtotal,total_pesewas=v_subtotal+v_fee where id=v_order_id;
 return jsonb_build_object('order_id',v_order_id,'reference',v_reference,'amount_pesewas',v_subtotal+v_fee,'currency','GHS');
end $$;
revoke all on function public.create_order_secure(jsonb) from public,anon,authenticated;
grant execute on function public.create_order_secure(jsonb) to service_role;

commit;
