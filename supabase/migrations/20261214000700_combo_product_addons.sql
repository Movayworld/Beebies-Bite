begin;

insert into public.product_addons(product_id,name,price_pesewas,is_required,max_quantity,display_order,is_active)
select dish.id,extra.name,extra.price_pesewas,false,1,extra.display_order,true
from public.products dish
join public.menu_categories dish_category on dish_category.id=dish.category_id and dish_category.slug='combos'
cross join public.products extra
join public.menu_categories extra_category on extra_category.id=extra.category_id and extra_category.slug='extras'
where dish.is_published and dish.status='available' and dish.deleted_at is null
  and extra.is_published and extra.status='available' and extra.deleted_at is null
  and not exists (
    select 1 from public.product_addons existing
    where existing.product_id=dish.id and existing.name=extra.name
  );

commit;
