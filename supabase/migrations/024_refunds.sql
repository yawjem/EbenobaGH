-- Refunds to customers, sent through Paystack from the admin web portal (Edge Function `refunds`).
-- Rules: admin only; one live refund per return; never more than was paid; every attempt is recorded;
-- the seller's earnings are reduced only when the admin chooses "the seller bears the cost".

create table if not exists public.refunds (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.return_requests(id) on delete restrict,
  order_id uuid not null references public.orders(id),
  package_id uuid not null references public.packages(id),
  payment_id uuid references public.payments(id),               -- null for a refund recorded by hand
  buyer_id uuid not null references public.profiles(id),
  amount numeric(12,2) not null check (amount > 0),
  status text not null default 'processing' check (status in ('processing','needs_attention','succeeded','failed')),
  method text not null default 'paystack' check (method in ('paystack','manual')),
  paystack_status text,                                          -- what Paystack last said: pending, processing, needs-attention, processed, failed
  paystack_refund_id text,
  reference text not null unique,                                -- sent to Paystack as the refund reference (8-64 chars)
  cost_bearer text not null default 'platform' check (cost_bearer in ('platform','seller')),
  note text,
  failure_reason text,
  expected_at timestamptz,
  initiated_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists refunds_one_live_per_return on public.refunds (return_id) where status in ('processing','needs_attention','succeeded');
create index if not exists refunds_order on public.refunds (order_id);
create index if not exists refunds_package on public.refunds (package_id);
create index if not exists refunds_buyer on public.refunds (buyer_id);

alter table public.refunds enable row level security;
create policy refunds_admin_read on public.refunds for select to authenticated using (public.is_admin());
create policy refunds_buyer_read on public.refunds for select to authenticated using (buyer_id = auth.uid());
drop trigger if exists trg_refunds_updated on public.refunds;
create trigger trg_refunds_updated before update on public.refunds for each row execute function public.set_updated_at();

-- ---------- numbers the admin screen needs ----------
create or replace function public.admin_refund_context(p_return uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r public.return_requests; pk public.packages; pay public.payments; v_item numeric; v_live numeric; v_order numeric; v_cap numeric; v_max numeric;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  select * into r from public.return_requests where id = p_return;
  if not found then raise exception 'Return not found'; end if;
  select * into pk from public.packages where id = r.package_id;
  select * into pay from public.payments where order_id = pk.order_id and status = 'success' order by paid_at desc nulls last limit 1;
  select line_total into v_item from public.order_items where id = r.order_item_id;
  select coalesce(sum(amount), 0) into v_live from public.refunds where package_id = pk.id and status in ('processing','needs_attention','succeeded');
  select coalesce(sum(amount), 0) into v_order from public.refunds where order_id = pk.order_id and status in ('processing','needs_attention','succeeded');
  v_cap := coalesce(v_item, pk.subtotal + coalesce(pk.delivery_fee, 0));
  v_max := greatest(least(v_cap, pk.subtotal + coalesce(pk.delivery_fee, 0) - v_live, coalesce(pay.amount, 0) - v_order), 0);
  return jsonb_build_object(
    'paid', pay.amount, 'payment_reference', pay.reference, 'channel', pay.channel,
    'package_total', pk.subtotal + coalesce(pk.delivery_fee, 0), 'item_total', v_item, 'already_refunded', v_live,
    'max_refundable', v_max, 'suggested', least(coalesce(v_item, pk.subtotal), v_max),
    'shop_earnings', pk.shop_earnings, 'subtotal', pk.subtotal,
    'refunds', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'amount', f.amount, 'status', f.status, 'paystack_status', f.paystack_status, 'method', f.method,
        'cost_bearer', f.cost_bearer, 'failure_reason', f.failure_reason, 'expected_at', f.expected_at, 'created_at', f.created_at) order by f.created_at desc)
        from public.refunds f where f.return_id = p_return), '[]'::jsonb));
end $$;
revoke all on function public.admin_refund_context(uuid) from public, anon;
grant execute on function public.admin_refund_context(uuid) to authenticated;

-- ---------- start a refund (service role; called by the Edge Function, or by admin_record_manual_refund) ----------
create or replace function public._start_refund(p_return uuid, p_admin uuid, p_amount numeric, p_bearer text, p_note text, p_manual boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.return_requests; pk public.packages; pay public.payments; ctx jsonb; v_n int; v_id uuid := gen_random_uuid(); v_ref text;
begin
  if p_amount is null or p_amount <= 0 then return jsonb_build_object('ok', false, 'code', 'bad_amount'); end if;
  if p_bearer not in ('platform','seller') then return jsonb_build_object('ok', false, 'code', 'bad_bearer'); end if;
  select * into r from public.return_requests where id = p_return for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if r.status not in ('approved','item_returning','received','escalated') then return jsonb_build_object('ok', false, 'code', 'bad_status'); end if;
  if exists (select 1 from public.refunds where return_id = p_return and status in ('processing','needs_attention','succeeded')) then return jsonb_build_object('ok', false, 'code', 'already_refunded'); end if;
  select * into pk from public.packages where id = r.package_id;
  select * into pay from public.payments where order_id = pk.order_id and status = 'success' order by paid_at desc nulls last limit 1;
  if pay.id is null and not p_manual then return jsonb_build_object('ok', false, 'code', 'no_payment'); end if;

  -- same limits as the admin screen shows (computed as that admin, so reuse the arithmetic directly)
  declare v_item numeric; v_live numeric; v_order numeric; v_cap numeric; v_max numeric;
  begin
    select line_total into v_item from public.order_items where id = r.order_item_id;
    select coalesce(sum(amount), 0) into v_live  from public.refunds where package_id = pk.id and status in ('processing','needs_attention','succeeded');
    select coalesce(sum(amount), 0) into v_order from public.refunds where order_id = pk.order_id and status in ('processing','needs_attention','succeeded');
    v_cap := coalesce(v_item, pk.subtotal + coalesce(pk.delivery_fee, 0));
    v_max := least(v_cap, pk.subtotal + coalesce(pk.delivery_fee, 0) - v_live);
    if pay.id is not null then v_max := least(v_max, pay.amount - v_order); end if;
    if round(p_amount, 2) > round(v_max, 2) then return jsonb_build_object('ok', false, 'code', 'too_much', 'max', v_max); end if;
  end;

  select count(*) + 1 into v_n from public.refunds where return_id = p_return;
  v_ref := 'eb-rf-' || replace(v_id::text, '-', '') || '-' || v_n;                      -- 8-64 chars: letters, digits, hyphen
  insert into public.refunds (id, return_id, order_id, package_id, payment_id, buyer_id, amount, method, reference, cost_bearer, note, initiated_by)
  values (v_id, p_return, pk.order_id, pk.id, pay.id, r.buyer_id, round(p_amount, 2), case when p_manual then 'manual' else 'paystack' end, v_ref, p_bearer, left(nullif(trim(coalesce(p_note, '')), ''), 300), p_admin);
  update public.return_requests set refund_amount = round(p_amount, 2) where id = p_return;
  return jsonb_build_object('ok', true, 'refund_id', v_id, 'reference', v_ref, 'amount', round(p_amount, 2), 'transaction', pay.reference, 'buyer_id', r.buyer_id);
end $$;
revoke all on function public._start_refund(uuid, uuid, numeric, text, text, boolean) from public, anon, authenticated;
grant execute on function public._start_refund(uuid, uuid, numeric, text, text, boolean) to service_role;

-- ---------- record what Paystack said (idempotent) ----------
-- p_state: processing | needs_attention | succeeded | failed
create or replace function public._finish_refund(p_id uuid, p_state text, p_paystack_status text, p_paystack_id text, p_reason text, p_expected timestamptz) returns boolean
language plpgsql security definer set search_path = public as $$
declare f public.refunds; pk public.packages; v_goods numeric;
begin
  select * into f from public.refunds where id = p_id for update;
  if not found then return false; end if;
  if f.status = 'succeeded' then return false; end if;                                      -- nothing can undo a finished refund
  if p_state not in ('processing','needs_attention','succeeded','failed') then return false; end if;
  update public.refunds set status = p_state, paystack_status = coalesce(p_paystack_status, paystack_status), paystack_refund_id = coalesce(p_paystack_id, paystack_refund_id),
         failure_reason = case when p_state = 'failed' then left(coalesce(p_reason, 'Paystack could not complete the refund.'), 300) else null end,
         expected_at = coalesce(p_expected, expected_at) where id = p_id returning * into f;
  if p_state = 'succeeded' then
    update public.return_requests set status = 'refunded', refund_amount = f.amount where id = f.return_id and status <> 'refunded';   -- the customer is notified by the return trigger
    if f.cost_bearer = 'seller' then
      select * into pk from public.packages where id = f.package_id;
      v_goods := least(f.amount, pk.subtotal);
      insert into public.ledger_entries (shop_id, package_id, entry_type, amount, status, note)
      values (pk.shop_id, pk.id, 'refund_deduction', -round(v_goods * case when pk.subtotal > 0 then pk.shop_earnings / pk.subtotal else 0 end, 2), 'available',
              'Refund to customer for ' || coalesce(pk.order_number, left(pk.id::text, 8)));
    end if;
  end if;
  return true;
end $$;
revoke all on function public._finish_refund(uuid, text, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public._finish_refund(uuid, text, text, text, text, timestamptz) to service_role;

-- ---------- fallbacks for the admin screen ----------
-- The money was refunded from the Paystack dashboard (or Paystack did not answer clearly and the admin checked): record it.
create or replace function public.admin_record_manual_refund(p_return uuid, p_amount numeric, p_bearer text, p_note text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s jsonb;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  s := public._start_refund(p_return, auth.uid(), p_amount, p_bearer, coalesce(nullif(trim(p_note), ''), 'Refunded outside the app'), true);
  if (s->>'ok')::boolean then perform public._finish_refund((s->>'refund_id')::uuid, 'succeeded', null, null, null, null); end if;
  return s;
end $$;
revoke all on function public.admin_record_manual_refund(uuid, numeric, text, text) from public, anon;
grant execute on function public.admin_record_manual_refund(uuid, numeric, text, text) to authenticated;

-- A refund sent through Paystack that is stuck (no answer / needs attention) was checked in the dashboard: settle it by hand.
create or replace function public.admin_settle_refund(p_refund uuid, p_ok boolean, p_note text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return public._finish_refund(p_refund, case when p_ok then 'succeeded' else 'failed' end, null, null,
                               coalesce(nullif(trim(p_note), ''), 'Marked as not refunded by an admin'), null);
end $$;
revoke all on function public.admin_settle_refund(uuid, boolean, text) from public, anon;
grant execute on function public.admin_settle_refund(uuid, boolean, text) to authenticated;

-- A refunded return can only be set by the refund flow, never by hand through the plain status field.
create or replace function public.guard_return_refunded() returns trigger language plpgsql set search_path = public as $$
begin
  if new.status = 'refunded' and old.status <> 'refunded' and auth.uid() is not null
     and not exists (select 1 from public.refunds where return_id = new.id and status = 'succeeded') then
    raise exception 'A return becomes "refunded" only when its refund has been sent. Use "Refund customer".';
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_return_refunded on public.return_requests;
create trigger trg_guard_return_refunded before update of status on public.return_requests for each row execute function public.guard_return_refunded();
