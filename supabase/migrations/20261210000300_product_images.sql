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
