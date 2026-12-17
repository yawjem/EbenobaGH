-- Emails for shop owners and admins. Run after 029.
--  1. A shop owner now gets an EMAIL (as well as the app push) when a paid order arrives. Works for web-only sellers too.
--  2. Admins get an email + push when a seller flags a packing slip.
--  3. Every evening each shop owner with orders left untouched for more than 24 hours gets one reminder (email + push).
-- The existing send-notifications worker delivers all of these; nothing new to deploy except its updated templates.

create or replace function public.notify_seller_new_package() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_owner uuid;
begin
  if new.status = 'paid' and (tg_op = 'INSERT' or old.status is distinct from 'paid') then
    select owner_id into v_owner from public.shops where id = new.shop_id;
    if v_owner is not null then
      insert into public.notification_outbox (user_id, kind, payload, channels)
      values (v_owner, 'seller_new_order', jsonb_build_object(
        'package_id', new.id, 'order_number', new.order_number, 'amount', new.subtotal), '{push,email}');
    end if;
  end if;
  return new;
end $$;

create or replace function public.flag_packing_slip(p_package uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare pk public.packages; v_id uuid; v_shop text;
begin
  select * into pk from public.packages where id = p_package;
  if not found or not public.owns_shop(pk.shop_id) then raise exception 'Not allowed'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Please say what is wrong on the slip'; end if;
  if exists (select 1 from public.packing_slip_flags where package_id = p_package and status = 'open') then
    raise exception 'This slip is already flagged. Ebenoba GH will review it.';
  end if;
  insert into public.packing_slip_flags (package_id, shop_id, flagged_by, reason)
  values (p_package, pk.shop_id, auth.uid(), btrim(p_reason)) returning id into v_id;

  select name into v_shop from public.shops where id = pk.shop_id;
  insert into public.notification_outbox (user_id, kind, payload, channels)
  select a.id, 'admin_slip_flag', jsonb_build_object('order_number', pk.order_number, 'shop_name', v_shop, 'reason', left(btrim(p_reason), 300)), '{push,email}'
    from public.profiles a where a.role = 'admin';
  return v_id;
end $$;
grant execute on function public.flag_packing_slip(uuid, text) to authenticated;

-- Evening reminder: "paid" (never started) for more than 24 hours. One message per shop owner, at most once a day.
create or replace function public.queue_overdue_order_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with waiting as (
    select s.owner_id, s.name as shop_name, pk.order_number,
           coalesce((select max(h.created_at) from public.package_status_history h where h.package_id = pk.id and h.status = 'paid'), pk.created_at) as since
      from public.packages pk join public.shops s on s.id = pk.shop_id
     where pk.status = 'paid' and s.owner_id is not null
  ), late as (
    select * from waiting where since < now() - interval '24 hours'
  ), per_owner as (
    select owner_id, count(*) as cnt, max(extract(epoch from (now() - since)) / 3600)::int as oldest_hours,
           (array_agg(order_number order by since))[1:8] as order_numbers, min(shop_name) as shop_name
      from late group by owner_id
  ), ins as (
    insert into public.notification_outbox (user_id, kind, payload, channels)
    select p.owner_id, 'seller_orders_overdue',
           jsonb_build_object('count', p.cnt, 'oldest_hours', p.oldest_hours, 'order_numbers', to_jsonb(p.order_numbers), 'shop_name', p.shop_name),
           '{push,email}'
      from per_owner p
     where not exists (select 1 from public.notification_outbox o where o.user_id = p.owner_id and o.kind = 'seller_orders_overdue' and o.created_at > now() - interval '20 hours')
    returning 1)
  select count(*) into n from ins;
  return n;
end $$;
revoke execute on function public.queue_overdue_order_reminders() from public, anon, authenticated;

-- Runs every day at 18:00 (Accra time = UTC). Needs the pg_cron extension (already used for other jobs).
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('seller-overdue-reminders', '0 18 * * *', 'select public.queue_overdue_order_reminders()');
  else
    raise notice 'pg_cron is not enabled: schedule it by hand, see the README (Update 31).';
  end if;
end $$;
