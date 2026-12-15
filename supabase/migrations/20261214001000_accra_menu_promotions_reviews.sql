insert into public.menu_categories (slug, name, description, display_order, is_published)
values
  ('main-dishes', 'Main Dishes', 'Ghanaian favourites, freshly prepared.', 1, true),
  ('extras', 'Extras', 'Add a little something to your order.', 2, true),
  ('combos', 'Combos', 'Beebies Bites meals made for sharing.', 3, true)
on conflict (slug) do update set name = excluded.name, display_order = excluded.display_order;

insert into public.site_settings (key, value)
values
  ('restaurant', '{"name":"Beebies Bites","currency":"GHS","timezone":"Africa/Accra"}'::jsonb),
  ('delivery', '{"default_fee_pesewas":null,"areas":[]}'::jsonb),
  ('homepage', '{"published":true}'::jsonb)
on conflict (key) do nothing;

insert into public.products (category_id,slug,name,description,price_pesewas,status,is_published,display_order,options)
select c.id,p.slug,p.name,p.description,p.price_pesewas,'available',true,p.display_order,p.options::jsonb
from (values
 ('main-dishes','fried-rice-chicken-fish','Fried Rice with Fried Chicken / Fish','Seasoned fried rice with your choice of fried chicken or fish.',8000,1,'["Fried Chicken","Fried Fish"]'),
 ('main-dishes','jollof-fried-chicken-fish','Jollof Rice with Fried Chicken / Fish','Smoky Ghanaian jollof with your choice of fried chicken or fish.',8000,2,'["Fried Chicken","Fried Fish"]'),
 ('main-dishes','plain-rice-palava-stew','Plain Rice with Palava Sauce / Vegetable Stew','Plain rice with a choice of palava sauce or vegetable stew. Starting price; final price is owner-configurable.',6000,3,'["Palava Sauce","Vegetable Stew"]'),
 ('main-dishes','fried-rice-grilled-chicken','Fried Rice with Grilled Chicken','Fried rice served with grilled chicken.',8000,4,'[]'),
 ('main-dishes','jollof-grilled-chicken','Jollof Rice with Grilled Chicken','Classic Ghanaian jollof served with grilled chicken.',8000,5,'[]'),
 ('main-dishes','chicken-fried-rice','Chicken Fried Rice','A generous serving of chicken fried rice.',5000,6,'[]'),
 ('main-dishes','chicken-jollof-rice','Chicken Jollof Rice','Ghanaian jollof rice with chicken.',5000,7,'[]'),
 ('main-dishes','assorted-jollof-fried-rice','Assorted Jollof Rice and Fried Rice','A generous mix of two rice favourites.',10000,8,'[]'),
 ('main-dishes','boiled-yam-palava-stew','Boiled Yam with Palava Sauce or Vegetable Stew','Boiled yam served with palava sauce or vegetable stew.',7000,9,'["Palava Sauce","Vegetable Stew"]'),
 ('main-dishes','banku-fried-fish','Banku with Fried Fish and Hot Pepper','Soft banku with fried fish and hot pepper.',8000,10,'[]'),
 ('main-dishes','special-zongo-waakye','Special Zongo Waakye','A hearty Ghanaian waakye special.',6000,11,'[]'),
 ('main-dishes','beebies-kenkey-special','Beebies Kenkey Special','The Beebies house kenkey special.',7000,12,'[]'),
 ('main-dishes','chicken-light-soup','Chicken Light Soup','Chicken light soup with Ghanaian spices.',6000,13,'[]'),
 ('main-dishes','goat-light-soup','Goat Light Soup','Goat light soup, served warm.',6000,14,'[]'),
 ('main-dishes','banku-okro-stew','Banku with Okro Stew','Soft banku with okro stew.',8000,15,'[]'),
 ('main-dishes','loaded-fries','Loaded Fries','A generous plate of loaded fries.',12000,16,'[]'),
 ('main-dishes','potato-chips-gizzards','Potato Chips with Peppered Gizzards','Potato chips served with peppered gizzards.',6000,17,'[]'),
 ('main-dishes','potato-chips-chicken','Potato Chips with Chicken Pieces','Potato chips with chicken pieces.',6000,18,'[]'),
 ('main-dishes','beef-sauce-only','Beef Sauce Only','Beef sauce served on its own.',7000,19,'[]'),
 ('main-dishes','chicken-sauce','Chicken Sauce','Chicken sauce served on its own.',7000,20,'[]'),
 ('extras','fried-plantain-kelewele','Fried Plantain (Kelewele)','Fried plantain, also known as kelewele.',2000,1,'[]'),
 ('extras','fried-chicken-only','Fried Chicken Only','Fried chicken on its own.',4000,2,'[]'),
 ('extras','grilled-chicken-only','Grilled Chicken Only','Grilled chicken on its own.',4000,3,'[]'),
 ('extras','fried-fish-only','Fried Fish Only','Fried fish on its own.',4000,4,'[]'),
 ('extras','banku-only','Banku Only','Banku on its own.',500,5,'[]'),
 ('extras','kenkey-only','Kenkey Only','Kenkey on its own.',500,6,'[]'),
 ('extras','plain-rice-only','Plain Rice Only','Plain rice on its own.',3000,7,'[]'),
 ('extras','jollof-rice-only','Jollof Rice Only','Ghanaian jollof rice on its own.',3000,8,'[]'),
 ('extras','fried-rice-only','Fried Rice Only','Seasoned fried rice on its own.',3000,9,'[]'),
 ('combos','early-bird-one','Early Bird Combo I','Jollof rice, fried rice, two pieces of fried chicken, and kelewele.',15000,1,'[]'),
 ('combos','power-lunch-one','Power Lunch Combo I','Waakye, kelewele, loaded fries, beef sauce, grilled chicken, and potato chips with peppered gizzard.',20000,2,'[]'),
 ('combos','power-lunch-two','Power Lunch Combo II','Banku with fried fish, potato chips with chicken pieces, goat light soup, and plain rice.',15000,3,'[]'),
 ('combos','early-bird-two','Early Bird Combo II','Assorted jollof rice and fried rice, grilled chicken, and potato chips with peppered gizzard.',22000,4,'[]'),
 ('combos','golden-hour-one','Golden Hour','Loaded fries, grilled chicken, assorted jollof, plain rice with vegetable stew, chicken soup, kenkey, waakye, and kelewele.',25000,5,'[]'),
 ('combos','golden-hour-two','Golden Hour II','Boiled yam and palava, plain rice with beef sauce, banku and okro, goat light soup, chips with peppered gizzards, and kelewele.',25000,6,'[]')
) as p(category_slug,slug,name,description,price_pesewas,display_order,options)
join public.menu_categories c on c.slug=p.category_slug
on conflict (slug) do update set
 category_id=excluded.category_id,name=excluded.name,description=excluded.description,
 price_pesewas=excluded.price_pesewas,display_order=excluded.display_order,options=excluded.options;

insert into public.combos(product_id,featured)
select id,slug in ('early-bird-one','power-lunch-one') from public.products where slug in ('early-bird-one','power-lunch-one','power-lunch-two','early-bird-two','golden-hour-one','golden-hour-two')
on conflict (product_id) do nothing;

insert into public.combo_items(combo_id,product_id,quantity,display_order)
select combo.id,component.id,components.quantity,components.display_order
from (values
 ('early-bird-one','jollof-rice-only',1,1),('early-bird-one','fried-rice-only',1,2),('early-bird-one','fried-chicken-only',2,3),('early-bird-one','fried-plantain-kelewele',1,4),
 ('power-lunch-one','special-zongo-waakye',1,1),('power-lunch-one','fried-plantain-kelewele',1,2),('power-lunch-one','loaded-fries',1,3),('power-lunch-one','beef-sauce-only',1,4),('power-lunch-one','grilled-chicken-only',1,5),('power-lunch-one','potato-chips-gizzards',1,6),
 ('power-lunch-two','banku-fried-fish',1,1),('power-lunch-two','potato-chips-chicken',1,2),('power-lunch-two','goat-light-soup',1,3),('power-lunch-two','plain-rice-only',1,4),
 ('early-bird-two','assorted-jollof-fried-rice',1,1),('early-bird-two','grilled-chicken-only',1,2),('early-bird-two','potato-chips-gizzards',1,3),
 ('golden-hour-one','loaded-fries',1,1),('golden-hour-one','grilled-chicken-only',1,2),('golden-hour-one','assorted-jollof-fried-rice',1,3),('golden-hour-one','plain-rice-palava-stew',1,4),('golden-hour-one','chicken-light-soup',1,5),('golden-hour-one','beebies-kenkey-special',1,6),('golden-hour-one','special-zongo-waakye',1,7),('golden-hour-one','fried-plantain-kelewele',1,8),
 ('golden-hour-two','boiled-yam-palava-stew',1,1),('golden-hour-two','plain-rice-only',1,2),('golden-hour-two','beef-sauce-only',1,3),('golden-hour-two','banku-okro-stew',1,4),('golden-hour-two','goat-light-soup',1,5),('golden-hour-two','potato-chips-gizzards',1,6),('golden-hour-two','fried-plantain-kelewele',1,7)
) as components(combo_slug,product_slug,quantity,display_order)
join public.products combo on combo.slug=components.combo_slug
join public.products component on component.slug=components.product_slug
on conflict (combo_id,product_id) do update set quantity=excluded.quantity,display_order=excluded.display_order;

-- Standard Accra rate, independent of the older per-area setup.
update public.menu_categories set is_visible=true,is_published=true where slug in ('main-dishes','extras','combos');
update public.products set status='available',is_published=true,updated_at=now() where slug in (
 'fried-rice-chicken-fish','jollof-fried-chicken-fish','plain-rice-palava-stew','fried-rice-grilled-chicken','jollof-grilled-chicken','chicken-fried-rice','chicken-jollof-rice','assorted-jollof-fried-rice','boiled-yam-palava-stew','banku-fried-fish','special-zongo-waakye','beebies-kenkey-special','chicken-light-soup','goat-light-soup','banku-okro-stew','loaded-fries','potato-chips-gizzards','potato-chips-chicken','beef-sauce-only','chicken-sauce','fried-plantain-kelewele','fried-chicken-only','grilled-chicken-only','fried-fish-only','banku-only','kenkey-only','plain-rice-only','jollof-rice-only','fried-rice-only','early-bird-one','power-lunch-one','power-lunch-two','early-bird-two','golden-hour-one','golden-hour-two');
update public.delivery_areas set fee_pesewas=4000,updated_at=now();
insert into public.site_settings(key,value) values('delivery','{"fee_pesewas":4000,"default_fee_pesewas":4000}'::jsonb)
on conflict(key) do update set value=coalesce(public.site_settings.value,'{}'::jsonb)||excluded.value,updated_at=now();

-- Customer feedback is tied to a delivered order and can include guest photos.
alter table public.reviews add column if not exists customer_name text not null default '';
alter table public.reviews add column if not exists image_urls jsonb not null default '[]'::jsonb;
create unique index if not exists reviews_one_per_order on public.reviews(order_id) where order_id is not null;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('review-images','review-images',true,12582912,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=true,file_size_limit=12582912,allowed_mime_types=array['image/jpeg','image/png','image/webp'];

-- Preserve the secure order function and adjust its server-calculated delivery fee
-- and optional promotion logic. Client-submitted totals are never trusted.
alter table public.orders add column if not exists promotion_id uuid references public.promotions(id) on delete set null;
do $$
declare fn text;
begin
 fn:=pg_get_functiondef('public.create_order_secure(jsonb)'::regprocedure);
 fn:=replace(fn,'v_fee:=5000','v_fee:=4000');
 fn:=replace(fn,'v_qty integer; v_option text;','v_qty integer; v_option text; v_discount integer:=0; v_eligible integer:=0; v_code text:=nullif(upper(trim(coalesce(p_order->>''promotion_code'',''''))),''''); v_promo public.promotions%rowtype;');
 fn:=replace(fn,
  'update public.orders set subtotal_pesewas=v_subtotal,total_pesewas=v_subtotal+v_fee where id=v_order_id;',
  'if v_code is not null then
    select * into v_promo from public.promotions where upper(code)=v_code and is_enabled and (starts_at is null or starts_at<=now()) and (expires_at is null or expires_at>now()) and (usage_limit is null or usage_count<usage_limit) for update;
    if not found then raise exception ''That offer is no longer available.'' using errcode=''22023''; end if;
    if v_subtotal<v_promo.minimum_order_pesewas then raise exception ''Your order does not meet the minimum for this offer.'' using errcode=''22023''; end if;
    if cardinality(v_promo.product_ids)=0 and cardinality(v_promo.category_ids)=0 then v_eligible:=v_subtotal;
    else select coalesce(sum(oi.line_total_pesewas),0) into v_eligible from public.order_items oi join public.products p on p.id=oi.product_id where oi.order_id=v_order_id and (p.id=any(v_promo.product_ids) or p.category_id=any(v_promo.category_ids)); end if;
    v_discount:=case when v_promo.discount_type=''percentage'' then least(v_eligible,(v_eligible*least(v_promo.discount_value,100))/100) else least(v_eligible,v_promo.discount_value) end;
    update public.promotions set usage_count=usage_count+1 where id=v_promo.id;
    insert into public.coupon_redemptions(promotion_id,order_id,customer_id,discount_pesewas) values(v_promo.id,v_order_id,v_customer_id,v_discount);
  end if;
  update public.orders set subtotal_pesewas=v_subtotal,discount_pesewas=v_discount,promotion_id=case when v_code is null then null else v_promo.id end,total_pesewas=greatest(0,v_subtotal-v_discount)+v_fee where id=v_order_id;');
 fn:=replace(fn,'v_subtotal+v_fee,''currency'',''GHS''','greatest(0,v_subtotal-v_discount)+v_fee,''currency'',''GHS''');
 if position('v_fee:=4000' in fn)=0 then raise exception 'Unable to update secure order fee; apply this migration after the current order function migration.'; end if;
 execute fn;
end $$;

update public.notification_templates set body=case when channel='email' then body||'<p>We would love to hear how everything went. <a href="{{review_url}}">Leave a review</a>.</p>' else body||' Leave a review: {{review_url}}' end
where template_key='order_delivered' and position('{{review_url}}' in body)=0;

alter table public.products
 add column if not exists image_url text not null default '';

update public.products
set image_url=case slug
 when 'fried-rice-chicken-fish' then 'https://images.pexels.com/photos/32612771/pexels-photo-32612771.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'jollof-fried-chicken-fish' then 'https://images.pexels.com/photos/5333327/pexels-photo-5333327.jpeg?auto=compress&cs=tinysrgb&w=1100'
 when 'plain-rice-palava-stew' then 'https://images.pexels.com/photos/20004804/pexels-photo-20004804.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'fried-rice-grilled-chicken' then 'https://images.pexels.com/photos/32612771/pexels-photo-32612771.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'jollof-grilled-chicken' then 'https://images.pexels.com/photos/5333327/pexels-photo-5333327.jpeg?auto=compress&cs=tinysrgb&w=1100'
 when 'chicken-fried-rice' then 'https://images.pexels.com/photos/32612771/pexels-photo-32612771.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'chicken-jollof-rice' then 'https://images.pexels.com/photos/5333327/pexels-photo-5333327.jpeg?auto=compress&cs=tinysrgb&w=1100'
 when 'assorted-jollof-fried-rice' then 'https://images.pexels.com/photos/17952748/pexels-photo-17952748.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'boiled-yam-palava-stew' then 'https://images.pexels.com/photos/20004804/pexels-photo-20004804.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'banku-fried-fish' then 'https://images.pexels.com/photos/30635699/pexels-photo-30635699.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'special-zongo-waakye' then 'https://images.pexels.com/photos/32612769/pexels-photo-32612769.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'beebies-kenkey-special' then 'https://images.pexels.com/photos/30635699/pexels-photo-30635699.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'chicken-light-soup' then 'https://images.pexels.com/photos/5822620/pexels-photo-5822620.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'goat-light-soup' then 'https://images.pexels.com/photos/5822620/pexels-photo-5822620.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'banku-okro-stew' then 'https://images.pexels.com/photos/20004804/pexels-photo-20004804.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'loaded-fries' then 'https://images.pexels.com/photos/4109234/pexels-photo-4109234.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'potato-chips-gizzards' then 'https://images.pexels.com/photos/4109234/pexels-photo-4109234.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'potato-chips-chicken' then 'https://images.pexels.com/photos/33254639/pexels-photo-33254639.jpeg?auto=compress&cs=tinysrgb&w=1100'
 when 'beef-sauce-only' then 'https://images.pexels.com/photos/5822620/pexels-photo-5822620.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'chicken-sauce' then 'https://images.pexels.com/photos/33254639/pexels-photo-33254639.jpeg?auto=compress&cs=tinysrgb&w=1100'
 when 'fried-plantain-kelewele' then 'https://images.pexels.com/photos/35136066/pexels-photo-35136066.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'fried-chicken-only' then 'https://images.pexels.com/photos/33254639/pexels-photo-33254639.jpeg?auto=compress&cs=tinysrgb&w=1100'
 when 'grilled-chicken-only' then 'https://images.pexels.com/photos/33254639/pexels-photo-33254639.jpeg?auto=compress&cs=tinysrgb&w=1100'
 when 'fried-fish-only' then 'https://images.pexels.com/photos/30635699/pexels-photo-30635699.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'banku-only' then 'https://images.pexels.com/photos/20004804/pexels-photo-20004804.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'kenkey-only' then 'https://images.pexels.com/photos/30635699/pexels-photo-30635699.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'plain-rice-only' then 'https://images.pexels.com/photos/32612771/pexels-photo-32612771.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'jollof-rice-only' then 'https://images.pexels.com/photos/5333327/pexels-photo-5333327.jpeg?auto=compress&cs=tinysrgb&w=1100'
 when 'fried-rice-only' then 'https://images.pexels.com/photos/32612771/pexels-photo-32612771.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'early-bird-one' then 'https://images.pexels.com/photos/17952748/pexels-photo-17952748.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'power-lunch-one' then 'https://images.pexels.com/photos/32612769/pexels-photo-32612769.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'power-lunch-two' then 'https://images.pexels.com/photos/30635699/pexels-photo-30635699.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'early-bird-two' then 'https://images.pexels.com/photos/17952748/pexels-photo-17952748.jpeg?auto=compress&cs=tinysrgb&w=1000'
 when 'golden-hour-one' then 'https://images.pexels.com/photos/5333327/pexels-photo-5333327.jpeg?auto=compress&cs=tinysrgb&w=1100'
 when 'golden-hour-two' then 'https://images.pexels.com/photos/20004804/pexels-photo-20004804.jpeg?auto=compress&cs=tinysrgb&w=1000'
 else image_url end,
 updated_at=now()
where slug in (
 'fried-rice-chicken-fish','jollof-fried-chicken-fish','plain-rice-palava-stew','fried-rice-grilled-chicken','jollof-grilled-chicken',
 'chicken-fried-rice','chicken-jollof-rice','assorted-jollof-fried-rice','boiled-yam-palava-stew','banku-fried-fish',
 'special-zongo-waakye','beebies-kenkey-special','chicken-light-soup','goat-light-soup','banku-okro-stew','loaded-fries',
 'potato-chips-gizzards','potato-chips-chicken','beef-sauce-only','chicken-sauce','fried-plantain-kelewele',
 'fried-chicken-only','grilled-chicken-only','fried-fish-only','banku-only','kenkey-only','plain-rice-only',
 'jollof-rice-only','fried-rice-only','early-bird-one','power-lunch-one','power-lunch-two','early-bird-two',
 'golden-hour-one','golden-hour-two'
);
