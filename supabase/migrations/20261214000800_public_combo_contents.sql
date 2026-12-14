-- Publish only the contents of combos that belong to a published, available product.
alter table public.combo_items
  add column if not exists display_order integer not null default 0;

grant select on public.combos, public.combo_items to anon, authenticated;

update public.products
set description = 'Waakye, kelewele, loaded fries, beef sauce, grilled chicken, and potato chips with peppered gizzard.',
    updated_at = now()
where slug = 'power-lunch-one'
  and description = 'Waakye, kelewele, loaded fries, beef sauce, grilled chicken, and potato chips with peppered gizzards.';

drop policy if exists published_combos_read on public.combos;
create policy published_combos_read on public.combos
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.products p
      where p.id = combos.product_id
        and p.is_published
        and p.status = 'available'
        and p.deleted_at is null
    )
  );

drop policy if exists published_combo_items_read on public.combo_items;
create policy published_combo_items_read on public.combo_items
  for select to anon, authenticated
  using (
    exists (
      select 1
      from public.combos c
      join public.products p on p.id = c.product_id
      where c.product_id = combo_items.combo_id
        and p.is_published
        and p.status = 'available'
        and p.deleted_at is null
    )
  );

-- Preserve the exact component order from the client's current menu.
with desired_order(combo_slug, product_slug, position) as (values
  ('early-bird-one','jollof-rice-only',1),
  ('early-bird-one','fried-rice-only',2),
  ('early-bird-one','fried-chicken-only',3),
  ('early-bird-one','fried-plantain-kelewele',4),
  ('power-lunch-one','special-zongo-waakye',1),
  ('power-lunch-one','fried-plantain-kelewele',2),
  ('power-lunch-one','loaded-fries',3),
  ('power-lunch-one','beef-sauce-only',4),
  ('power-lunch-one','grilled-chicken-only',5),
  ('power-lunch-one','potato-chips-gizzards',6),
  ('power-lunch-two','banku-fried-fish',1),
  ('power-lunch-two','potato-chips-chicken',2),
  ('power-lunch-two','goat-light-soup',3),
  ('power-lunch-two','plain-rice-only',4),
  ('early-bird-two','assorted-jollof-fried-rice',1),
  ('early-bird-two','grilled-chicken-only',2),
  ('early-bird-two','potato-chips-gizzards',3),
  ('golden-hour-one','loaded-fries',1),
  ('golden-hour-one','grilled-chicken-only',2),
  ('golden-hour-one','assorted-jollof-fried-rice',3),
  ('golden-hour-one','plain-rice-palava-stew',4),
  ('golden-hour-one','chicken-light-soup',5),
  ('golden-hour-one','beebies-kenkey-special',6),
  ('golden-hour-one','special-zongo-waakye',7),
  ('golden-hour-one','fried-plantain-kelewele',8),
  ('golden-hour-two','boiled-yam-palava-stew',1),
  ('golden-hour-two','plain-rice-only',2),
  ('golden-hour-two','beef-sauce-only',3),
  ('golden-hour-two','banku-okro-stew',4),
  ('golden-hour-two','goat-light-soup',5),
  ('golden-hour-two','potato-chips-gizzards',6),
  ('golden-hour-two','fried-plantain-kelewele',7)
)
update public.combo_items ci
set display_order = d.position
from desired_order d
join public.products combo on combo.slug = d.combo_slug
join public.products item on item.slug = d.product_slug
where ci.combo_id = combo.id
  and ci.product_id = item.id;
