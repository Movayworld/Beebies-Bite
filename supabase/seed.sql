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
 ('combos','early-bird-two','Early Bird Combo II','Assorted jollof rice and fried rice, grilled chicken, and potato chips with peppered gizzard.',27000,4,'[]'),
 ('combos','golden-hour-one','Golden Hour','Loaded fries, grilled chicken, assorted jollof, plain rice with vegetable stew, chicken soup, kenkey, waakye, and kelewele.',35000,5,'[]'),
 ('combos','golden-hour-two','Golden Hour II','Boiled yam and palava, plain rice with beef sauce, banku and okro, goat light soup, chips with peppered gizzards, and kelewele.',30000,6,'[]')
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

