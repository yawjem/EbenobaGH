-- SMS for shop owners (new paid order) and riders (a delivery is assigned to them). Run after 033.
-- Shop owners keep push + email; SMS is added. Riders get push + SMS.
-- The text itself lives in supabase/functions/_shared/templates.ts; redeploy send-notifications after this.

create or replace function public.notify_seller_new_package() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_owner uuid;
begin
  if new.status = 'paid' and (tg_op = 'INSERT' or old.status is distinct from 'paid') then
    select owner_id into v_owner from public.shops where id = new.shop_id;
    if v_owner is not null then
      insert into public.notification_outbox (user_id, kind, payload, channels)
      values (v_owner, 'seller_new_order', jsonb_build_object(
        'package_id', new.id, 'order_number', new.order_number, 'amount', new.subtotal), '{push,email,sms}');
    end if;
  end if;
  return new;
end $$;

create or replace function public.notify_rider_assignment() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_shop text; v_city text;
begin
  if new.rider_id is not null and new.rider_id is distinct from old.rider_id
     and new.status not in ('delivered','completed','cancelled','returned','refunded') then
    select name into v_shop from public.shops where id = new.shop_id;
    v_city := coalesce(new.ship_to->>'city', '');
    insert into public.notification_outbox (user_id, kind, payload, channels)
    values (new.rider_id, 'rider_new_assignment', jsonb_build_object(
      'package_id', new.id, 'order_number', new.order_number, 'shop_name', v_shop, 'where_text', v_city), '{push,sms}');
  end if;
  return new;
end $$;

drop trigger if exists trg_notify_rider_assignment on public.packages;
create trigger trg_notify_rider_assignment after update of rider_id on public.packages
  for each row execute function public.notify_rider_assignment();
