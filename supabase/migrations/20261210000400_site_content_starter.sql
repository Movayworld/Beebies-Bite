-- Seed the existing Beebies Bites page copy into the editable CMS.
-- Safe to re-run: section_key is unique and seeded rows are updated in place.
insert into public.content_sections (section_key, title, content, is_visible, display_order, status)
values
  ('home.hero', 'Homepage — Hero', '{"eyebrow":"Ghanaian favourites, made fresh","headline_line_1":"BEEBIES","headline_line_2":"BITES","description":"Authentic Ghanaian meals, prepared with care and served with a little taste of home.","primary_cta":"Delivery","secondary_cta":"Menu"}'::jsonb, true, 10, 'published'),
  ('home.promises', 'Homepage — Brand promises', '{"freshly_made":"Freshly Made","delivery":"Fast Delivery","payment":"Secure Payment"}'::jsonb, true, 20, 'published'),
  ('about.hero', 'About Us — Intro', '{"headline":"About Us","description":"More than just food... it’s a lifestyle","image_url":"https://images.pexels.com/photos/260922/pexels-photo-260922.jpeg?auto=compress&cs=tinysrgb&w=1400"}'::jsonb, true, 30, 'published'),
  ('about.story', 'About Us — Our Story', '{"heading":"Our Story","paragraph_one":"Beebies Bites was born from a simple passion for great food and happy people.","paragraph_two":"We wanted to create a place where flavour meets comfort, where every meal feels like home and every bite brings a smile.","image_url":"https://images.pexels.com/photos/33254639/pexels-photo-33254639.jpeg?auto=compress&cs=tinysrgb&w=1000"}'::jsonb, true, 40, 'published'),
  ('about.philosophy', 'About Us — Our Philosophy', '{"heading":"Our Philosophy","description":"We believe good food brings people together. That’s why we serve fresh, delicious meals made with love, quality ingredients and unmatched care.","image_url":"https://images.pexels.com/photos/1639557/pexels-photo-1639557.jpeg?auto=compress&cs=tinysrgb&w=1000"}'::jsonb, true, 50, 'published'),
  ('about.values', 'About Us — What Makes Us Special', '{"heading":"What Makes Us Special?","values":["Delicious\nMeals","Fresh\nIngredients","Exceptional\nService","Happy\nCustomers"]}'::jsonb, true, 60, 'published'),
  ('about.cta', 'About Us — Call to action', '{"headline":"Eat Well. Feel Great.","button":"Order Now"}'::jsonb, true, 70, 'published'),
  ('booking.hero', 'Book a Table — Intro', '{"headline":"Book a Table","description":"Enjoy your favourite meals in a cozy setting.","form_heading":"Reservation Details","form_description":"Book your table in just a few clicks.","image_url":"https://images.pexels.com/photos/262047/pexels-photo-262047.jpeg?auto=compress&cs=tinysrgb&w=1400"}'::jsonb, true, 80, 'published'),
  ('footer.community', 'Community — Social page', '{"eyebrow":"OUR COMMUNITY","headline":"Stay Connected","description":"Follow us for the latest updates, food vibes and exclusive treats!","button":"Follow Us"}'::jsonb, true, 90, 'published'),
  ('menu.hero', 'Menu — Hero image', '{"image_url":"https://images.pexels.com/photos/33254639/pexels-photo-33254639.jpeg?auto=compress&cs=tinysrgb&w=1200"}'::jsonb, true, 100, 'published'),
  ('menu.combos', 'Menu — Combos banner image', '{"image_url":"https://images.pexels.com/photos/5333327/pexels-photo-5333327.jpeg?auto=compress&cs=tinysrgb&w=900"}'::jsonb, true, 110, 'published'),
  ('order.hero', 'Order Now — Hero image', '{"image_url":"https://images.pexels.com/photos/33254639/pexels-photo-33254639.jpeg?auto=compress&cs=tinysrgb&w=1200"}'::jsonb, true, 120, 'published'),
  ('checkout.hero', 'Checkout — Hero image', '{"image_url":"https://images.pexels.com/photos/33254639/pexels-photo-33254639.jpeg?auto=compress&cs=tinysrgb&w=1000"}'::jsonb, true, 125, 'published'),
  ('brand.assets', 'Brand — Logo image', '{"logo_url":"assets/beebies-logo-burgundy.png"}'::jsonb, true, 130, 'published')
on conflict (section_key) do update set
  title = excluded.title,
  content = excluded.content,
  is_visible = excluded.is_visible,
  display_order = excluded.display_order,
  status = excluded.status,
  updated_at = now();
