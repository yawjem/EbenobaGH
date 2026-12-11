-- Delivery time from the route, run after 018.
-- Parcels travel  shop -> Ebenoba hub (Kumasi) -> customer.  Delivery time = days from the shop to the hub
--                                                          + handling at the hub
--                                                          + days from the hub to the customer.
-- The days between a region and the hub are in hub_legs (editable in Admin > Delivery). Anything in Kumasi is 0 days from the hub.
-- A delivery speed is only offered when the route can meet it, so "48 hours" is offered when the shop and the customer are
-- both in or very near Kumasi, and is not offered for Accra to Kumasi or Kumasi to Tamale. Slower speeds stay cheaper.
-- Dates skip Sundays and the days in delivery_holidays, and an order placed after the cut-off hour starts the next working day.

create table public.hub_legs (
  region text primary key,
  min_days int not null check (min_days >= 0),
  max_days int not null check (max_days >= min_days)
);
alter table public.hub_legs enable row level security;
create policy hub_legs_read  on public.hub_legs for select to anon, authenticated using (true);
create policy hub_legs_admin on public.hub_legs for all to authenticated using (public.is_admin()) with check (public.is_admin());
-- PLACEHOLDER days between each region (outside Kumasi itself) and the Kumasi hub. Check them against the real courier times.
insert into public.hub_legs (region, min_days, max_days) values
  ('Ashanti', 1, 1), ('Bono', 1, 2), ('Bono East', 1, 2), ('Ahafo', 1, 2), ('Eastern', 1, 2), ('Central', 1, 2), ('Greater Accra', 1, 2),
  ('Western', 2, 3), ('Western North', 2, 3), ('Volta', 2, 3), ('Oti', 2, 3), ('Northern', 2, 3), ('Savannah', 2, 3),
  ('North East', 3, 4), ('Upper East', 3, 4), ('Upper West', 3, 4);

create table public.delivery_holidays (day date primary key, name text not null);
alter table public.delivery_holidays enable row level security;
create policy delivery_holidays_read  on public.delivery_holidays for select to anon, authenticated using (true);
create policy delivery_holidays_admin on public.delivery_holidays for all to authenticated using (public.is_admin()) with check (public.is_admin());
insert into public.delivery_holidays (day, name) values ('2026-12-25', 'Christmas Day'), ('2026-12-26', 'Boxing Day'), ('2027-01-01', 'New Year''s Day');

insert into public.platform_settings (key, value, description) values
  ('hub_handling_min_days', '0', 'Days a parcel spends at the Kumasi hub: shortest'),
  ('hub_handling_max_days', '1', 'Days a parcel spends at the Kumasi hub: longest'),
  ('order_cutoff_hour',     '14', 'Orders paid after this hour (0-23, Accra time) start the next working day')
on conflict (key) do nothing;

create or replace function public._is_workday(p_day date) returns boolean language sql stable as $$
  select extract(dow from p_day) <> 0 and not exists (select 1 from public.delivery_holidays where day = p_day)
$$;
-- The date that is p_n working days after p_from (p_from itself moves to the next working day first).
create or replace function public._add_workdays(p_from date, p_n int) returns date language plpgsql stable as $$
declare d date := p_from; i int := 0;
begin
  while not public._is_workday(d) loop d := d + 1; end loop;
  while i < p_n loop d := d + 1; if public._is_workday(d) then i := i + 1; end if; end loop;
  return d;
end $$;
-- Days between a place and the hub.
create or replace function public._hub_leg(p_city text, p_region text) returns table (min_days int, max_days int)
language sql stable as $$
  select 0, 0 where lower(coalesce(p_city, '')) like '%kumasi%'
  union all
  select h.min_days, h.max_days from public.hub_legs h where h.region = p_region and lower(coalesce(p_city, '')) not like '%kumasi%'
  union all
  select 3, 4 where lower(coalesce(p_city, '')) not like '%kumasi%' and not exists (select 1 from public.hub_legs h where h.region = p_region)
  limit 1
$$;

drop function public._package_fee(text, text, text, text, public.addresses, numeric);
create function public._package_fee(p_method text, p_speed text, p_shop_region text, p_shop_city text,
                                    p_addr public.addresses, p_weight numeric)
returns table (fee numeric, min_days int, max_days int, eta_from date, eta_to date)
language plpgsql stable security definer set search_path = public as $$
declare m public.delivery_methods; s public.delivery_speeds; r record; z public.delivery_zones; v numeric;
        a record; b record; rmin int; rmax int; dmin int; dmax int; start date;
begin
  select * into m from public.delivery_methods where code = p_method and is_active;
  select * into s from public.delivery_speeds  where code = p_speed  and is_active;
  if m.code is null or s.code is null then return; end if;
  if not exists (select 1 from public.delivery_method_speeds where method_code = p_method and speed_code = p_speed) then return; end if;

  if m.kind = 'local' then
    if p_addr.country_code <> 'GH' then return; end if;
    select * into a from public._hub_leg(p_shop_city, p_shop_region);
    select * into b from public._hub_leg(p_addr.city, p_addr.region);
    rmin := a.min_days + b.min_days + coalesce(public.setting_num('hub_handling_min_days'), 0)::int;
    rmax := a.max_days + b.max_days + coalesce(public.setting_num('hub_handling_max_days'), 1)::int;
    if rmax > s.max_days then return; end if;                 -- the route cannot meet this speed
    dmin := greatest(s.min_days, rmin); dmax := s.max_days;
    select dr.fee as f into r from public.delivery_rates dr
     where dr.from_region in (coalesce(p_shop_region, 'ANY'), 'ANY') and dr.to_region in (p_addr.region, 'ANY')
     order by (dr.from_region = 'ANY')::int + (dr.to_region = 'ANY')::int limit 1;
    if not found then return; end if;
    v := r.f;
  else
    if p_addr.country_code = 'GH' then return; end if;
    select * into z from public.delivery_zones where is_active and p_addr.country_code = any (country_codes) limit 1;
    if z.id is null then return; end if;
    v := z.base_fee + z.per_kg_fee * ceil(greatest(coalesce(p_weight, 0), 0.5));
    dmin := s.min_days; dmax := s.max_days;
  end if;
  start := current_date + case when extract(hour from (now() at time zone 'UTC')) >= coalesce(public.setting_num('order_cutoff_hour'), 14) then 1 else 0 end;
  return query select round(v * m.factor * s.multiplier, 2), dmin, dmax, public._add_workdays(start, dmin), public._add_workdays(start, dmax);
end $$;
revoke execute on function public._package_fee(text,text,text,text,public.addresses,numeric) from public, anon, authenticated;

create or replace function public.delivery_quote(p_address uuid, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a public.addresses; out jsonb := '[]'; m record; s record; l record; f record;
        total numeric; dmin int; dmax int; efrom date; eto date; ok boolean; v_block text;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into a from public.addresses where id = p_address and user_id = auth.uid();
  if not found then raise exception 'address_not_found'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'empty_cart'; end if;
  v_block := public._rider_block(p_items);

  for m in select * from public.delivery_methods where is_active order by sort loop
    for s in select ds.* from public.delivery_speeds ds join public.delivery_method_speeds ms on ms.speed_code = ds.code
              where ms.method_code = m.code and ds.is_active order by ds.sort loop
      total := 0; dmin := 0; dmax := 0; efrom := null; eto := null; ok := true;
      for l in select * from public._cart_shop_lines(p_items) loop
        select * into f from public._package_fee(m.code, s.code, l.region, l.city, a, l.weight_kg);
        if not found then ok := false; exit; end if;
        total := total + f.fee; dmin := greatest(dmin, f.min_days); dmax := greatest(dmax, f.max_days);
        efrom := greatest(coalesce(efrom, f.eta_from), f.eta_from); eto := greatest(coalesce(eto, f.eta_to), f.eta_to);
      end loop;
      if ok then
        out := out || jsonb_build_object('method', m.code, 'method_label', m.label, 'kind', m.kind,
          'speed', s.code, 'speed_label', s.label, 'fee', total, 'min_days', dmin, 'max_days', dmax,
          'eta_from', efrom, 'eta_to', eto,
          'available', not (m.carrier = 'rider' and v_block is not null),
          'reason', case when m.carrier = 'rider' then v_block end);
      end if;
    end loop;
  end loop;
  return out;
end $$;

create or replace function public.create_order(p_buyer uuid, p_address uuid, p_items jsonb,
                                    p_method text default null, p_speed text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_addr   public.addresses%rowtype;
  v_ship   jsonb;
  v_order  uuid;
  v_number text;
  v_ref    text;
  v_chk    record;
  v_shop   record;
  v_fee    record;
  v_meth   public.delivery_methods;
  v_pkg    uuid;
  v_idx    smallint := 0;
  v_sd     numeric(12,2);
  v_pd     numeric(12,2);
  v_total  numeric(12,2);
begin
  if p_buyer is null then raise exception 'not_authenticated'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'empty_cart';
  end if;
  if jsonb_array_length(p_items) > 50 then raise exception 'cart_too_large'; end if;
  if coalesce(p_method, '') = '' or coalesce(p_speed, '') = '' then raise exception 'delivery_required'; end if;

  select * into v_addr from public.addresses where id = p_address and user_id = p_buyer;
  if not found then raise exception 'address_not_found'; end if;
  select * into v_meth from public.delivery_methods where code = p_method;
  if v_meth.carrier = 'rider' and public._rider_block(p_items) is not null then raise exception 'rider_unavailable'; end if;

  v_ship := jsonb_build_object(
    'recipient_name', v_addr.recipient_name, 'phone', v_addr.phone, 'region', v_addr.region,
    'city', v_addr.city, 'street', v_addr.street, 'landmark', v_addr.landmark,
    'digital_address', v_addr.digital_address, 'lat', v_addr.lat, 'lng', v_addr.lng,
    'country_code', v_addr.country_code);

  for v_chk in
    select i.variant_id, i.qty, v.id as vid, v.is_active, v.stock_qty, p.title, f.id as fid
      from (select (x ->> 'variant_id')::uuid as variant_id, sum((x ->> 'qty')::int) as qty
              from jsonb_array_elements(p_items) x group by 1) i
      left join public.product_variants v on v.id = i.variant_id
      left join public.products p on p.id = v.product_id
      left join public.product_feed f on f.id = p.id
  loop
    if v_chk.vid is null then raise exception 'variant_not_found'; end if;
    if v_chk.qty < 1 or v_chk.qty > 99 then raise exception 'bad_quantity: %', v_chk.title; end if;
    if v_chk.fid is null or not v_chk.is_active then raise exception 'unavailable: %', v_chk.title; end if;
    if v_chk.stock_qty < v_chk.qty then
      raise exception 'out_of_stock: % (only % left)', v_chk.title, v_chk.stock_qty;
    end if;
  end loop;

  create temporary table _co_lines (
    variant_id uuid, product_id uuid, shop_id uuid, title text, variant_label text, image_url text,
    qty int, unit_price numeric(12,2), seller_disc numeric(12,2), platform_disc numeric(12,2),
    campaign_id uuid, seller_base numeric(12,2), weight_kg numeric
  ) on commit drop;

  insert into _co_lines
  select v.id, p.id, p.shop_id, p.title, v.label,
         (select pm.url from public.product_media pm
           where pm.product_id = p.id and pm.kind = 'image'
           order by (pm.slot = 'in_use') desc, pm.is_primary desc, pm.position limit 1),
         i.qty,
         case when v.price_override is not null then v.price_override else f.price end,
         case when v.price_override is not null then 0 else f.price - f.current_price end,
         case when v.price_override is null and f.display_price < f.current_price
              then f.current_price - f.display_price else 0 end,
         case when v.price_override is null and f.display_price < f.current_price then f.campaign_id end,
         case when v.price_override is not null then v.price_override else f.current_price end,
         coalesce(p.weight_kg, 0.5) * i.qty
    from (select (x ->> 'variant_id')::uuid as variant_id, sum((x ->> 'qty')::int)::int as qty
            from jsonb_array_elements(p_items) x group by 1) i
    join public.product_variants v on v.id = i.variant_id
    join public.products p on p.id = v.product_id
    join public.product_feed f on f.id = p.id;

  insert into public.orders (buyer_id, ship_to, delivery_method_code, delivery_speed_code)
  values (p_buyer, v_ship, p_method, p_speed)
  returning id, order_number into v_order, v_number;

  for v_shop in
    select s.id, s.region, s.city, s.commission_pct
      from public.shops s where s.id in (select shop_id from _co_lines) order by s.name, s.id
  loop
    v_idx := v_idx + 1;

    select * into v_fee from public._package_fee(p_method, p_speed, v_shop.region, v_shop.city, v_addr,
             (select sum(weight_kg) from _co_lines where shop_id = v_shop.id));
    if not found then raise exception 'delivery_unavailable'; end if;

    insert into public.packages (order_id, shop_id, package_index, ship_to, delivery_fee, commission_pct, eta_from, eta_to,
                                 delivery_method, courier_name, delivery_method_code, delivery_speed_code)
    values (v_order, v_shop.id, v_idx, v_ship, v_fee.fee, v_shop.commission_pct,
            v_fee.eta_from, v_fee.eta_to,
            v_meth.carrier, case when v_meth.carrier = 'rider' then null else v_meth.label end, p_method, p_speed)
    returning id into v_pkg;

    insert into public.order_items
      (package_id, product_id, variant_id, title, variant_label, image_url, quantity,
       unit_price, seller_discount_per_unit, platform_discount_per_unit, campaign_id)
    select v_pkg, product_id, variant_id, title, variant_label, image_url, qty,
           unit_price, seller_disc, platform_disc, campaign_id
      from _co_lines where shop_id = v_shop.id;

    update public.packages pk
       set subtotal = (select coalesce(sum(oi.line_total), 0) from public.order_items oi where oi.package_id = pk.id),
           commission_amount = round(c.base * v_shop.commission_pct / 100, 2),
           shop_earnings = c.base - round(c.base * v_shop.commission_pct / 100, 2)
      from (select coalesce(sum(seller_base * qty), 0) as base from _co_lines where shop_id = v_shop.id) c
     where pk.id = v_pkg;
  end loop;

  select coalesce(sum(seller_disc * qty), 0), coalesce(sum(platform_disc * qty), 0) into v_sd, v_pd from _co_lines;

  update public.orders o
     set subtotal = t.sub, delivery_total = t.del, seller_discount_total = v_sd, platform_discount_total = v_pd,
         total = t.sub + t.del
    from (select coalesce(sum(subtotal), 0) as sub, coalesce(sum(delivery_fee), 0) as del
            from public.packages where order_id = v_order) t
   where o.id = v_order
   returning o.total into v_total;

  if v_total <= 0 then raise exception 'invalid_total'; end if;

  v_ref := 'ebn_' || replace(gen_random_uuid()::text, '-', '');
  insert into public.payments (order_id, reference, amount) values (v_order, v_ref, v_total);

  return jsonb_build_object('order_id', v_order, 'order_number', v_number, 'total', v_total, 'reference', v_ref);
end $$;
revoke execute on function public.create_order(uuid, uuid, jsonb, text, text) from public, anon, authenticated;
grant  execute on function public.create_order(uuid, uuid, jsonb, text, text) to service_role;
