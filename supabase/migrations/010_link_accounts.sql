-- Account linking. Run after 009.
-- When someone adds an email or a phone number to their account (from Account > Ways to sign in), Supabase
-- changes it on auth.users once the code is confirmed. This copies the new value onto the profile, so the app,
-- the admin dashboard (rider and seller lookups by email) and the notification sender all see the same contact.
-- A number or email that already belongs to another profile is skipped instead of failing the confirmation.
create or replace function public.sync_profile_contact() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_phone text;
begin
  if nullif(new.email, '') is not null and new.email is distinct from old.email then
    update public.profiles set email = new.email where id = new.id;
  end if;
  if nullif(new.phone, '') is not null and new.phone is distinct from old.phone then
    v_phone := '+' || regexp_replace(new.phone, '[^0-9]', '', 'g');
    begin
      update public.profiles set phone = v_phone where id = new.id;
    exception when unique_violation then null;
    end;
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_contact_changed on auth.users;
create trigger on_auth_user_contact_changed
  after update of email, phone on auth.users
  for each row execute function public.sync_profile_contact();
