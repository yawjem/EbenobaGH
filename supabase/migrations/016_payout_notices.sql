-- Payout notices to the seller (push + email + SMS once SMS is live), and undoing a payout Paystack reverses. Run after 015.
alter table public.ledger_entries add column if not exists payout_id uuid references public.payouts(id);

create or replace function public._payout_notice(p public.payouts, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
declare v_owner uuid; d json := p.destination; v_where text;
begin
  select owner_id into v_owner from public.shops where id = p.shop_id;
  if v_owner is null then return; end if;
  v_where := case when d->>'method' = 'bank'
                  then coalesce(d->>'bank', 'your bank') || ' account ending ' || right(coalesce(d->>'number', ''), 4)
                  else coalesce(d->>'network', 'mobile money') || ' mobile money ending ' || right(coalesce(d->>'number', ''), 4) end;
  insert into public.notification_outbox (user_id, kind, payload)
  values (v_owner, p_kind, jsonb_build_object('amount_text', 'GH₵' || to_char(p.amount, 'FM999,999,990.00'), 'where_text', v_where, 'payout_id', p.id));
end $$;
revoke all on function public._payout_notice(public.payouts, text) from public, anon, authenticated;

create or replace function public._finish_payout(p_id uuid, p_ok boolean, p_reason text, p_reference text) returns boolean
language plpgsql security definer set search_path = public as $$
declare p public.payouts;
begin
  select * into p from public.payouts where id = p_id for update;
  if not found then return false; end if;
  if p_ok then
    if p.status in ('paid', 'cancelled') then return false; end if;
    update public.payouts set status = 'paid', paid_at = now(), failure_reason = null, reference = coalesce(p_reference, reference) where id = p_id returning * into p;
    insert into public.ledger_entries (shop_id, entry_type, amount, status, note, payout_id)
    values (p.shop_id, 'payout', -p.amount, 'paid_out', 'Payout ' || coalesce(p_reference, p.reference, left(p.id::text, 8)), p.id);
    perform public._payout_notice(p, 'payout_sent');
    return true;
  elsif p.status = 'processing' then
    update public.payouts set status = 'failed', failure_reason = left(coalesce(p_reason, 'The transfer failed'), 300) where id = p_id;
    return true;
  elsif p.status = 'paid' and p.transfer_ref is not null then
    -- Paystack sent it, then the money bounced back (wrong account, full or inactive wallet...).
    -- Take the payout out of "paid": the ledger entry is voided, so the money is the shop's again, and the payout waits for you to retry or cancel.
    update public.ledger_entries set status = 'void' where payout_id = p_id and entry_type = 'payout';
    update public.payouts set status = 'failed', paid_at = null,
           failure_reason = left(coalesce(p_reason, 'The money came back from the seller''s account.'), 300) where id = p_id returning * into p;
    perform public._payout_notice(p, 'payout_reversed');
    return true;
  end if;
  return false;
end $$;
revoke all on function public._finish_payout(uuid, boolean, text, text) from public, anon, authenticated;
grant execute on function public._finish_payout(uuid, boolean, text, text) to service_role;
