begin;

-- Let customers read only active add-ons attached to a published, available dish.
grant select on public.product_addons to anon, authenticated;
drop policy if exists published_product_addons_read on public.product_addons;
create policy published_product_addons_read on public.product_addons
 for select to anon, authenticated
 using (
   is_active and exists (
     select 1 from public.products p
     where p.id=product_addons.product_id
       and p.is_published
       and p.status='available'
       and p.deleted_at is null
   )
 );

-- Make the client's Extras menu selectable as optional add-ons on main dishes.
insert into public.product_addons(product_id,name,price_pesewas,is_required,max_quantity,display_order,is_active)
select dish.id,extra.name,extra.price_pesewas,false,1,extra.display_order,true
from public.products dish
join public.menu_categories dish_category on dish_category.id=dish.category_id and dish_category.slug='main-dishes'
cross join public.products extra
join public.menu_categories extra_category on extra_category.id=extra.category_id and extra_category.slug='extras'
where dish.is_published and dish.status='available' and dish.deleted_at is null
  and extra.is_published and extra.status='available' and extra.deleted_at is null
  and not exists (
    select 1 from public.product_addons existing
    where existing.product_id=dish.id and existing.name=extra.name
  );

commit;
