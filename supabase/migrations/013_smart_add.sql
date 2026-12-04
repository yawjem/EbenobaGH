-- Smart Add: sellers photograph a product and an AI drafts the listing. Run after 012.
-- Every attempt is recorded, so you can see what it costs and cap it. The two limits below can be changed
-- in the admin dashboard under Settings.
insert into public.platform_settings (key, value, description) values
  ('smart_add_monthly_free', '20', 'Smart Add uses each shop gets per month (successful ones)'),
  ('smart_add_daily_cap',    '30', 'Hard daily limit of Smart Add attempts per shop (protects you from runaway AI cost)')
on conflict (key) do nothing;

create table if not exists public.smart_add_usage (
  id bigserial primary key,
  shop_id uuid not null references public.shops(id) on delete cascade,
  user_id uuid,
  model text,
  status text not null check (status in ('ok', 'failed', 'empty')),
  input_tokens int,
  output_tokens int,
  created_at timestamptz not null default now()
);
create index if not exists smart_add_usage_shop_time on public.smart_add_usage (shop_id, created_at desc);
alter table public.smart_add_usage enable row level security;
create policy smart_add_usage_read on public.smart_add_usage for select
  using (public.is_admin() or exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));
-- written only by the Edge Function (service role), never by the app

-- Counts for one shop: successful uses this month, and all attempts today. Used by the Edge Function.
create or replace function public.smart_add_counts(p_shop uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'month', count(*) filter (where status = 'ok' and created_at >= date_trunc('month', now())),
    'day',   count(*) filter (where created_at >= date_trunc('day', now())))
  from public.smart_add_usage
  where shop_id = p_shop and created_at >= date_trunc('month', now()) - interval '1 day';
$$;
revoke all on function public.smart_add_counts(uuid) from public, anon, authenticated;
grant execute on function public.smart_add_counts(uuid) to service_role;

-- What the app shows: "12 of 20 free Smart Adds used this month".
create or replace function public.my_smart_add_quota() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'used',  coalesce((select count(*) from public.smart_add_usage u join public.shops s on s.id = u.shop_id
                       where s.owner_id = auth.uid() and u.status = 'ok' and u.created_at >= date_trunc('month', now())), 0),
    'limit', coalesce(public.setting_num('smart_add_monthly_free'), 20)::int);
$$;
revoke all on function public.my_smart_add_quota() from public, anon;
grant execute on function public.my_smart_add_quota() to authenticated;
