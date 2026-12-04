-- Seller payouts: weekly batch -> admin approves -> Paystack Transfer (or marked paid by hand). Run after 014.

-- ---- settings (editable in the admin dashboard, Settings) ----
insert into public.platform_settings (key, value, description) values
  ('payout_weekday',            '3',  'Day the weekly payout batch is prepared: 1 = Monday ... 7 = Sunday (3 = Wednesday)'),
  ('payout_min',                '20', 'Smallest balance (GH₵) that is included in a weekly payout'),
  ('payout_details_hold_hours', '48', 'After a seller changes their payout details, payouts to them wait this many hours (protects against account takeover)')
on conflict (key) do nothing;

-- ---- how each seller wants to be paid ----
alter table public.shop_payout_details
  add column if not exists payout_method text check (payout_method in ('momo', 'bank')),
  add column if not exists account_name text,
  add column if not exists bank_code text,
  add column if not exists paystack_recipient_code text,
  add column if not exists recipient_key text;

-- updated_at moves only when the place the money goes to changes
create or replace function public.touch_payout_details() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT'
     or new.payout_method is distinct from old.payout_method
     or new.momo_network is distinct from old.momo_network
     or new.momo_number is distinct from old.momo_number
     or new.bank_name is distinct from old.bank_name
     or new.bank_code is distinct from old.bank_code
     or new.bank_account_number is distinct from old.bank_account_number
     or new.account_name is distinct from old.account_name then
    new.updated_at := now();
  else
    new.updated_at := old.updated_at;
  end if;
  -- sellers cannot set Paystack's own fields; only the Edge Function (service role) can
  if auth.uid() is not null and not public.is_admin() then
    if tg_op = 'INSERT' then new.paystack_recipient_code := null; new.recipient_key := null;
    else new.paystack_recipient_code := old.paystack_recipient_code; new.recipient_key := old.recipient_key; end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_touch_payout_details on public.shop_payout_details;
create trigger trg_touch_payout_details before insert or update on public.shop_payout_details
  for each row execute function public.touch_payout_details();

-- ---- payouts ----
alter table public.payouts
  add column if not exists destination json,
  add column if not exists period_end timestamptz,
  add column if not exists attempts int not null default 0,
  add column if not exists transfer_ref text unique,
  add column if not exists transfer_code text,
  add column if not exists failure_reason text,
  add column if not exists approved_by uuid references public.profiles(id),
  add column if not exists approved_at timestamptz,
  add column if not exists paid_at timestamptz,
  add column if not exists source text not null default 'weekly';

alter table public.payouts drop constraint if exists payouts_status_check;
alter table public.payouts add constraint payouts_status_check
  check (status in ('pending', 'pending_approval', 'processing', 'paid', 'failed', 'cancelled'));

-- only one unfinished payout per shop (a failed one blocks a new one until it is retried or cancelled)
create unique index if not exists payouts_one_open_per_shop on public.payouts (shop_id)
  where status in ('pending_approval', 'processing', 'failed');

-- ---- balances ----
-- money the shop has earned, past the return window, and not yet paid out (ledger view)
create or replace function public.shop_available_balance(p_shop uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(amount) filter (where status = 'available'), 0)
       + coalesce(sum(amount) filter (where entry_type = 'payout' and status <> 'void'), 0)
  from public.ledger_entries where shop_id = p_shop
$$;

-- part of it already promised to an unfinished payout
create or replace function public.shop_reserved(p_shop uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(amount), 0) from public.payouts
  where shop_id = p_shop and status in ('pending_approval', 'processing', 'failed')
$$;

create or replace function public.shop_ready_balance(p_shop uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select greatest(public.shop_available_balance(p_shop) - public.shop_reserved(p_shop), 0)
$$;
revoke all on function public.shop_available_balance(uuid), public.shop_reserved(uuid), public.shop_ready_balance(uuid) from public, anon, authenticated;
grant execute on function public.shop_available_balance(uuid), public.shop_reserved(uuid), public.shop_ready_balance(uuid) to service_role;

-- What the seller's Earnings screen shows.
create or replace function public.my_payout_summary() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s uuid;
begin
  select id into s from public.shops where owner_id = auth.uid() order by created_at limit 1;
  if s is null then return null; end if;
  return jsonb_build_object(
    'shop_id', s,
    'held',       coalesce((select sum(amount) from public.ledger_entries where shop_id = s and entry_type = 'sale_earning' and status = 'pending'), 0),
    'ready',      public.shop_ready_balance(s),
    'in_transit', public.shop_reserved(s),
    'paid',       coalesce((select sum(amount) from public.payouts where shop_id = s and status = 'paid'), 0),
    'weekday',    coalesce(public.setting_num('payout_weekday'), 3)::int,
    'minimum',    coalesce(public.setting_num('payout_min'), 20),
    'hold_days',  coalesce(public.setting_num('payout_hold_days'), 7)::int,
    'details_ok', exists (select 1 from public.shop_payout_details d where d.shop_id = s and public.payout_details_complete(d)));
end $$;
revoke all on function public.my_payout_summary() from public, anon;
grant execute on function public.my_payout_summary() to authenticated;

-- ---- is the "how we pay you" form complete? ----
create or replace function public.payout_details_complete(d public.shop_payout_details) returns boolean
language sql immutable as $$
  select case d.payout_method
    when 'momo' then coalesce(d.momo_network, '') <> '' and coalesce(d.momo_number, '') <> '' and coalesce(d.account_name, '') <> ''
    when 'bank' then coalesce(d.bank_code, '') <> '' and coalesce(d.bank_account_number, '') <> '' and coalesce(d.account_name, '') <> ''
    else false end
$$;

create or replace function public.payout_destination(d public.shop_payout_details) returns json
language sql immutable as $$
  select case d.payout_method
    when 'momo' then json_build_object('method', 'momo', 'network', d.momo_network, 'number', d.momo_number, 'name', d.account_name)
    else json_build_object('method', 'bank', 'bank', d.bank_name, 'bank_code', d.bank_code, 'number', d.bank_account_number, 'name', d.account_name) end
$$;

-- ---- create payouts ----
-- one shop, now (used by the admin "Create payout" button and by the weekly batch)
create or replace function public._create_payout(p_shop uuid, p_source text) returns uuid
language plpgsql security definer set search_path = public as $$
declare d public.shop_payout_details; amt numeric; pid uuid;
begin
  select * into d from public.shop_payout_details where shop_id = p_shop;
  if not found or not public.payout_details_complete(d) then raise exception 'This shop has not said how it wants to be paid yet'; end if;
  amt := public.shop_ready_balance(p_shop);
  if amt <= 0 then raise exception 'Nothing is ready to pay out'; end if;
  insert into public.payouts (shop_id, amount, method, status, destination, period_end, source)
  values (p_shop, amt, d.payout_method, 'pending_approval', public.payout_destination(d), now(), p_source)
  returning id into pid;
  return pid;
end $$;
revoke all on function public._create_payout(uuid, text) from public, anon, authenticated;

-- the weekly batch: on payout day (or when forced), every shop with enough money and complete, settled details
create or replace function public.create_payout_batch(p_force boolean default false) returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; minimum numeric; hold_h numeric;
begin
  if not p_force and extract(isodow from now())::int <> coalesce(public.setting_num('payout_weekday'), 3)::int then return 0; end if;
  minimum := coalesce(public.setting_num('payout_min'), 20);
  hold_h  := coalesce(public.setting_num('payout_details_hold_hours'), 48);
  for r in
    select s.id from public.shops s
      join public.shop_payout_details d on d.shop_id = s.id
     where s.status = 'active' and public.payout_details_complete(d)
       and d.updated_at <= now() - make_interval(hours => hold_h::int)
       and public.shop_ready_balance(s.id) >= minimum
  loop
    begin
      perform public._create_payout(r.id, 'weekly'); n := n + 1;
    exception when unique_violation then null;   -- already has an unfinished payout
    end;
  end loop;
  return n;
end $$;
revoke all on function public.create_payout_batch(boolean) from public, anon, authenticated;
grant execute on function public.create_payout_batch(boolean) to service_role;

create or replace function public.admin_create_payout_batch() returns int
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return public.create_payout_batch(true);
end $$;
revoke all on function public.admin_create_payout_batch() from public, anon;
grant execute on function public.admin_create_payout_batch() to authenticated;

create or replace function public.admin_create_payout(p_shop uuid) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return public._create_payout(p_shop, 'manual');
end $$;
revoke all on function public.admin_create_payout(uuid) from public, anon;
grant execute on function public.admin_create_payout(uuid) to authenticated;

-- ---- finish a payout (paid or failed). Safe to call twice. ----
create or replace function public._finish_payout(p_id uuid, p_ok boolean, p_reason text, p_reference text) returns boolean
language plpgsql security definer set search_path = public as $$
declare p public.payouts;
begin
  select * into p from public.payouts where id = p_id for update;
  if not found then return false; end if;
  if p_ok then
    if p.status = 'paid' or p.status = 'cancelled' then return false; end if;
    update public.payouts set status = 'paid', paid_at = now(), failure_reason = null, reference = coalesce(p_reference, reference) where id = p_id;
    insert into public.ledger_entries (shop_id, entry_type, amount, status, note)
    values (p.shop_id, 'payout', -p.amount, 'paid_out', 'Payout ' || coalesce(p_reference, p.reference, left(p.id::text, 8)));
    return true;
  else
    if p.status <> 'processing' then return false; end if;
    update public.payouts set status = 'failed', failure_reason = left(coalesce(p_reason, 'The transfer failed'), 300) where id = p_id;
    return true;
  end if;
end $$;
revoke all on function public._finish_payout(uuid, boolean, text, text) from public, anon, authenticated;
grant execute on function public._finish_payout(uuid, boolean, text, text) to service_role;

-- Edge Function: take the payout for sending (only one caller can win)
create or replace function public.claim_payout(p_id uuid, p_admin uuid) returns public.payouts
language plpgsql security definer set search_path = public as $$
declare p public.payouts;
begin
  update public.payouts
     set status = 'processing', approved_by = p_admin, approved_at = now(), attempts = attempts + 1,
         transfer_ref = 'eb-po-' || id::text || '-' || (attempts + 1)::text, failure_reason = null
   where id = p_id and status in ('pending_approval', 'failed')
   returning * into p;
  return p;
end $$;
revoke all on function public.claim_payout(uuid, uuid) from public, anon, authenticated;
grant execute on function public.claim_payout(uuid, uuid) to service_role;

-- Admin: the money was sent by hand (MoMo / bank), so just record it
create or replace function public.admin_mark_payout_paid(p_id uuid, p_reference text) returns boolean
language plpgsql security definer set search_path = public as $$
declare p public.payouts;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  select * into p from public.payouts where id = p_id;
  if not found or p.status not in ('pending_approval', 'failed') then raise exception 'This payout cannot be marked as paid'; end if;
  update public.payouts set status = 'processing', approved_by = auth.uid(), approved_at = now() where id = p_id;
  return public._finish_payout(p_id, true, null, nullif(trim(p_reference), ''));
end $$;
revoke all on function public.admin_mark_payout_paid(uuid, text) from public, anon;
grant execute on function public.admin_mark_payout_paid(uuid, text) to authenticated;

create or replace function public.admin_cancel_payout(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  update public.payouts set status = 'cancelled' where id = p_id and status in ('pending_approval', 'failed');
  return found;
end $$;
revoke all on function public.admin_cancel_payout(uuid) from public, anon;
grant execute on function public.admin_cancel_payout(uuid) to authenticated;

-- ---- schedule: prepares the batch every morning; it only does anything on the payout weekday ----
-- Run this once in the SQL editor (needs the pg_cron extension, already used for the other jobs):
-- select cron.schedule('weekly-payout-batch', '0 7 * * *', 'select public.create_payout_batch()');
