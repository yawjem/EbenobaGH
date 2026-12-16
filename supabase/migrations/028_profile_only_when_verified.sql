-- Fix: asking for an SMS/email code must NOT create a registered user.
-- Supabase Auth makes a placeholder row in auth.users the moment a code is requested (phone_confirmed_at / email_confirmed_at
-- are empty until the code is typed). Until now that row immediately got a profile, so the person looked registered.
-- Now a profile is created only when the contact is confirmed (or for sign-ins that arrive already confirmed, e.g. Google).

create or replace function public.make_profile_for(u auth.users) returns void
language plpgsql security definer set search_path = public as $$
declare v_phone text := null;
begin
  if nullif(u.phone, '') is not null then
    v_phone := '+' || regexp_replace(u.phone, '[^0-9]', '', 'g');
    if exists (select 1 from public.profiles where phone = v_phone and id <> u.id) then v_phone := null; end if;
  end if;
  insert into public.profiles (id, email, phone, full_name)
  values (u.id, u.email, v_phone, u.raw_user_meta_data ->> 'full_name')
  on conflict (id) do nothing;
end $$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.email_confirmed_at is not null or new.phone_confirmed_at is not null then
    perform public.make_profile_for(new);
  end if;
  return new;
end $$;

create or replace function public.handle_user_confirmed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.email_confirmed_at is not null or new.phone_confirmed_at is not null)
     and not exists (select 1 from public.profiles where id = new.id) then
    perform public.make_profile_for(new);
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_confirmed on auth.users;
create trigger on_auth_user_confirmed
  after update of email_confirmed_at, phone_confirmed_at on auth.users
  for each row execute function public.handle_user_confirmed();

-- Clean up people who only requested a code and never confirmed it.
delete from public.profiles p
 using auth.users u
 where u.id = p.id
   and u.email_confirmed_at is null and u.phone_confirmed_at is null
   and u.last_sign_in_at is null
   and p.role = 'buyer'
   and not exists (select 1 from public.orders o where o.buyer_id = p.id);

delete from auth.users u
 where u.email_confirmed_at is null and u.phone_confirmed_at is null
   and u.last_sign_in_at is null
   and not exists (select 1 from public.profiles p where p.id = u.id);
