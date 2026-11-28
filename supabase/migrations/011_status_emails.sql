-- Customer status messages for two more steps, plus a place to see why a message failed. Run after 010.
--   * "The shop is preparing your order"  (package status: processing)
--   * "A rider is assigned"               (package status: assigned; carries the rider's first name)
-- The message wording lives in supabase/functions/_shared/templates.ts.
alter table public.notification_outbox add column if not exists last_error text;

create or replace function public.on_package_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_buyer uuid; v_order_no text; v_shop text; v_pin text; v_rider text;
begin
  if tg_op = 'INSERT' then
    insert into public.package_status_history (package_id, status, changed_by)
    values (new.id, new.status, auth.uid());
    return new;
  end if;

  if new.status is distinct from old.status then
    insert into public.package_status_history (package_id, status, changed_by)
    values (new.id, new.status, auth.uid());

    if new.status = 'delivered' then
      update public.ledger_entries
         set available_at = new.payout_release_at
       where package_id = new.id and status = 'pending' and entry_type = 'sale_earning';
    end if;

    if new.status in ('paid','processing','ready','assigned','dispatched','in_transit','awaiting_pickup','delivered','cancelled') then
      select o.buyer_id, o.order_number into v_buyer, v_order_no
        from public.orders o where o.id = new.order_id;
      select name into v_shop from public.shops where id = new.shop_id;
      if new.status = 'in_transit' and new.delivery_method = 'rider' then
        select pin into v_pin from public.package_pins where package_id = new.id;
      end if;
      if new.status = 'assigned' and new.rider_id is not null then
        select split_part(coalesce(full_name, ''), ' ', 1) into v_rider from public.profiles where id = new.rider_id;
      end if;
      insert into public.notification_outbox (user_id, kind, payload)
      values (v_buyer, 'package_' || new.status::text, jsonb_build_object(
        'package_id', new.id, 'order_id', new.order_id, 'order_number', v_order_no,
        'shop_name', v_shop, 'courier_name', new.courier_name,
        'tracking_number', new.tracking_number, 'delivery_method', new.delivery_method,
        'pin', v_pin, 'rider_name', nullif(v_rider, '')));
    end if;
  end if;
  return new;
end $$;
