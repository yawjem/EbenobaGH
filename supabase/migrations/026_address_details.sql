-- 026: precise delivery addresses. Region, city, town, street name, address line 1, optional address line 2 (landmarks) and a map pin.
-- Everything is copied into each order's ship_to, so the rider assigned to the package sees all of it.
alter table public.addresses add column if not exists town text;
alter table public.addresses add column if not exists address_line1 text;
alter table public.addresses add column if not exists address_line2 text;
alter table public.addresses add column if not exists pin_accuracy_m numeric;      -- GPS accuracy when the pin came from the phone's location

alter table public.addresses drop constraint if exists addresses_pin_range;
alter table public.addresses add constraint addresses_pin_range check ((lat is null and lng is null) or (lat between -90 and 90 and lng between -180 and 180));
alter table public.addresses drop constraint if exists addresses_pin_pair;
alter table public.addresses add constraint addresses_pin_pair check ((lat is null) = (lng is null));

-- The order's address snapshot now carries the new fields. The existing create_order function is rewritten in place
-- (so whichever version is installed keeps all its other behaviour).
do $$
declare f record; def text; newdef text; n int := 0;
begin
  for f in select p.oid from pg_proc p join pg_namespace s on s.oid = p.pronamespace
            where s.nspname = 'public' and p.proname = 'create_order' loop
    def := pg_get_functiondef(f.oid);
    if position('''address_line1''' in def) > 0 then continue; end if;
    newdef := replace(def, '''country_code'', v_addr.country_code)',
      '''country_code'', v_addr.country_code, ''town'', v_addr.town, ''address_line1'', v_addr.address_line1, ''address_line2'', v_addr.address_line2, ''pin_accuracy_m'', v_addr.pin_accuracy_m)');
    if newdef = def then raise exception 'create_order: snapshot line not found, nothing changed'; end if;
    execute newdef; n := n + 1;
  end loop;
  if n = 0 and not exists (select 1 from pg_proc where proname = 'create_order' and prosrc like '%address_line1%') then
    raise exception 'create_order not found';
  end if;
end $$;
