-- 025: the shopping assistant remembers a few lasting facts about each shopper (budget, brands, sizes, who a gift is for).
-- Notes are short, written by the assistant when the shopper states a preference, and used in later chats.
create table if not exists public.assistant_memory (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  notes text not null default '' check (char_length(notes) <= 1500),
  updated_at timestamptz not null default now()
);
alter table public.assistant_memory enable row level security;
drop policy if exists assistant_memory_read on public.assistant_memory;
drop policy if exists assistant_memory_clear on public.assistant_memory;
create policy assistant_memory_read  on public.assistant_memory for select to authenticated using (user_id = auth.uid());
create policy assistant_memory_clear on public.assistant_memory for delete to authenticated using (user_id = auth.uid());
-- Writes are made only by the assistant function (service role).
