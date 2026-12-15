begin;

-- Coupon usage is reserved for a short payment window, then counted only after Paystack confirms payment.
alter table public.coupon_redemptions
  add column if not exists status text not null default 'redeemed',
  add column if not exists reserved_until timestamptz,
  add column if not exists redeemed_at timestamptz;
alter table public.coupon_redemptions drop constraint if exists coupon_redemptions_status_check;
alter table public.coupon_redemptions add constraint coupon_redemptions_status_check
  check (status in ('reserved','redeemed','released'));
alter table public.product_recipes add column if not exists id uuid default gen_random_uuid();
create unique index if not exists product_recipes_admin_id_uq on public.product_recipes(id);
update public.coupon_redemptions set redeemed_at=coalesce(redeemed_at,created_at) where status='redeemed';
create index if not exists coupon_redemptions_reserved_expiry_idx
  on public.coupon_redemptions(promotion_id,reserved_until) where status='reserved';

create or replace function public.create_order_secure(p_order jsonb)
returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare
  v_customer_id uuid;
  v_order_id uuid:=gen_random_uuid();
  v_reference text:='BB-'||upper(substr(encode(gen_random_bytes(10),'hex'),1,12));
  v_name text:=trim(coalesce(p_order#>>'{customer,name}',''));
  v_phone text:=trim(coalesce(p_order#>>'{customer,phone}',''));
  v_email text:=nullif(trim(coalesce(p_order#>>'{customer,email}','')),'');
  v_type text:=coalesce(p_order->>'fulfilment_type','delivery');
  v_lat numeric; v_lon numeric; v_geo jsonb;
  v_fee integer:=0; v_subtotal integer:=0; v_discount integer:=0; v_eligible integer:=0;
  v_line jsonb; v_product public.products%rowtype; v_qty integer; v_option text;
  v_addon_id uuid; v_addon record; v_addons jsonb; v_unit integer;
  v_code text:=nullif(upper(trim(coalesce(p_order->>'promotion_code',''))),'');
  v_promo public.promotions%rowtype; v_reserved integer;
begin
  if jsonb_typeof(p_order->'items')<>'array' or jsonb_array_length(p_order->'items') not between 1 and 30 then
    raise exception 'An order must contain between 1 and 30 items.' using errcode='22023';
  end if;
  if v_name='' or v_phone='' or v_email is null or v_type not in ('delivery','pickup') then
    raise exception 'Name, phone, email and a valid fulfilment type are required.' using errcode='22023';
  end if;
  if v_type='delivery' then
    begin
      v_lat:=(p_order->>'delivery_latitude')::numeric;
      v_lon:=(p_order->>'delivery_longitude')::numeric;
    exception when others then
      raise exception 'Choose a delivery location on the map.' using errcode='22023';
    end;
    if v_lat not between -90 and 90 or v_lon not between -180 and 180
      or coalesce((p_order->>'delivery_location_confirmed')::boolean,false) is not true then
      raise exception 'Confirm a valid delivery location on the map.' using errcode='22023';
    end if;
    select value into v_geo from public.site_settings where key='delivery';
    if not public.point_in_geojson(v_lon,v_lat,v_geo->'allowed_boundary') then
      raise exception 'This location is outside our current Accra delivery area.' using errcode='22023';
    end if;
    v_fee:=4000;
  end if;

  select id into v_customer_id from public.customers
    where phone=v_phone or (v_email is not null and email=v_email) order by created_at limit 1;
  if v_customer_id is null then
    insert into public.customers(name,email,phone) values(v_name,v_email,v_phone) returning id into v_customer_id;
  else
    update public.customers set name=v_name,email=coalesce(v_email,email),phone=v_phone where id=v_customer_id;
  end if;

  insert into public.orders(id,reference,customer_id,status,fulfilment_type,customer_name,customer_phone,customer_email,
    delivery_address,delivery_formatted_address,delivery_latitude,delivery_longitude,delivery_location_metadata,
    delivery_location_captured_at,delivery_location_confirmed,notes,subtotal_pesewas,delivery_fee_pesewas,total_pesewas)
  values(v_order_id,v_reference,v_customer_id,'pending_payment',v_type,v_name,v_phone,v_email,
    nullif(p_order->>'delivery_formatted_address',''),nullif(p_order->>'delivery_formatted_address',''),v_lat,v_lon,
    coalesce(p_order->'delivery_location_metadata','{}'::jsonb),nullif(p_order->>'delivery_location_captured_at','')::timestamptz,
    coalesce((p_order->>'delivery_location_confirmed')::boolean,false),nullif(trim(coalesce(p_order->>'notes','')),''),0,v_fee,0);

  for v_line in select value from jsonb_array_elements(p_order->'items') loop
    v_qty:=coalesce((v_line->>'quantity')::integer,0);
    if v_qty not between 1 and 20 then raise exception 'Item quantity must be between 1 and 20.' using errcode='22023'; end if;
    select * into v_product from public.products
      where id=(v_line->>'product_id')::uuid and is_published and status='available' and deleted_at is null for share;
    if not found then raise exception 'A selected item is unavailable.' using errcode='22023'; end if;
    v_unit:=v_product.price_pesewas;
    v_option:=nullif(trim(coalesce(v_line->>'option','')),'');
    if jsonb_typeof(v_product.options)='array' and jsonb_array_length(v_product.options)>0
      and (v_option is null or not(v_product.options?v_option)) then
      raise exception 'Choose a valid option for %.',v_product.name using errcode='22023';
    end if;
    v_addons:='[]'::jsonb;
    for v_addon_id in select value::uuid from jsonb_array_elements_text(coalesce(v_line->'addon_ids','[]'::jsonb)) loop
      select id,name,price_pesewas into v_addon from public.product_addons
        where id=v_addon_id and product_id=v_product.id and is_active;
      if not found then raise exception 'An add-on is unavailable.' using errcode='22023'; end if;
      v_unit:=v_unit+v_addon.price_pesewas;
      v_addons:=v_addons||jsonb_build_array(jsonb_build_object('id',v_addon.id,'name',v_addon.name,'price_pesewas',v_addon.price_pesewas));
    end loop;
    insert into public.order_items(order_id,product_id,product_name,unit_price_pesewas,quantity,selected_options,addons,line_total_pesewas)
      values(v_order_id,v_product.id,v_product.name,v_unit,v_qty,jsonb_build_object('choice',v_option),v_addons,v_unit*v_qty);
    v_subtotal:=v_subtotal+v_unit*v_qty;
  end loop;

  if v_code is not null then
    select * into v_promo from public.promotions
      where upper(code)=v_code and is_enabled
        and (starts_at is null or starts_at<=now()) and (expires_at is null or expires_at>now())
      for update;
    if not found then raise exception 'That offer is no longer available.' using errcode='22023'; end if;
    select count(*) into v_reserved from public.coupon_redemptions
      where promotion_id=v_promo.id and status='reserved' and reserved_until>now();
    if v_promo.usage_limit is not null and v_promo.usage_count+v_reserved>=v_promo.usage_limit then
      raise exception 'That offer has reached its redemption limit.' using errcode='22023';
    end if;
    if v_subtotal<v_promo.minimum_order_pesewas then
      raise exception 'Your order does not meet the minimum for this offer.' using errcode='22023';
    end if;
    if cardinality(v_promo.product_ids)=0 and cardinality(v_promo.category_ids)=0 then
      v_eligible:=v_subtotal;
    else
      select coalesce(sum(oi.line_total_pesewas),0) into v_eligible
        from public.order_items oi join public.products p on p.id=oi.product_id
        where oi.order_id=v_order_id and (p.id=any(v_promo.product_ids) or p.category_id=any(v_promo.category_ids));
    end if;
    if v_eligible<=0 then raise exception 'That offer does not apply to the items in your order.' using errcode='22023'; end if;
    v_discount:=case when v_promo.discount_type='percentage'
      then least(v_eligible,(v_eligible*least(v_promo.discount_value,100))/100)
      else least(v_eligible,v_promo.discount_value) end;
    insert into public.coupon_redemptions(promotion_id,order_id,customer_id,discount_pesewas,status,reserved_until)
      values(v_promo.id,v_order_id,v_customer_id,v_discount,'reserved',now()+interval '30 minutes');
  end if;

  update public.orders set subtotal_pesewas=v_subtotal,discount_pesewas=v_discount,
    promotion_id=case when v_code is null then null else v_promo.id end,
    total_pesewas=greatest(0,v_subtotal-v_discount)+v_fee where id=v_order_id;
  return jsonb_build_object('order_id',v_order_id,'reference',v_reference,
    'amount_pesewas',greatest(0,v_subtotal-v_discount)+v_fee,'currency','GHS');
end $$;
revoke all on function public.create_order_secure(jsonb) from public,anon,authenticated;
grant execute on function public.create_order_secure(jsonb) to service_role;

create or replace function public.settle_paystack_payment(p_reference text,p_transaction_id text,p_channel text)
returns boolean language plpgsql security definer set search_path=public as $$
declare v_order_id uuid; v_status text; v_promotion_id uuid;
begin
  select order_id,status into v_order_id,v_status from public.payments
    where reference=p_reference and provider='paystack' for update;
  if not found then raise exception 'Payment record not found.' using errcode='P0002'; end if;
  if v_status='success' then return true; end if;

  update public.payments set status='success',provider_transaction_id=p_transaction_id,
    channel=p_channel,verified_at=now() where reference=p_reference;
  update public.orders set status='paid' where id=v_order_id and status='pending_payment';

  update public.coupon_redemptions set status='redeemed',redeemed_at=now(),reserved_until=null
    where order_id=v_order_id and status='reserved' returning promotion_id into v_promotion_id;
  if v_promotion_id is not null then
    update public.promotions set usage_count=usage_count+1 where id=v_promotion_id;
  end if;
  return true;
end $$;
revoke all on function public.settle_paystack_payment(text,text,text) from public,anon,authenticated;
grant execute on function public.settle_paystack_payment(text,text,text) to service_role;

-- Expired or explicitly failed payments release their offer reservation.

-- Reservations are only accepted for enabled, capacity-managed time slots.
create table if not exists public.reservation_slot_rules (
  id uuid primary key default gen_random_uuid(),
  slot_date date not null,
  slot_time text not null check(slot_time ~ '^(0?[1-9]|1[0-2]):[0-5][0-9] [AP]M$'),
  dining_area text not null check(dining_area in ('Indoor Dining','Outdoor Dining')),
  guest_capacity integer not null check(guest_capacity between 1 and 500),
  is_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(slot_date,slot_time,dining_area)
);
alter table public.reservation_slot_rules enable row level security;
drop policy if exists reservation_slots_public_read on public.reservation_slot_rules;
create policy reservation_slots_public_read on public.reservation_slot_rules
  for select to anon,authenticated using(is_enabled);
drop policy if exists reservation_slots_admin_manage on public.reservation_slot_rules;
create policy reservation_slots_admin_manage on public.reservation_slot_rules
  for all to authenticated using(public.is_admin()) with check(public.is_admin());
grant select on public.reservation_slot_rules to anon,authenticated;
grant insert,update,delete on public.reservation_slot_rules to authenticated;

create or replace function public.get_reservation_slots(p_date date,p_dining_area text,p_guest_count integer default 1)
returns table(slot_time text,remaining_guests integer)
language sql stable security definer set search_path=public as $$
  select s.slot_time,
    greatest(0,s.guest_capacity-coalesce(sum(r.guest_count) filter(where r.status in ('pending','confirmed','rescheduled')),0))::integer
  from public.reservation_slot_rules s
  left join public.table_reservations r on r.reservation_date=s.slot_date
    and r.reservation_time=s.slot_time and r.dining_area=s.dining_area
  where s.slot_date=p_date and s.dining_area=p_dining_area and s.is_enabled
  group by s.id,s.slot_time,s.guest_capacity
  having s.guest_capacity-coalesce(sum(r.guest_count) filter(where r.status in ('pending','confirmed','rescheduled')),0)>=greatest(1,p_guest_count)
  order by to_timestamp(s.slot_time,'FMHH12:MI AM');
$$;
revoke all on function public.get_reservation_slots(date,text,integer) from public;
grant execute on function public.get_reservation_slots(date,text,integer) to anon,authenticated,service_role;

create or replace function public.create_reservation_secure(
  p_reference text,p_customer_name text,p_customer_phone text,p_customer_email text,
  p_reservation_date date,p_reservation_time text,p_guest_count integer,p_dining_area text,p_special_request text
) returns table(id uuid,reference text)
language plpgsql security definer set search_path=public as $$
declare v_slot public.reservation_slot_rules%rowtype; v_booked integer;
begin
  select * into v_slot from public.reservation_slot_rules
    where slot_date=p_reservation_date and slot_time=p_reservation_time
      and dining_area=p_dining_area and is_enabled for update;
  if not found then raise exception 'That reservation time is not available. Choose another time.' using errcode='22023'; end if;
  select coalesce(sum(guest_count),0) into v_booked from public.table_reservations
    where reservation_date=p_reservation_date and reservation_time=p_reservation_time
      and dining_area=p_dining_area and status in ('pending','confirmed','rescheduled');
  if v_booked+p_guest_count>v_slot.guest_capacity then
    raise exception 'That reservation time has just filled. Please choose another time.' using errcode='22023';
  end if;
  return query insert into public.table_reservations(
    reference,customer_name,customer_phone,customer_email,reservation_date,reservation_time,
    guest_count,dining_area,special_request,status
  ) values(p_reference,p_customer_name,p_customer_phone,nullif(p_customer_email,''),p_reservation_date,
    p_reservation_time,p_guest_count,p_dining_area,nullif(p_special_request,''),'pending')
  returning table_reservations.id,table_reservations.reference;
end $$;
revoke all on function public.create_reservation_secure(text,text,text,text,date,text,integer,text,text) from public,anon,authenticated;
grant execute on function public.create_reservation_secure(text,text,text,text,date,text,integer,text,text) to service_role;

create or replace function public.update_reservation_secure(
  p_reservation_id uuid,p_status text,p_reservation_date date,p_reservation_time text,p_internal_notes text
) returns public.table_reservations
language plpgsql security definer set search_path=public as $$
declare v_row public.table_reservations%rowtype; v_date date; v_time text; v_status text; v_slot public.reservation_slot_rules%rowtype; v_booked integer;
begin
  if not public.is_admin() then raise exception 'Owner/admin access required.' using errcode='42501'; end if;
  select * into v_row from public.table_reservations where id=p_reservation_id for update;
  if not found then raise exception 'Reservation not found.' using errcode='P0002'; end if;
  if p_status is not null and p_status not in ('pending','confirmed','declined','rescheduled','completed','cancelled') then
    raise exception 'Unsupported reservation status.' using errcode='22023';
  end if;
  v_date=coalesce(p_reservation_date,v_row.reservation_date);
  v_time=coalesce(nullif(trim(p_reservation_time),''),v_row.reservation_time);
  v_status=coalesce(p_status,v_row.status);
  if (v_date is distinct from v_row.reservation_date or v_time is distinct from v_row.reservation_time)
    and v_status in ('pending','confirmed','rescheduled') then
    select * into v_slot from public.reservation_slot_rules where slot_date=v_date and slot_time=v_time
      and dining_area=v_row.dining_area and is_enabled for update;
    if not found then raise exception 'The new date and time are not configured for reservations.' using errcode='22023'; end if;
    select coalesce(sum(guest_count),0) into v_booked from public.table_reservations
      where id<>p_reservation_id and reservation_date=v_date and reservation_time=v_time
        and dining_area=v_row.dining_area and status in ('pending','confirmed','rescheduled');
    if v_booked+v_row.guest_count>v_slot.guest_capacity then
      raise exception 'That new time does not have enough seats for this party.' using errcode='22023';
    end if;
  end if;
  update public.table_reservations set status=v_status,reservation_date=v_date,reservation_time=v_time,
    internal_notes=coalesce(p_internal_notes,internal_notes),updated_at=now()
    where id=p_reservation_id returning * into v_row;
  return v_row;
end $$;
revoke all on function public.update_reservation_secure(uuid,text,date,text,text) from public,anon;
grant execute on function public.update_reservation_secure(uuid,text,date,text,text) to authenticated;

-- Consume ingredient inventory once, when a pending order becomes paid.
create unique index if not exists inventory_order_usage_once
  on public.inventory_adjustments(order_id,inventory_item_id)
  where reason='order_usage' and order_id is not null;
create or replace function public.consume_paid_order_inventory()
returns trigger language plpgsql security definer set search_path=public as $$
declare recipe record;
begin
  if old.status is distinct from new.status and new.status='paid' then
    for recipe in
      select pr.inventory_item_id,sum(pr.quantity*oi.quantity)::numeric(12,3) as used
      from public.order_items oi join public.product_recipes pr on pr.product_id=oi.product_id
      where oi.order_id=new.id group by pr.inventory_item_id
    loop
      if not exists(select 1 from public.inventory_adjustments where order_id=new.id
        and inventory_item_id=recipe.inventory_item_id and reason='order_usage') then
        update public.inventory_items set current_quantity=current_quantity-recipe.used,updated_at=now()
          where id=recipe.inventory_item_id;
        insert into public.inventory_adjustments(inventory_item_id,quantity_delta,reason,note,order_id)
          values(recipe.inventory_item_id,-recipe.used,'order_usage','Automatically deducted for paid order '||new.reference,new.id);
      end if;
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists consume_paid_order_inventory_trigger on public.orders;
create trigger consume_paid_order_inventory_trigger after update of status on public.orders
  for each row execute function public.consume_paid_order_inventory();

commit;
