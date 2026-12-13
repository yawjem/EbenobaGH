-- Returns, damaged-in-transport only.
-- The ONLY ground for a return is that the item broke while being transported. The evidence is one photo, taken live in the app,
-- of the delivery rider holding the broken item with the rider's face clearly visible. Requests are created only by the
-- `return-request` Edge Function (which checks the photo); buyers can no longer insert return rows directly.

-- ---------- columns ----------
alter table public.return_requests drop constraint if exists return_requests_reason_check;
alter table public.return_requests add constraint return_requests_reason_check
  check (reason in ('damaged_in_transit','defective','wrong_item','not_as_described','changed_mind','other'));   -- older values stay valid for old rows
alter table public.return_requests
  add column if not exists rider_id uuid references public.profiles(id),
  add column if not exists photo_check jsonb,                    -- what the automatic photo check saw
  add column if not exists manual_review boolean not null default false,   -- true when the check was inconclusive: a person must look at the photo
  add column if not exists reported_before_delivery boolean not null default false;   -- raised while the rider was still at the door
create index if not exists return_requests_rider on public.return_requests (rider_id);
create unique index if not exists return_requests_one_open_per_item
  on public.return_requests (package_id, coalesce(order_item_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where status not in ('rejected','closed');

-- New requests must use the one allowed reason, whatever the client sends.
create or replace function public.returns_before_insert() returns trigger
language plpgsql set search_path = public as $$
begin
  select shop_id, rider_id into new.shop_id, new.rider_id from public.packages where id = new.package_id;
  new.reason := 'damaged_in_transit';
  new.seller_due_at := now() + make_interval(hours => coalesce(public.setting_num('seller_response_hours'), 48)::int);
  return new;
end $$;

-- Buyers can no longer create return rows themselves (the Edge Function does it after checking the photo).
drop policy if exists returns_insert on public.return_requests;

-- Sellers may view the evidence for returns on their own packages (signed links).
drop policy if exists "shop owner reads return evidence" on storage.objects;
create policy "shop owner reads return evidence" on storage.objects for select to authenticated
  using (bucket_id = 'return-evidence' and exists (
    select 1 from public.return_requests r where name = any (r.photos) and public.owns_shop(r.shop_id)));

-- ---------- settings ----------
insert into public.platform_settings (key, value, description) values
  ('return_report_minutes', '120', 'Damaged-in-transport returns: minutes after delivery is confirmed during which the customer can still report it (the photo must show the rider)')
on conflict (key) do nothing;

-- ---------- attempts (stops endless retries of the photo check, which costs money) ----------
create table if not exists public.return_photo_attempts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  package_id uuid not null references public.packages(id) on delete cascade,
  attempts int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, package_id)
);
alter table public.return_photo_attempts enable row level security;   -- no policies: server only

create or replace function public.return_attempt(p_user uuid, p_package uuid) returns int
language sql security definer set search_path = public as $$
  insert into public.return_photo_attempts (user_id, package_id, attempts) values (p_user, p_package, 1)
  on conflict (user_id, package_id) do update set attempts = return_photo_attempts.attempts + 1, updated_at = now()
  returning attempts
$$;

-- ---------- eligibility (one place for the rules) ----------
-- Returns null when allowed, otherwise a code: not_your_package | not_eligible_yet | window_closed | bad_item | already_requested
create or replace function public._return_problem(p_user uuid, p_package uuid, p_item uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare pk public.packages; o_buyer uuid; mins int := coalesce(public.setting_num('return_report_minutes'), 120)::int;
begin
  select * into pk from public.packages where id = p_package;
  if not found then return 'not_your_package'; end if;
  select buyer_id into o_buyer from public.orders where id = pk.order_id;
  if o_buyer is distinct from p_user then return 'not_your_package'; end if;
  if p_item is not null and not exists (select 1 from public.order_items where id = p_item and package_id = p_package) then return 'bad_item'; end if;
  if pk.status in ('dispatched','in_transit') then null;                       -- the rider is on the way / at the door
  elsif pk.status = 'delivered' and pk.delivered_at is not null and pk.delivered_at > now() - make_interval(mins => mins) then null;
  elsif pk.status in ('delivered','completed','returned','refunded') then return 'window_closed';
  else return 'not_eligible_yet'; end if;
  if exists (select 1 from public.return_requests r where r.package_id = p_package
              and coalesce(r.order_item_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(p_item, '00000000-0000-0000-0000-000000000000'::uuid)
              and r.status not in ('rejected','closed')) then return 'already_requested'; end if;
  return null;
end $$;
revoke execute on function public._return_problem(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public._return_problem(uuid, uuid, uuid) to service_role;

-- What the app shows on an order: may this package be reported, and for how long?
create or replace function public.my_return_options(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare mins int := coalesce(public.setting_num('return_report_minutes'), 120)::int; r jsonb;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'package_id', pk.id, 'status', pk.status,
      'can_report', (pk.status in ('dispatched','in_transit')) or (pk.status = 'delivered' and pk.delivered_at > now() - make_interval(mins => mins)),
      'before_delivery', pk.status in ('dispatched','in_transit'),
      'minutes_left', case when pk.status = 'delivered' and pk.delivered_at is not null then greatest(0, ceil(extract(epoch from (pk.delivered_at + make_interval(mins => mins) - now())) / 60))::int end,
      'window_minutes', mins)), '[]'::jsonb) into r
    from public.packages pk join public.orders o on o.id = pk.order_id
   where pk.order_id = p_order and o.buyer_id = auth.uid();
  return r;
end $$;
revoke execute on function public.my_return_options(uuid) from public, anon;
grant execute on function public.my_return_options(uuid) to authenticated;

-- ---------- create the request (service role only; called by the Edge Function after the photo is stored) ----------
create or replace function public.create_return(p_user uuid, p_package uuid, p_item uuid, p_details text, p_photos text[],
                                                p_check jsonb, p_manual boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare prob text := public._return_problem(p_user, p_package, p_item); pk public.packages; v_id uuid;
begin
  if prob is not null then raise exception '%', prob; end if;
  if coalesce(array_length(p_photos, 1), 0) < 1 then raise exception 'no_photo'; end if;
  select * into pk from public.packages where id = p_package;
  insert into public.return_requests (package_id, order_item_id, buyer_id, reason, details, photos, photo_check, manual_review, reported_before_delivery)
  values (p_package, p_item, p_user, 'damaged_in_transit', nullif(left(trim(coalesce(p_details, '')), 1000), ''), p_photos, p_check, coalesce(p_manual, false), pk.status in ('dispatched','in_transit'))
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.create_return(uuid, uuid, uuid, text, text[], jsonb, boolean) from public, anon, authenticated;
grant execute on function public.create_return(uuid, uuid, uuid, text, text[], jsonb, boolean) to service_role;

-- ---------- a damage report stops the rider from confirming delivery until Ebenoba has looked at it ----------
create or replace function public.confirm_delivery(p_package uuid, p_pin text, p_received_by text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pk public.packages; v public.package_pins; c_max constant int := 5;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into pk from public.packages where id = p_package for update;
  if not found or pk.rider_id is distinct from auth.uid() then raise exception 'not_your_package'; end if;
  if pk.status not in ('assigned','dispatched','in_transit') then raise exception 'wrong_status'; end if;
  if coalesce(trim(p_received_by),'') = '' then raise exception 'receiver_required'; end if;
  if exists (select 1 from public.return_requests r where r.package_id = p_package and r.status in ('requested','approved','escalated'))
    then return jsonb_build_object('ok', false, 'reason', 'damage_reported'); end if;

  select * into v from public.package_pins where package_id = p_package for update;
  if not found then raise exception 'no_pin'; end if;
  if v.attempts >= c_max then return jsonb_build_object('ok', false, 'reason', 'locked'); end if;

  if trim(coalesce(p_pin,'')) <> v.pin then
    update public.package_pins set attempts = attempts + 1 where package_id = p_package;
    return jsonb_build_object('ok', false, 'reason', case when v.attempts + 1 >= c_max then 'locked' else 'wrong_pin' end,
                              'attempts_left', greatest(c_max - v.attempts - 1, 0));
  end if;

  perform set_config('app.pin_ok', p_package::text, true);   -- transaction-local
  update public.packages set status = 'delivered', delivered_to_name = trim(p_received_by) where id = p_package;
  perform set_config('app.pin_ok', '', true);
  return jsonb_build_object('ok', true);
end $$;

-- ---------- notifications ----------
create or replace function public.notify_return_events() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_owner uuid; v_no text; v_shop text; v_title text;
begin
  select pk.order_number, s.owner_id, s.name into v_no, v_owner, v_shop from public.packages pk left join public.shops s on s.id = pk.shop_id where pk.id = new.package_id;
  if tg_op = 'INSERT' then
    if v_owner is not null then
      insert into public.notification_outbox (user_id, kind, payload, channels)
      values (v_owner, 'seller_return_requested', jsonb_build_object('order_number', v_no, 'return_id', new.id), '{push}');
    end if;
  elsif new.status is distinct from old.status and new.status in ('approved','rejected','refunded') then
    insert into public.notification_outbox (user_id, kind, payload, channels)
    values (new.buyer_id, 'return_' || new.status::text, jsonb_build_object('order_number', v_no, 'shop_name', v_shop,
            'reason', coalesce(new.seller_note, new.admin_note), 'amount', new.refund_amount), '{push,email}');
  end if;
  return new;
end $$;
drop trigger if exists trg_notify_return_events on public.return_requests;
create trigger trg_notify_return_events after insert or update of status on public.return_requests
  for each row execute function public.notify_return_events();
