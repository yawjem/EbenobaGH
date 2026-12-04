-- The official Ebenoba store: no Smart Add limits, no commission. Run after 013.
alter table public.shops add column if not exists is_official boolean not null default false;

-- Only an admin (or this SQL editor) can change it, like status and commission.
create or replace function public.guard_shop_update() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.status is distinct from old.status
       or new.commission_pct is distinct from old.commission_pct
       or new.is_official is distinct from old.is_official
       or new.owner_id is distinct from old.owner_id then
      raise exception 'Only an admin can change shop status, commission or owner';
    end if;
  end if;
  return new;
end $$;

-- The app shows no "free uses left" line for an official shop (limit = null).
create or replace function public.my_smart_add_quota() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when exists (select 1 from public.shops s where s.owner_id = auth.uid() and s.is_official)
    then jsonb_build_object('used', 0, 'limit', null)
    else jsonb_build_object(
      'used',  coalesce((select count(*) from public.shops s join public.smart_add_usage u on u.shop_id = s.id
                         where s.owner_id = auth.uid() and u.status = 'ok' and u.created_at >= date_trunc('month', now())), 0),
      'limit', coalesce(public.setting_num('smart_add_monthly_free'), 20)::int) end;
$$;

-- Make the official account's shop official, with 0% commission.
update public.shops
   set is_official = true, commission_pct = 0
 where owner_id = (select id from auth.users where lower(email) = 'ebenoba.official@gmail.com');
