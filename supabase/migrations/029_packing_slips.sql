-- Packing slips. Run after 028.
-- The slip is generated from the order itself, read-only: sellers can view/print it but cannot change it.
-- If something on it is wrong, the seller flags it to the admin (packing_slip_flags).

create table if not exists public.packing_slip_flags (
  id uuid primary key default gen_random_uuid(),
  package_id uuid not null references public.packages(id) on delete cascade,
  shop_id uuid not null references public.shops(id),
  flagged_by uuid not null references public.profiles(id),
  reason text not null check (length(btrim(reason)) between 3 and 1000),
  status text not null default 'open' check (status in ('open', 'resolved')),
  admin_note text,
  resolved_by uuid references public.profiles(id),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists packing_slip_flags_status on public.packing_slip_flags (status, created_at desc);
create index if not exists packing_slip_flags_package on public.packing_slip_flags (package_id);

alter table public.packing_slip_flags enable row level security;
drop policy if exists slip_flags_admin_read on public.packing_slip_flags;
create policy slip_flags_admin_read on public.packing_slip_flags for select to authenticated using (public.is_admin());
drop policy if exists slip_flags_seller_read on public.packing_slip_flags;
create policy slip_flags_seller_read on public.packing_slip_flags for select to authenticated using (public.owns_shop(shop_id));
-- no insert/update/delete policies: everything goes through the functions below

-- The slip. Returns only what belongs on a label: no prices, no delivery code.
create or replace function public.packing_slip(p_package uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  pk public.packages;
  v_shop public.shops;
  v_total int;
  v_method text; v_speed text;
  s jsonb;
begin
  select * into pk from public.packages where id = p_package;
  if not found then raise exception 'Package not found'; end if;
  if not (public.owns_shop(pk.shop_id) or public.is_admin()) then raise exception 'Not allowed'; end if;
  if pk.status in ('new', 'cancelled') then raise exception 'No packing slip for a package in this status'; end if;

  select * into v_shop from public.shops where id = pk.shop_id;
  select count(*) into v_total from public.packages where order_id = pk.order_id and status <> 'cancelled';
  select label into v_method from public.delivery_methods where code = pk.delivery_method_code;
  select label into v_speed from public.delivery_speeds where code = pk.delivery_speed_code;
  s := coalesce(pk.ship_to, '{}'::jsonb);

  return jsonb_build_object(
    'package_id', pk.id,
    'order_number', pk.order_number,
    'package_index', pk.package_index,
    'package_count', greatest(v_total, 1),
    'placed_at', pk.created_at,
    'status', pk.status,
    'fulfilled_by', v_shop.name,
    'shop_phone', v_shop.phone,
    'shop_city', v_shop.city,
    'deliver_to', jsonb_build_object(
      'recipient_name', s ->> 'recipient_name', 'phone', s ->> 'phone',
      'region', s ->> 'region', 'city', s ->> 'city', 'town', s ->> 'town', 'street', s ->> 'street',
      'address_line1', s ->> 'address_line1', 'address_line2', s ->> 'address_line2', 'landmark', s ->> 'landmark',
      'digital_address', s ->> 'digital_address', 'country_code', s ->> 'country_code',
      'has_pin', (s ? 'lat' and s ? 'lng')),
    'delivery', jsonb_build_object(
      'method', coalesce(v_method, initcap(pk.delivery_method::text)), 'speed', v_speed,
      'courier_name', pk.courier_name, 'eta_from', pk.eta_from, 'eta_to', pk.eta_to),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('title', oi.title, 'variant', nullif(oi.variant_label, 'Default'), 'sku', pv.sku, 'qty', oi.quantity)
                       order by oi.title)
        from public.order_items oi left join public.product_variants pv on pv.id = oi.variant_id
       where oi.package_id = pk.id), '[]'::jsonb),
    'item_count', coalesce((select sum(quantity) from public.order_items where package_id = pk.id), 0),
    'open_flag', exists (select 1 from public.packing_slip_flags f where f.package_id = pk.id and f.status = 'open')
  );
end $$;
grant execute on function public.packing_slip(uuid) to authenticated;

-- Seller reports an inaccurate slip
create or replace function public.flag_packing_slip(p_package uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare pk public.packages; v_id uuid;
begin
  select * into pk from public.packages where id = p_package;
  if not found or not public.owns_shop(pk.shop_id) then raise exception 'Not allowed'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Please say what is wrong on the slip'; end if;
  if exists (select 1 from public.packing_slip_flags where package_id = p_package and status = 'open') then
    raise exception 'This slip is already flagged. Ebenoba GH will review it.';
  end if;
  insert into public.packing_slip_flags (package_id, shop_id, flagged_by, reason)
  values (p_package, pk.shop_id, auth.uid(), btrim(p_reason)) returning id into v_id;
  return v_id;
end $$;
grant execute on function public.flag_packing_slip(uuid, text) to authenticated;

-- Admin closes a flag after checking / correcting the order
create or replace function public.resolve_slip_flag(p_flag uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Not allowed'; end if;
  update public.packing_slip_flags
     set status = 'resolved', admin_note = nullif(btrim(coalesce(p_note, '')), ''), resolved_by = auth.uid(), resolved_at = now()
   where id = p_flag and status = 'open';
end $$;
grant execute on function public.resolve_slip_flag(uuid, text) to authenticated;
