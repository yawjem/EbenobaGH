-- Review alerts. Run after 030.
--  1. Shop owner gets a push + email when a product receives a review.
--  2. "View reviews" on My Shop products: counts, with how many the owner has not opened yet.
--  3. Buyers are reminded to review an item 10 hours after the package is delivered (once per package, text only).

-- 1. new review -> shop owner
create or replace function public.notify_seller_new_review() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_owner uuid; v_title text; v_shop text;
begin
  select s.owner_id, p.title, s.name into v_owner, v_title, v_shop
    from public.products p join public.shops s on s.id = p.shop_id where p.id = new.product_id;
  if v_owner is not null then
    insert into public.notification_outbox (user_id, kind, payload, channels)
    values (v_owner, 'seller_new_review', jsonb_build_object(
      'product_id', new.product_id, 'product_title', v_title, 'shop_name', v_shop,
      'rating', new.rating, 'comment', left(coalesce(new.comment, ''), 240)), '{push,email}');
  end if;
  return new;
end $$;
drop trigger if exists trg_notify_seller_new_review on public.reviews;
create trigger trg_notify_seller_new_review after insert on public.reviews
  for each row execute function public.notify_seller_new_review();

-- 2. which reviews the owner has already opened
create table if not exists public.review_seen (
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  seen_at timestamptz not null default now(),
  primary key (user_id, product_id)
);
alter table public.review_seen enable row level security;   -- only the functions below touch it

create or replace function public.seller_review_counts(p_shop uuid)
returns table (product_id uuid, review_count int, unseen int, rating_avg numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.owns_shop(p_shop) or public.is_admin()) then raise exception 'Not allowed'; end if;
  return query
    select p.id, count(r.id)::int,
           count(r.id) filter (where r.created_at > coalesce(rs.seen_at, '-infinity'))::int,
           coalesce(round(avg(r.rating), 1), 0)
      from public.products p
      join public.reviews r on r.product_id = p.id and not r.is_hidden
      left join public.review_seen rs on rs.product_id = p.id and rs.user_id = auth.uid()
     where p.shop_id = p_shop
     group by p.id, rs.seen_at;
end $$;
grant execute on function public.seller_review_counts(uuid) to authenticated;

-- p_product = one product, or null = every product of the shops the caller owns
create or replace function public.mark_reviews_seen(p_product uuid default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_product is not null and not exists (select 1 from public.products p where p.id = p_product and public.owns_shop(p.shop_id)) then
    raise exception 'Not allowed';
  end if;
  insert into public.review_seen (user_id, product_id, seen_at)
  select auth.uid(), p.id, now() from public.products p
   where (p.id = p_product or (p_product is null and public.owns_shop(p.shop_id)))
  on conflict (user_id, product_id) do update set seen_at = now();
end $$;
grant execute on function public.mark_reviews_seen(uuid) to authenticated;

-- 3. buyer reminder, 10 hours after delivery. One per package (the first item still without a review).
-- Looks at packages delivered between 10 hours and 7 days ago, so a late run catches up but old orders are never nagged.
create or replace function public.queue_review_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with due as (
    select distinct on (pk.id) pk.id as package_id, pk.order_id, pk.order_number, o.buyer_id,
           oi.product_id, oi.title,
           (select count(*) from public.order_items x where x.package_id = pk.id
              and not exists (select 1 from public.reviews r where r.order_item_id = x.id)) as open_items
      from public.packages pk
      join public.orders o on o.id = pk.order_id
      join public.order_items oi on oi.package_id = pk.id
     where pk.status in ('delivered', 'completed')
       and pk.delivered_at <= now() - interval '10 hours'
       and pk.delivered_at >= now() - interval '7 days'
       and not exists (select 1 from public.reviews r where r.order_item_id = oi.id)
       and not exists (select 1 from public.notification_outbox q where q.kind = 'review_reminder' and q.payload ->> 'package_id' = pk.id::text)
     order by pk.id, oi.id
  ), ins as (
    insert into public.notification_outbox (user_id, kind, payload, channels)
    select d.buyer_id, 'review_reminder',
           jsonb_build_object('package_id', d.package_id, 'order_id', d.order_id, 'order_number', d.order_number,
                              'product_id', d.product_id, 'product_title', d.title, 'more_items', greatest(d.open_items - 1, 0)),
           '{push,email}'
      from due d returning 1)
  select count(*) into n from ins;
  return n;
end $$;
revoke execute on function public.queue_review_reminders() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('review-reminders', '15 * * * *', 'select public.queue_review_reminders()');
  else
    raise notice 'pg_cron is not enabled: schedule it by hand, see the README (Update 32).';
  end if;
end $$;
