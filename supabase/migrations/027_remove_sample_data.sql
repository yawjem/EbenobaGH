-- Removes the development sample data (the picsum.photos pictures, the three sample shops and "Welcome Week").
-- Only touches shops that have NO owner and the three sample slugs, so real shops (e.g. Ebenoba Official) are safe.
-- Sample products that already appear in an order cannot be deleted (order history); those are archived instead.
-- Safe to run more than once.
do $$
declare
  sample_shops uuid[];
begin
  select coalesce(array_agg(id), '{}') into sample_shops from public.shops
   where owner_id is null and slug in ('kumasi-gadgets','accra-home-hub','sole-street-gh');

  -- products never ordered: delete (media, variants, cart rows go with them)
  delete from public.products p
   where p.shop_id = any(sample_shops)
     and not exists (select 1 from public.order_items oi where oi.product_id = p.id);

  -- ordered ones: hide
  update public.products set status = 'archived' where shop_id = any(sample_shops);

  -- shops: delete if now empty, otherwise suspend so they never show
  delete from public.shops s
   where s.id = any(sample_shops)
     and not exists (select 1 from public.products p where p.shop_id = s.id)
     and not exists (select 1 from public.packages pk where pk.shop_id = s.id);
  update public.shops set status = 'suspended' where id = any(sample_shops);

  delete from public.campaigns where name = 'Welcome Week';
end $$;
