create extension if not exists pgcrypto with schema extensions;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  role text not null default 'customer' check (role in ('owner','admin','manager','staff','customer')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public, auth
as $$ select exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_active and p.role in ('owner','admin')) $$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public, auth
as $$ select exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_active and p.role in ('owner','admin','manager','staff')) $$;

create table if not exists public.menu_categories (
  id uuid primary key default gen_random_uuid(), slug text not null unique, name text not null,
  description text not null default '', icon text, cover_asset_id uuid, animation_asset_id uuid,
  display_order integer not null default 0, is_visible boolean not null default true,
  is_featured boolean not null default false, is_published boolean not null default false,
  empty_message text not null default 'More delicious bites coming soon.',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz
);
create table if not exists public.media_assets (
  id uuid primary key default gen_random_uuid(), bucket text not null, object_path text not null,
  public_url text, file_name text not null, mime_type text not null, byte_size bigint not null check (byte_size >= 0),
  alt_text text not null default '', folder text not null default 'other', metadata jsonb not null default '{}'::jsonb,
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(), deleted_at timestamptz,
  unique(bucket, object_path)
);
alter table public.menu_categories add constraint menu_categories_cover_asset_fk foreign key (cover_asset_id) references public.media_assets(id) on delete set null;
alter table public.menu_categories add constraint menu_categories_animation_asset_fk foreign key (animation_asset_id) references public.media_assets(id) on delete set null;

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(), category_id uuid not null references public.menu_categories(id) on delete restrict,
  slug text not null unique, name text not null, description text not null default '',
  price_pesewas integer not null check (price_pesewas >= 0), compare_at_pesewas integer check (compare_at_pesewas is null or compare_at_pesewas >= 0),
  status text not null default 'available' check (status in ('available','sold_out','temporarily_unavailable','scheduled')),
  is_featured boolean not null default false, is_published boolean not null default false, display_order integer not null default 0,
  preparation_minutes integer check (preparation_minutes is null or preparation_minutes >= 0), label text,
  availability jsonb not null default '{}'::jsonb, options jsonb not null default '[]'::jsonb,
  primary_asset_id uuid references public.media_assets(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz
);
create table if not exists public.product_media (
  product_id uuid not null references public.products(id) on delete cascade,
  asset_id uuid not null references public.media_assets(id) on delete restrict,
  display_order integer not null default 0, is_primary boolean not null default false,
  primary key(product_id, asset_id)
);
create table if not exists public.product_addons (
  id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products(id) on delete cascade,
  name text not null, price_pesewas integer not null default 0 check(price_pesewas >= 0), is_required boolean not null default false,
  max_quantity integer not null default 1 check(max_quantity > 0), display_order integer not null default 0, is_active boolean not null default true
);
create table if not exists public.combos (
  product_id uuid primary key references public.products(id) on delete cascade,
  featured boolean not null default false
);
create table if not exists public.combo_items (
  combo_id uuid not null references public.combos(product_id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  quantity integer not null default 1 check(quantity > 0),
  primary key(combo_id, product_id), check(combo_id <> product_id)
);

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(), auth_user_id uuid unique references auth.users(id) on delete set null,
  name text not null default '', email text, phone text, marketing_consent boolean not null default false,
  consent_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique nulls not distinct (email, phone)
);
create table if not exists public.delivery_areas (
  id uuid primary key default gen_random_uuid(), name text not null unique, fee_pesewas integer not null check(fee_pesewas >= 0),
  is_enabled boolean not null default true, estimated_minutes integer, display_order integer not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(), reference text not null unique,
  customer_id uuid references public.customers(id) on delete set null,
  status text not null default 'pending_payment' check(status in ('pending_payment','paid','received','preparing','ready','out_for_delivery','delivered','cancelled','refunded')),
  fulfilment_type text not null check(fulfilment_type in ('delivery','pickup')),
  delivery_area_id uuid references public.delivery_areas(id) on delete set null,
  customer_name text not null, customer_phone text not null, customer_email text,
  delivery_address text, notes text, currency text not null default 'GHS',
  subtotal_pesewas integer not null check(subtotal_pesewas >= 0), discount_pesewas integer not null default 0 check(discount_pesewas >= 0),
  delivery_fee_pesewas integer not null default 0 check(delivery_fee_pesewas >= 0), total_pesewas integer not null check(total_pesewas >= 0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz
);
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null, product_name text not null,
  unit_price_pesewas integer not null check(unit_price_pesewas >= 0), quantity integer not null check(quantity > 0),
  selected_options jsonb not null default '{}'::jsonb, addons jsonb not null default '[]'::jsonb, line_total_pesewas integer not null check(line_total_pesewas >= 0)
);
create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete cascade,
  old_status text, new_status text not null, changed_by uuid references public.profiles(id) on delete set null,
  note text, created_at timestamptz not null default now()
);
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete restrict,
  provider text not null, reference text not null unique, amount_pesewas integer not null check(amount_pesewas > 0),
  currency text not null default 'GHS', status text not null default 'pending' check(status in ('pending','success','failed','abandoned','refunded','partially_refunded')),
  channel text, provider_transaction_id text unique, raw_response jsonb not null default '{}'::jsonb,
  verified_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.refunds (
  id uuid primary key default gen_random_uuid(), payment_id uuid not null references public.payments(id) on delete restrict,
  amount_pesewas integer not null check(amount_pesewas > 0), status text not null default 'pending', reason text,
  provider_reference text unique, initiated_by uuid references public.profiles(id) on delete set null, created_at timestamptz not null default now()
);
create table if not exists public.provider_webhook_events (
  id uuid primary key default gen_random_uuid(), provider text not null, event_id text not null, event_type text not null,
  payload jsonb not null default '{}'::jsonb, processed_at timestamptz, error text, received_at timestamptz not null default now(), unique(provider,event_id)
);

create table if not exists public.site_settings (key text primary key, value jsonb not null default '{}'::jsonb, updated_by uuid references public.profiles(id), updated_at timestamptz not null default now());
create table if not exists public.content_sections (
  id uuid primary key default gen_random_uuid(), section_key text not null unique, title text not null default '', content jsonb not null default '{}'::jsonb,
  is_visible boolean not null default true, display_order integer not null default 0, status text not null default 'draft' check(status in ('draft','published')),
  updated_by uuid references public.profiles(id), updated_at timestamptz not null default now()
);
create table if not exists public.content_publications (
  id uuid primary key default gen_random_uuid(), section_id uuid references public.content_sections(id) on delete set null,
  snapshot jsonb not null, published_by uuid references public.profiles(id), published_at timestamptz not null default now()
);
create table if not exists public.promotions (
  id uuid primary key default gen_random_uuid(), code text not null unique, description text not null default '',
  discount_type text not null check(discount_type in ('percentage','fixed')), discount_value integer not null check(discount_value > 0),
  minimum_order_pesewas integer not null default 0, usage_limit integer, usage_count integer not null default 0,
  starts_at timestamptz, expires_at timestamptz, is_enabled boolean not null default false,
  product_ids uuid[] not null default '{}', category_ids uuid[] not null default '{}', created_at timestamptz not null default now()
);
create table if not exists public.coupon_redemptions (
  id uuid primary key default gen_random_uuid(), promotion_id uuid not null references public.promotions(id) on delete restrict,
  order_id uuid not null references public.orders(id) on delete restrict, customer_id uuid references public.customers(id) on delete set null,
  discount_pesewas integer not null check(discount_pesewas >= 0), created_at timestamptz not null default now(), unique(promotion_id,order_id)
);

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(), customer_id uuid references public.customers(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null, rating integer not null check(rating between 1 and 5),
  body text not null default '', status text not null default 'pending' check(status in ('pending','published','rejected')),
  created_at timestamptz not null default now()
);
create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(), name text not null, email text not null, subject text not null default '',
  message text not null, status text not null default 'new' check(status in ('new','open','resolved','spam')),
  created_at timestamptz not null default now()
);
create table if not exists public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(), email text not null unique, consent_at timestamptz not null,
  status text not null default 'subscribed' check(status in ('subscribed','unsubscribed')), created_at timestamptz not null default now()
);
create table if not exists public.notification_templates (
  id uuid primary key default gen_random_uuid(), channel text not null check(channel in ('email','sms')),
  template_key text not null, subject text, body text not null, is_enabled boolean not null default false,
  updated_at timestamptz not null default now(), unique(channel,template_key)
);
create table if not exists public.notification_logs (
  id uuid primary key default gen_random_uuid(), channel text not null check(channel in ('email','sms')),
  recipient text not null, purpose text not null, order_id uuid references public.orders(id) on delete set null,
  provider text, provider_message_id text, status text not null default 'queued', error text,
  created_at timestamptz not null default now(), delivered_at timestamptz
);

create table if not exists public.inventory_items (
  id uuid primary key default gen_random_uuid(), name text not null unique, unit text not null,
  current_quantity numeric(12,3) not null default 0, minimum_quantity numeric(12,3) not null default 0,
  unit_cost_pesewas integer check(unit_cost_pesewas is null or unit_cost_pesewas >= 0), supplier_id uuid,
  is_active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(), name text not null, contact_name text, email text, phone text, notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.inventory_items add constraint inventory_supplier_fk foreign key (supplier_id) references public.suppliers(id) on delete set null;
create table if not exists public.inventory_adjustments (
  id uuid primary key default gen_random_uuid(), inventory_item_id uuid not null references public.inventory_items(id) on delete restrict,
  quantity_delta numeric(12,3) not null check(quantity_delta <> 0), reason text not null check(reason in ('purchase','waste','damage','correction','order_usage')),
  note text, order_id uuid references public.orders(id) on delete set null, changed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.product_recipes (
  product_id uuid not null references public.products(id) on delete cascade, inventory_item_id uuid not null references public.inventory_items(id) on delete restrict,
  quantity numeric(12,3) not null check(quantity > 0), primary key(product_id,inventory_item_id)
);
create table if not exists public.purchase_records (
  id uuid primary key default gen_random_uuid(), supplier_id uuid references public.suppliers(id) on delete set null,
  reference text, total_pesewas integer not null check(total_pesewas >= 0), status text not null default 'received',
  purchased_at timestamptz not null default now(), note text
);
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(), category text not null, description text not null,
  amount_pesewas integer not null check(amount_pesewas > 0), expense_date date not null default current_date,
  receipt_asset_id uuid references public.media_assets(id) on delete set null, created_by uuid references public.profiles(id), created_at timestamptz not null default now()
);
create table if not exists public.delivery_assignments (
  id uuid primary key default gen_random_uuid(), order_id uuid not null unique references public.orders(id) on delete cascade,
  courier_name text, courier_phone text, status text not null default 'unassigned', tracking_note text, updated_at timestamptz not null default now()
);

create table if not exists public.integration_settings (
  provider text primary key check(provider in ('paystack','resend','sailup')),
  mode text not null default 'test', status text not null default 'not_configured',
  public_settings jsonb not null default '{}'::jsonb, last_test_at timestamptz, last_test_result text,
  updated_by uuid references public.profiles(id), updated_at timestamptz not null default now()
);
create table if not exists public.integration_secrets (
  provider text primary key references public.integration_settings(provider) on delete cascade,
  ciphertext text not null, nonce text not null, auth_tag text not null, key_version integer not null default 1,
  updated_at timestamptz not null default now(), updated_by uuid references public.profiles(id)
);
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(), actor_id uuid references public.profiles(id) on delete set null,
  action text not null, entity_type text not null, entity_id text, details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create table if not exists public.analytics_events (
  id uuid primary key default gen_random_uuid(), event_type text not null, entity_type text, entity_id text,
  actor_id uuid references public.profiles(id) on delete set null, details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function public.create_order_secure(p_order jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_customer_id uuid;
  v_order_id uuid := gen_random_uuid();
  v_reference text := 'BB-' || upper(substr(encode(gen_random_bytes(10),'hex'),1,12));
  v_customer_name text := trim(coalesce(p_order #>> '{customer,name}',''));
  v_phone text := trim(coalesce(p_order #>> '{customer,phone}',''));
  v_email text := nullif(trim(coalesce(p_order #>> '{customer,email}','')),'');
  v_type text := coalesce(p_order->>'fulfilment_type','delivery');
  v_area uuid;
  v_delivery integer := 0;
  v_subtotal integer := 0;
  v_total integer;
  v_line jsonb;
  v_product public.products%rowtype;
  v_quantity integer;
  v_option text;
  v_addon_id uuid;
  v_addon record;
  v_addons jsonb;
  v_unit integer;
begin
  if jsonb_typeof(p_order->'items') <> 'array' or jsonb_array_length(p_order->'items') < 1 or jsonb_array_length(p_order->'items') > 30 then
    raise exception 'An order must contain between 1 and 30 items.' using errcode='22023';
  end if;
  if v_customer_name = '' or v_phone = '' or v_email is null or v_type not in ('delivery','pickup') then
    raise exception 'Customer name, phone, email and a valid fulfilment type are required.' using errcode='22023';
  end if;
  if v_type='delivery' then
    if nullif(p_order->>'delivery_area_id','') is not null then
      v_area := (p_order->>'delivery_area_id')::uuid;
      select fee_pesewas into v_delivery from public.delivery_areas where id=v_area and is_enabled;
    else
      select id,fee_pesewas into v_area,v_delivery from public.delivery_areas where lower(name)=lower(trim(coalesce(p_order #>> '{customer,area}',''))) and is_enabled limit 1;
    end if;
    if not found then raise exception 'That delivery area is unavailable.' using errcode='22023'; end if;
    if trim(coalesce(p_order->>'delivery_address','')) = '' then raise exception 'A delivery address is required.' using errcode='22023'; end if;
  end if;
  select id into v_customer_id from public.customers where phone=v_phone or (v_email is not null and email=v_email) order by created_at limit 1;
  if v_customer_id is null then
    insert into public.customers(name,email,phone) values(v_customer_name,v_email,v_phone) returning id into v_customer_id;
  else
    update public.customers set name=v_customer_name,email=coalesce(v_email,email),phone=v_phone where id=v_customer_id;
  end if;
  insert into public.orders(id,reference,customer_id,status,fulfilment_type,delivery_area_id,customer_name,customer_phone,customer_email,delivery_address,notes,subtotal_pesewas,delivery_fee_pesewas,total_pesewas)
  values(v_order_id,v_reference,v_customer_id,'pending_payment',v_type,v_area,v_customer_name,v_phone,v_email,nullif(trim(coalesce(p_order->>'delivery_address','')),''),nullif(trim(coalesce(p_order->>'notes','')),''),0,v_delivery,0);
  for v_line in select value from jsonb_array_elements(p_order->'items') loop
    v_quantity := coalesce((v_line->>'quantity')::integer,0);
    if v_quantity < 1 or v_quantity > 20 then raise exception 'Item quantity must be between 1 and 20.' using errcode='22023'; end if;
    select * into v_product from public.products where id=(v_line->>'product_id')::uuid and is_published and status='available' and deleted_at is null for share;
    if not found then raise exception 'A selected item is unavailable.' using errcode='22023'; end if;
    v_unit := v_product.price_pesewas;
    v_option := nullif(trim(coalesce(v_line->>'option','')),'');
    if jsonb_typeof(v_product.options)='array' and jsonb_array_length(v_product.options)>0 and (v_option is null or not (v_product.options ? v_option)) then
      raise exception 'Choose a valid option for %.',v_product.name using errcode='22023';
    end if;
    v_addons := '[]'::jsonb;
    for v_addon_id in select value::uuid from jsonb_array_elements_text(coalesce(v_line->'addon_ids','[]'::jsonb)) loop
      select id,name,price_pesewas into v_addon from public.product_addons where id=v_addon_id and product_id=v_product.id and is_active;
      if not found then raise exception 'An add-on is unavailable.' using errcode='22023'; end if;
      v_unit := v_unit + v_addon.price_pesewas;
      v_addons := v_addons || jsonb_build_array(jsonb_build_object('id',v_addon.id,'name',v_addon.name,'price_pesewas',v_addon.price_pesewas));
    end loop;
    insert into public.order_items(order_id,product_id,product_name,unit_price_pesewas,quantity,selected_options,addons,line_total_pesewas)
    values(v_order_id,v_product.id,v_product.name,v_unit,v_quantity,jsonb_build_object('choice',v_option),v_addons,v_unit*v_quantity);
    v_subtotal := v_subtotal + v_unit*v_quantity;
  end loop;
  v_total := v_subtotal + v_delivery;
  update public.orders set subtotal_pesewas=v_subtotal,total_pesewas=v_total where id=v_order_id;
  return jsonb_build_object('order_id',v_order_id,'reference',v_reference,'amount_pesewas',v_total,'currency','GHS');
end $$;
revoke all on function public.create_order_secure(jsonb) from public, anon, authenticated;
grant execute on function public.create_order_secure(jsonb) to service_role;

create or replace function public.settle_paystack_payment(p_reference text,p_transaction_id text,p_channel text)
returns boolean language plpgsql security definer set search_path = public
as $$
declare v_order_id uuid; v_status text;
begin
  select order_id,status into v_order_id,v_status from public.payments where reference=p_reference and provider='paystack' for update;
  if not found then raise exception 'Payment record not found.' using errcode='P0002'; end if;
  if v_status='success' then return true; end if;
  update public.payments set status='success',provider_transaction_id=p_transaction_id,channel=p_channel,verified_at=now() where reference=p_reference;
  update public.orders set status='paid' where id=v_order_id and status='pending_payment';
  return true;
end $$;
revoke all on function public.settle_paystack_payment(text,text,text) from public, anon, authenticated;
grant execute on function public.settle_paystack_payment(text,text,text) to service_role;

create index if not exists orders_created_at_idx on public.orders(created_at desc);
create index if not exists orders_status_idx on public.orders(status,created_at desc);
create index if not exists order_items_order_idx on public.order_items(order_id);
create index if not exists payments_order_idx on public.payments(order_id,created_at desc);
create index if not exists products_category_published_idx on public.products(category_id,is_published,display_order);
create index if not exists inventory_low_stock_idx on public.inventory_items(current_quantity,minimum_quantity) where is_active;
create index if not exists activity_created_at_idx on public.analytics_events(created_at desc);

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
do $$ declare t text; begin
  foreach t in array array['profiles','menu_categories','products','customers','delivery_areas','orders','payments','site_settings','content_sections','inventory_items','suppliers','integration_settings'] loop
    execute format('drop trigger if exists touch_updated_at on public.%I',t);
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function public.touch_updated_at()',t);
  end loop;
end $$;

create or replace function public.record_order_status_change()
returns trigger language plpgsql security definer set search_path = public
as $$ begin
  if tg_op = 'INSERT' then
    insert into public.order_status_history(order_id,new_status,changed_by) values(new.id,new.status,auth.uid());
    insert into public.analytics_events(event_type,entity_type,entity_id,actor_id,details) values('order_created','order',new.id::text,auth.uid(),jsonb_build_object('reference',new.reference));
  elsif old.status is distinct from new.status then
    insert into public.order_status_history(order_id,old_status,new_status,changed_by) values(new.id,old.status,new.status,auth.uid());
    insert into public.analytics_events(event_type,entity_type,entity_id,actor_id,details) values('order_status_changed','order',new.id::text,auth.uid(),jsonb_build_object('from',old.status,'to',new.status));
  end if;
  return new;
end $$;
drop trigger if exists orders_status_history on public.orders;
create trigger orders_status_history after insert or update of status on public.orders for each row execute function public.record_order_status_change();

do $$ declare t text; begin
  foreach t in array array['profiles','menu_categories','media_assets','products','product_media','product_addons','combos','combo_items','customers','delivery_areas','orders','order_items','order_status_history','payments','refunds','provider_webhook_events','site_settings','content_sections','content_publications','promotions','coupon_redemptions','reviews','contact_messages','newsletter_subscribers','notification_templates','notification_logs','inventory_items','suppliers','inventory_adjustments','product_recipes','purchase_records','expenses','delivery_assignments','integration_settings','integration_secrets','audit_logs','analytics_events'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('drop policy if exists admin_all on public.%I',t);
    execute format('create policy admin_all on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())',t);
  end loop;
end $$;

create policy published_categories_read on public.menu_categories for select to anon, authenticated using (is_published and is_visible and deleted_at is null);
create policy published_products_read on public.products for select to anon, authenticated using (is_published and status = 'available' and deleted_at is null);
create policy public_media_read on public.media_assets for select to anon, authenticated using (deleted_at is null and bucket in ('site-media','product-media','brand-assets'));
create policy published_content_read on public.content_sections for select to anon, authenticated using (status='published' and is_visible);
create policy public_site_settings_read on public.site_settings for select to anon, authenticated using (key in ('restaurant','delivery','homepage','social','seo'));
create policy public_delivery_areas_read on public.delivery_areas for select to anon, authenticated using (is_enabled);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values
 ('site-media','site-media',true,20971520,array['image/jpeg','image/png','image/webp','image/avif','image/gif','video/mp4','video/webm']),
 ('product-media','product-media',true,20971520,array['image/jpeg','image/png','image/webp','image/avif']),
 ('brand-assets','brand-assets',true,5242880,array['image/png','image/x-icon','image/vnd.microsoft.icon','image/svg+xml']),
 ('private-documents','private-documents',false,20971520,array['application/pdf','image/jpeg','image/png'])
on conflict(id) do update set public=excluded.public,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create policy managed_media_read on storage.objects for select to anon,authenticated using (bucket_id in ('site-media','product-media','brand-assets'));
create policy admin_media_insert on storage.objects for insert to authenticated with check (public.is_admin() and bucket_id in ('site-media','product-media','brand-assets','private-documents'));
create policy admin_media_update on storage.objects for update to authenticated using (public.is_admin() and bucket_id in ('site-media','product-media','brand-assets','private-documents')) with check (public.is_admin());
create policy admin_media_delete on storage.objects for delete to authenticated using (public.is_admin() and bucket_id in ('site-media','product-media','brand-assets','private-documents'));

do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
   alter publication supabase_realtime add table public.orders;
   alter publication supabase_realtime add table public.payments;
   alter publication supabase_realtime add table public.products;
 end if;
exception when duplicate_object then null; end $$;

