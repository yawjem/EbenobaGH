-- Reviews, delivery estimate on product pages, and indexes for large catalogues. Run after 019.

-- ===== REVIEWS ============================================================================================
-- Rules: only a buyer whose package was delivered can review that item (already enforced), one review per order item,
-- the buyer may edit it for 14 days, the seller may add ONE public reply, an admin may hide a review.
-- The reviews table itself is private (buyer ids stay hidden); everyone reads through the functions below.
alter table public.reviews
  add column is_hidden boolean not null default false,
  add column seller_reply text check (seller_reply is null or char_length(seller_reply) <= 1000),
  add column replied_at timestamptz,
  add column updated_at timestamptz not null default now();
alter table public.reviews add constraint reviews_comment_len check (comment is null or char_length(comment) <= 2000);

drop policy reviews_read on public.reviews;
create policy reviews_read_own   on public.reviews for select to authenticated using (buyer_id = auth.uid());
create policy reviews_read_shop  on public.reviews for select to authenticated using (exists (select 1 from public.products p where p.id = product_id and public.owns_shop(p.shop_id)));
create policy reviews_read_admin on public.reviews for select to authenticated using (public.is_admin());
create policy reviews_update on public.reviews for update to authenticated
  using (buyer_id = auth.uid() or public.is_admin() or exists (select 1 from public.products p where p.id = product_id and public.owns_shop(p.shop_id)))
  with check (true);                                   -- the trigger below decides which columns each person may change
create policy reviews_admin_delete on public.reviews for delete to authenticated using (public.is_admin());

create function public.guard_review_write() returns trigger language plpgsql security definer set search_path = public as $$
declare v_item record; v_shop uuid;
begin
  if tg_op = 'INSERT' then
    select oi.product_id into v_item from public.order_items oi where oi.id = new.order_item_id;
    if v_item.product_id is distinct from new.product_id then raise exception 'review_product_mismatch'; end if;
    if not public.is_admin() then new.is_hidden := false; new.seller_reply := null; new.replied_at := null; end if;
    new.comment := nullif(btrim(new.comment), '');
    return new;
  end if;
  -- UPDATE
  if auth.uid() is null or public.is_admin() then new.updated_at := now(); return new; end if;   -- service role / admin
  select shop_id into v_shop from public.products where id = old.product_id;
  if new.product_id is distinct from old.product_id or new.order_item_id is distinct from old.order_item_id or new.buyer_id is distinct from old.buyer_id
     or new.is_hidden is distinct from old.is_hidden then raise exception 'review_locked'; end if;
  if old.buyer_id = auth.uid() then
    if new.seller_reply is distinct from old.seller_reply then raise exception 'review_locked'; end if;
    if old.created_at < now() - interval '14 days' then raise exception 'review_edit_window_over'; end if;
    new.comment := nullif(btrim(new.comment), '');
  elsif public.owns_shop(v_shop) then
    if new.rating is distinct from old.rating or new.comment is distinct from old.comment or new.photos is distinct from old.photos then raise exception 'review_locked'; end if;
    new.seller_reply := nullif(btrim(new.seller_reply), '');
    new.replied_at := case when new.seller_reply is null then null else now() end;
  else raise exception 'review_locked'; end if;
  new.updated_at := now();
  return new;
end $$;
create trigger trg_guard_review_write before insert or update on public.reviews for each row execute function public.guard_review_write();

-- Ratings: ignore hidden reviews; also keep the shop's rating current.
create or replace function public.refresh_product_rating() returns trigger language plpgsql security definer set search_path = public as $$
declare v_pid uuid := coalesce(new.product_id, old.product_id); v_shop uuid;
begin
  update public.products p
     set rating_avg   = coalesce((select round(avg(rating)::numeric, 2) from public.reviews where product_id = v_pid and not is_hidden), 0),
         rating_count = (select count(*) from public.reviews where product_id = v_pid and not is_hidden)
   where p.id = v_pid returning shop_id into v_shop;
  update public.shops s
     set rating_avg = coalesce((select round(avg(r.rating)::numeric, 2) from public.reviews r join public.products p on p.id = r.product_id where p.shop_id = v_shop and not r.is_hidden), 0)
   where s.id = v_shop;
  return null;
end $$;
drop trigger trg_review_rating on public.reviews;
create trigger trg_review_rating after insert or update or delete on public.reviews for each row execute function public.refresh_product_rating();

create index reviews_product_time on public.reviews (product_id, created_at desc, id desc) where not is_hidden;
create index reviews_buyer on public.reviews (buyer_id);

-- A page of reviews, newest first (keyset paging: pass the last row's created_at and id to get the next page).
create function public.product_reviews(p_product uuid, p_limit int default 10, p_before timestamptz default null, p_before_id uuid default null, p_stars int default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'created_at') desc, (x ->> 'id') desc), '[]'::jsonb) from (
    select jsonb_build_object('id', r.id, 'rating', r.rating, 'comment', r.comment, 'created_at', r.created_at,
             'name', coalesce(nullif(split_part(btrim(pr.full_name), ' ', 1), '') || coalesce(' ' || nullif(left(split_part(btrim(pr.full_name), ' ', 2), 1), '') || '.', ''), 'Verified buyer'),
             'seller_reply', r.seller_reply, 'replied_at', r.replied_at) as x
      from public.reviews r left join public.profiles pr on pr.id = r.buyer_id
     where r.product_id = p_product and not r.is_hidden
       and (p_stars is null or r.rating = p_stars)
       and (p_before is null or (r.created_at, r.id) < (p_before, p_before_id))
     order by r.created_at desc, r.id desc
     limit least(greatest(p_limit, 1), 30)) q
$$;
grant execute on function public.product_reviews(uuid, int, timestamptz, uuid, int) to anon, authenticated;

create function public.product_review_summary(p_product uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('avg', coalesce(round(avg(rating)::numeric, 1), 0), 'count', count(*),
           'stars', jsonb_build_object('1', count(*) filter (where rating = 1), '2', count(*) filter (where rating = 2), '3', count(*) filter (where rating = 3),
                                       '4', count(*) filter (where rating = 4), '5', count(*) filter (where rating = 5)))
    from public.reviews where product_id = p_product and not is_hidden
$$;
grant execute on function public.product_review_summary(uuid) to anon, authenticated;

-- Delivered items the signed-in buyer has not reviewed yet (optionally just for one product).
create function public.my_reviewable_items(p_product uuid default null) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select jsonb_build_object('order_item_id', oi.id, 'product_id', oi.product_id, 'title', oi.title, 'variant_label', oi.variant_label,
             'image_url', oi.image_url, 'order_number', pk.order_number) as x
      from public.order_items oi join public.packages pk on pk.id = oi.package_id join public.orders o on o.id = pk.order_id
     where auth.uid() is not null and o.buyer_id = auth.uid() and pk.status in ('delivered', 'completed')
       and (p_product is null or oi.product_id = p_product)
       and not exists (select 1 from public.reviews r where r.order_item_id = oi.id)
     order by pk.created_at desc limit 50) q
$$;
revoke execute on function public.my_reviewable_items(uuid) from public, anon;
grant execute on function public.my_reviewable_items(uuid) to authenticated;

-- ===== DELIVERY ESTIMATE FOR A PRODUCT PAGE ===============================================================
-- "Delivery to Kumasi: Sat 12 Dec - Mon 14 Dec, from GH₵20". Works for guests too (they pick a region and city).
create function public.product_delivery_estimate(p_product uuid, p_region text, p_city text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p public.products; sh public.shops; a public.addresses; m record; s record; f record; vid uuid; blk text;
        best jsonb; cheapest numeric;
begin
  select * into p from public.products where id = p_product and status = 'active';
  if not found then return null; end if;
  select * into sh from public.shops where id = p.shop_id;
  select v.id into vid from public.product_variants v where v.product_id = p.id and v.is_active and v.stock_qty > 0 limit 1;
  if vid is null then return jsonb_build_object('in_stock', false); end if;
  blk := public._rider_block(jsonb_build_array(jsonb_build_object('variant_id', vid, 'qty', 1)));
  a.country_code := 'GH'; a.region := p_region; a.city := nullif(btrim(coalesce(p_city, '')), '');
  for m in select * from public.delivery_methods where is_active and kind = 'local' order by sort loop
    continue when m.carrier = 'rider' and blk is not null;
    for s in select ds.* from public.delivery_speeds ds join public.delivery_method_speeds ms on ms.speed_code = ds.code
              where ms.method_code = m.code and ds.is_active order by ds.sort loop
      select * into f from public._package_fee(m.code, s.code, sh.region, sh.city, a, coalesce(p.weight_kg, 0.5));
      continue when not found;
      cheapest := least(coalesce(cheapest, f.fee), f.fee);
      if best is null or (f.eta_to, f.eta_from, f.fee) < ((best ->> 'eta_to')::date, (best ->> 'eta_from')::date, (best ->> 'fee')::numeric) then
        best := jsonb_build_object('method_label', m.label, 'speed_label', s.label, 'eta_from', f.eta_from, 'eta_to', f.eta_to, 'fee', f.fee);
      end if;
    end loop;
  end loop;
  if best is null then return jsonb_build_object('in_stock', true, 'deliverable', false); end if;
  return best || jsonb_build_object('in_stock', true, 'deliverable', true, 'cheapest_fee', cheapest);
end $$;
grant execute on function public.product_delivery_estimate(uuid, text, text) to anon, authenticated;

-- ===== SCALE ==============================================================================================
-- The home feed and "load more" pages read newest-first in keyset order; this index makes each page cost the same at 10 or 100,000 products.
create index products_active_feed on public.products (created_at desc, id desc) where status = 'active';
create index product_media_pick on public.product_media (product_id, kind, position);
create index order_items_product on public.order_items (product_id);

-- The planner guessed 1000 campaigns per product and chose to build the whole catalogue before sorting.
alter function public.active_campaign_for_product(uuid) rows 1;

-- ONE function that serves every product list (home, categories, search, "load more").
-- It first picks the ids of the page from the plain products table (using the indexes), and only then builds the rich rows
-- (price after campaigns, picture, stock) for those few ids. Cost per page stays the same at 100 or 1,000,000 products.
--   p_sort    'new' (default), 'low', 'high'      (price sorts use the seller's current price)
--   paging    p_offset for numbered pages (website search), or p_before + p_before_id for endless scroll (newest first)
--   p_count   also return the total number of matches (only the numbered-page website needs it)
create function public.catalog_page(
  p_q text default null, p_categories uuid[] default null, p_in_stock boolean default false, p_featured boolean default false,
  p_sort text default 'new', p_limit int default 30, p_offset int default 0,
  p_before timestamptz default null, p_before_id uuid default null, p_count boolean default false)
returns jsonb language plpgsql stable set search_path = public as $$
declare
  v_q   text := nullif(btrim(p_q), '');
  v_pat text := case when nullif(btrim(p_q), '') is null then null
                     else '%' || replace(replace(replace(btrim(p_q), '\', '\\'), '%', '\%'), '_', '\_') || '%' end;
  v_lim int := least(greatest(coalesce(p_limit, 30), 1), 60);
  v_off int := greatest(coalesce(p_offset, 0), 0);
  v_cur text := 'coalesce(case when p.sale_price is not null and (p.sale_starts_at is null or p.sale_starts_at <= now()) and (p.sale_ends_at is null or p.sale_ends_at >= now()) then p.sale_price end, p.price)';
  v_where text := ' where p.status = ''active'' ';
  v_ord text; items jsonb; total bigint; v_ids uuid[];
begin
  if v_q is not null then v_where := v_where || ' and (p.title ilike $1 or p.search_vector @@ plainto_tsquery(''simple'', $2))'; end if;
  if p_categories is not null then v_where := v_where || ' and p.category_id = any ($3)'; end if;
  if p_featured then v_where := v_where || ' and p.is_featured'; end if;
  if p_in_stock then v_where := v_where || ' and exists (select 1 from public.product_variants v where v.product_id = p.id and v.is_active and v.stock_qty > 0)'; end if;
  if p_before is not null and p_before_id is not null and coalesce(p_sort, 'new') = 'new' then v_where := v_where || ' and (p.created_at, p.id) < ($4, $5)'; end if;
  if p_sort = 'low' then v_ord := ' order by cur asc, p.id asc';
  elsif p_sort = 'high' then v_ord := ' order by cur desc, p.id desc';
  else v_ord := ' order by p.created_at desc, p.id desc'; end if;

  -- step 1: the ids of this page, straight from the indexes (a fraction of a millisecond)
  execute 'select coalesce(array_agg(k.id order by k.rn), ''{}'') from (
             select p.id, row_number() over (' || v_ord || ') as rn from (
               select p.id, p.created_at, ' || v_cur || ' as cur
                 from public.products p join public.shops s on s.id = p.shop_id and s.status = ''active'' ' || v_where || v_ord ||
              ' limit ' || v_lim || ' offset ' || v_off || ') p) k'
    into v_ids using v_pat, v_q, p_categories, p_before, p_before_id;
  -- step 2: the full rows for just those ids
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'title', f.title, 'price', f.price, 'display_price', f.display_price, 'image_url', f.image_url,
           'in_stock', f.in_stock, 'rating_avg', f.rating_avg, 'rating_count', f.rating_count, 'category_id', f.category_id, 'created_at', f.created_at)
           order by array_position(v_ids, f.id)), '[]'::jsonb)
    into items from public.product_feed f where f.id = any (v_ids);

  if p_count then
    execute 'select count(*) from public.products p join public.shops s on s.id = p.shop_id and s.status = ''active'' ' || v_where
      into total using v_pat, v_q, p_categories, p_before, p_before_id;
  end if;
  return jsonb_build_object('items', items, 'total', total);
end $$;
grant execute on function public.catalog_page(text, uuid[], boolean, boolean, text, int, int, timestamptz, uuid, boolean) to anon, authenticated;

-- Recommendations: look only at recent products in the shopper's categories instead of the whole catalogue.
create or replace function public.recommended_products(p_limit int default 20)
returns setof public.product_feed
language sql stable set search_path = public as $$
  with cat as (
    select category_id, sum(score) as s from public.user_product_interest where user_id = auth.uid() group by category_id),
  prod as (
    select product_id, score from public.user_product_interest where user_id = auth.uid()),
  cand as (
    select id from (
      select p.id, row_number() over (partition by p.category_id order by p.created_at desc) as rn
        from public.products p join cat on cat.category_id = p.category_id where p.status = 'active') t where rn <= 100
    union select product_id from prod)
  select f.*
    from cand join public.product_feed f on f.id = cand.id
    left join cat  on cat.category_id = f.category_id
    left join prod on prod.product_id = f.id
   order by coalesce(prod.score, 0) + coalesce(cat.s, 0) * 0.5 desc, f.created_at desc
   limit least(p_limit, 60)
$$;

-- Admin totals are worked out in the database. Reading every ledger row into the browser is wrong once there are more than 1,000
-- (the API silently stops at 1,000 rows), and the payout figures must never be wrong.
create function public.admin_shop_balances() returns table (shop_id uuid, held numeric, balance numeric, paid numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return query
    select l.shop_id,
           coalesce(sum(l.amount) filter (where l.entry_type = 'sale_earning' and l.status = 'pending'), 0),
           coalesce(sum(l.amount) filter (where l.status = 'available'), 0) + coalesce(sum(l.amount) filter (where l.entry_type = 'payout' and l.status <> 'void'), 0),
           -coalesce(sum(l.amount) filter (where l.entry_type = 'payout'), 0)
      from public.ledger_entries l group by l.shop_id;
end $$;
revoke execute on function public.admin_shop_balances() from public, anon;
grant execute on function public.admin_shop_balances() to authenticated;

create function public.admin_rider_stats() returns table (rider_id uuid, active bigint, today bigint, total bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return query
    select k.rider_id, count(*) filter (where k.status in ('assigned', 'dispatched', 'in_transit')),
           count(*) filter (where k.delivered_at >= date_trunc('day', now())),
           count(*) filter (where k.status in ('delivered', 'completed'))
      from public.packages k where k.rider_id is not null group by k.rider_id;
end $$;
revoke execute on function public.admin_rider_stats() from public, anon;
grant execute on function public.admin_rider_stats() to authenticated;
create index if not exists packages_rider on public.packages (rider_id) where rider_id is not null;
