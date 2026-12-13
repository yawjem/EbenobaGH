-- Shopping assistant (chat with a professional sales person) + optional conversation starters.
-- Messages are written only by the `assistant` / `assistant-nudges` Edge Functions; shoppers can read and clear their own chat.

alter table public.profiles
  add column if not exists assistant_mode text not null default 'on' check (assistant_mode in ('on','off')),
  add column if not exists assistant_snooze_until timestamptz;

create table if not exists public.assistant_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null check (char_length(content) <= 4000),
  cards jsonb,                                   -- product cards shown with an assistant reply
  kind text,                                     -- null for normal chat; 'deal' / 'question' for conversation starters
  created_at timestamptz not null default now()
);
create index if not exists assistant_messages_user_time on public.assistant_messages (user_id, created_at desc);

create table if not exists public.assistant_usage (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null default ((now() at time zone 'Africa/Accra')::date),
  messages int not null default 0,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  primary key (user_id, day)
);

create table if not exists public.assistant_nudges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('deal','question')),
  product_id uuid references public.products(id) on delete set null,
  category_id uuid references public.categories(id) on delete set null,
  sent_at timestamptz not null default now()
);
create index if not exists assistant_nudges_user on public.assistant_nudges (user_id, sent_at desc);

alter table public.assistant_messages enable row level security;
alter table public.assistant_usage    enable row level security;
alter table public.assistant_nudges   enable row level security;
create policy assistant_messages_read   on public.assistant_messages for select to authenticated using (user_id = auth.uid());
create policy assistant_messages_clear  on public.assistant_messages for delete to authenticated using (user_id = auth.uid());
create policy assistant_usage_admin     on public.assistant_usage    for select to authenticated using (public.is_admin());

-- Switch conversation starters on/off, or pause them ("snooze") for a number of hours.
create or replace function public.assistant_set_prefs(p_mode text, p_snooze_hours int default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if p_mode not in ('on','off') then raise exception 'bad_mode'; end if;
  update public.profiles
     set assistant_mode = p_mode,
         assistant_snooze_until = case when p_mode = 'on' and p_snooze_hours is not null and p_snooze_hours > 0
                                       then now() + make_interval(hours => least(p_snooze_hours, 24*90)) else null end
   where id = auth.uid();
end $$;
revoke execute on function public.assistant_set_prefs(text, int) from public, anon;
grant  execute on function public.assistant_set_prefs(text, int) to authenticated;

-- Who may receive a conversation starter right now, and about what? Used by the assistant-nudges cron function.
-- Rules: assistant on and not snoozed, offer notifications on, push token present, outside quiet hours,
-- no starter within the gap (3 days by default), no offer push in the last day, same product/category not repeated within 14 days.
create or replace function public.assistant_nudge_targets()
returns table (user_id uuid, kind text, product_id uuid, category_id uuid, category_name text, title text,
               price numeric, was_price numeric, discount_pct numeric, first_name text)
language sql stable security definer set search_path = public as $$
  with eligible as (
    select p.id, nullif(split_part(coalesce(p.full_name, ''), ' ', 1), '') as first_name
      from public.profiles p
     where p.role = 'buyer' and p.push_token is not null and p.promo_push_enabled and p.assistant_mode = 'on'
       and (p.assistant_snooze_until is null or p.assistant_snooze_until < now())
       and not (case when p.quiet_hours_start > p.quiet_hours_end
                     then ((now() at time zone 'Africa/Accra')::time >= p.quiet_hours_start or (now() at time zone 'Africa/Accra')::time < p.quiet_hours_end)
                     else ((now() at time zone 'Africa/Accra')::time >= p.quiet_hours_start and (now() at time zone 'Africa/Accra')::time < p.quiet_hours_end) end)
       and not exists (select 1 from public.assistant_nudges n where n.user_id = p.id
                        and n.sent_at > now() - make_interval(days => coalesce(public.setting_num('assistant_nudge_gap_days'), 3)::int))
       and not exists (select 1 from public.promo_notification_log l where l.user_id = p.id and l.sent_at > now() - interval '1 day')
  ), deals as (
    select distinct on (e.id) e.id as uid, f.id as pid, f.category_id as cid, f.title, f.display_price, f.price,
           round((1 - f.display_price / f.price) * 100, 0) as pct, e.first_name
      from eligible e
      join public.user_product_interest i on i.user_id = e.id
      join public.product_feed f on f.id = i.product_id
     where f.price > 0 and f.in_stock and i.score >= 2
       and (1 - f.display_price / f.price) * 100 >= coalesce(public.setting_num('min_discount_pct_for_push'), 10)
       and not exists (select 1 from public.assistant_nudges n where n.user_id = e.id and n.product_id = f.id and n.sent_at > now() - interval '14 days')
     order by e.id, i.score desc
  ), cats as (
    select distinct on (e.id) e.id as uid, i.category_id as cid, c.name, e.first_name
      from eligible e
      join (select user_id, category_id, sum(score) as s from public.user_product_interest where category_id is not null group by 1, 2) i on i.user_id = e.id
      join public.categories c on c.id = i.category_id
     where not exists (select 1 from public.assistant_nudges n where n.user_id = e.id and n.category_id = i.category_id and n.sent_at > now() - interval '14 days')
     order by e.id, i.s desc
  )
  select d.uid, 'deal', d.pid, d.cid, null::text, d.title, d.display_price, d.price, d.pct, d.first_name from deals d
  union all
  select c.uid, 'question', null::uuid, c.cid, c.name, null::text, null::numeric, null::numeric, null::numeric, c.first_name
    from cats c where not exists (select 1 from deals d where d.uid = c.uid)
  limit 200
$$;
revoke execute on function public.assistant_nudge_targets() from public, anon, authenticated;
grant  execute on function public.assistant_nudge_targets() to service_role;

insert into public.platform_settings (key, value, description) values
  ('assistant_daily_limit',    '30', 'Shopping assistant: messages one shopper can send per day (Ebenoba pays for each)'),
  ('assistant_nudge_gap_days', '3',  'Shopping assistant: minimum days between conversation starters sent to one shopper')
on conflict (key) do nothing;

-- Counts one assistant message (and its AI token use) against today's allowance. Called only by the assistant Edge Function.
create or replace function public.assistant_count(p_user uuid, p_in bigint default 0, p_out bigint default 0, p_msg int default 1)
returns void language sql security definer set search_path = public as $$
  insert into public.assistant_usage (user_id, day, messages, input_tokens, output_tokens)
  values (p_user, (now() at time zone 'Africa/Accra')::date, p_msg, p_in, p_out)
  on conflict (user_id, day) do update
    set messages = assistant_usage.messages + excluded.messages,
        input_tokens = assistant_usage.input_tokens + excluded.input_tokens,
        output_tokens = assistant_usage.output_tokens + excluded.output_tokens
$$;
revoke execute on function public.assistant_count(uuid, bigint, bigint, int) from public, anon, authenticated;
grant  execute on function public.assistant_count(uuid, bigint, bigint, int) to service_role;
