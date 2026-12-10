-- One cart per person, kept in the database, so the website and the app always show the same cart. Run after 016.
-- Prices and stock are always read fresh from the products, never trusted from the device.

-- Turns [{variant_id, qty}] into display rows with live price and stock. Works for guests (cart kept in the browser) and signed-in people.
create or replace function public.cart_lookup(p_items jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then return '[]'::jsonb; end if;
  if jsonb_array_length(p_items) > 100 then raise exception 'Too many items'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'variant_id', v.id, 'product_id', f.id, 'title', f.title, 'variant_label', v.label,
        'price', coalesce(v.price_override, f.display_price), 'image', f.image_url,
        'stock', v.stock_qty, 'shop_name', f.shop_name,
        'qty', greatest(1, least(coalesce(nullif(e.j->>'qty', '')::int, 1), 99, case when v.stock_qty > 0 then v.stock_qty else 99 end))
      ) order by e.ord)
    from jsonb_array_elements(p_items) with ordinality as e(j, ord)
    join public.product_variants v on v.id = nullif(e.j->>'variant_id', '')::uuid and v.is_active
    join public.product_feed f on f.id = v.product_id
  ), '[]'::jsonb);
end $$;
grant execute on function public.cart_lookup(jsonb) to anon, authenticated;

create or replace function public.my_cart() returns jsonb
language sql stable set search_path = public as $$
  select public.cart_lookup(coalesce(
    (select jsonb_agg(jsonb_build_object('variant_id', variant_id, 'qty', quantity) order by created_at)
       from public.cart_items where user_id = auth.uid() and not saved_for_later), '[]'::jsonb))
$$;
revoke all on function public.my_cart() from public, anon;
grant execute on function public.my_cart() to authenticated;

-- set one line (0 removes it)
create or replace function public.cart_set(p_variant uuid, p_qty int) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if p_qty is null or p_qty <= 0 then
    delete from public.cart_items where user_id = auth.uid() and variant_id = p_variant;
  else
    insert into public.cart_items (user_id, variant_id, quantity) values (auth.uid(), p_variant, least(p_qty, 99))
    on conflict (user_id, variant_id) do update set quantity = least(p_qty, 99), saved_for_later = false;
  end if;
end $$;
revoke all on function public.cart_set(uuid, int) from public, anon;
grant execute on function public.cart_set(uuid, int) to authenticated;

-- add a guest cart to the signed-in cart once, right after sign-in
create or replace function public.cart_merge(p_items jsonb) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 100 then return; end if;
  insert into public.cart_items (user_id, variant_id, quantity)
  select auth.uid(), v.id, least(greatest(coalesce(nullif(e->>'qty', '')::int, 1), 1), 99)
    from jsonb_array_elements(p_items) e
    join public.product_variants v on v.id = nullif(e->>'variant_id', '')::uuid and v.is_active
  on conflict (user_id, variant_id) do update
    set quantity = least(public.cart_items.quantity + excluded.quantity, 99), saved_for_later = false;
end $$;
revoke all on function public.cart_merge(jsonb) from public, anon;
grant execute on function public.cart_merge(jsonb) to authenticated;

-- so a change on the phone appears on the website (and the other way round) without a refresh
do $$ begin
  alter table public.cart_items replica identity full;
  alter publication supabase_realtime add table public.cart_items;
exception when duplicate_object then null; when undefined_object then null; end $$;
