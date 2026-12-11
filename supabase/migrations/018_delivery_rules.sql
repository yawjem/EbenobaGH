-- Delivery rules, run after 017.
--  1. Same-day delivery is switched off and replaced by a "48 hours" speed (1 to 2 days). Speeds can also be limited to certain
--     cities (delivery_speeds.allowed_cities, lower-case words); none is limited now.
--  2. "Ebenoba Rider" is only offered for orders a rider can carry: total weight, and every item must fit the size limit
--     (55 x 45 x 45 cm by default; items can be turned, so only the sorted sides are compared). Otherwise the option is still listed
--     but marked unavailable with a reason, so the app and website can grey it out. create_order enforces the same rule.
--  Limits are editable in the admin dashboard (Settings): rider_max_weight_kg, rider_max_length_cm, rider_max_width_cm, rider_max_height_cm.
--  Products get optional packed-size columns (length, width, height in cm). A product with no size recorded is judged by weight only.

alter table public.products
  add column length_cm numeric(6,1) check (length_cm is null or (length_cm > 0 and length_cm <= 1000)),
  add column width_cm  numeric(6,1) check (width_cm  is null or (width_cm  > 0 and width_cm  <= 1000)),
  add column height_cm numeric(6,1) check (height_cm is null or (height_cm > 0 and height_cm <= 1000));

alter table public.delivery_speeds add column allowed_cities text[];     -- lower-case words; null = anywhere
-- Same day is retired (kept in the table because old orders point at it). "48 hours" takes its place on the same methods.
update public.delivery_speeds set is_active = false where code = 'same_day';
insert into public.delivery_speeds (code, label, min_days, max_days, multiplier, same_region_only, sort)
  values ('48_hours', '48 hours', 1, 2, 1.300, false, 1);       -- multiplier is a placeholder: set the real price in Admin > Delivery
insert into public.delivery_method_speeds (method_code, speed_code) values ('ebenoba_rider', '48_hours'), ('shaq_express', '48_hours');

insert into public.platform_settings (key, value, description) values
  ('rider_max_weight_kg', '15', 'Ebenoba Rider is unavailable when the order weighs more than this (kg)'),
  ('rider_max_length_cm', '55', 'Largest packed item a rider can carry: length (cm)'),
  ('rider_max_width_cm',  '45', 'Largest packed item a rider can carry: width (cm)'),
  ('rider_max_height_cm', '45', 'Largest packed item a rider can carry: height (cm)')
on conflict (key) do nothing;

-- Why a rider cannot take this cart (null = a rider can).
create or replace function public._rider_block(p_items jsonb) returns text
language plpgsql stable security definer set search_path = public as $$
declare w numeric; r record; lim numeric[]; d numeric[]; vol numeric := 0;
        msg constant text := 'This delivery method is unavailable for your order. ';
begin
  select coalesce(sum(coalesce(p.weight_kg, 0.5) * i.qty), 0) into w
    from (select (x ->> 'variant_id')::uuid as vid, sum((x ->> 'qty')::int) as qty from jsonb_array_elements(p_items) x group by 1) i
    join public.product_variants v on v.id = i.vid join public.products p on p.id = v.product_id;
  if w > coalesce(public.setting_num('rider_max_weight_kg'), 15) then
    return msg || 'The order is too heavy for a rider. Please choose another delivery method.';
  end if;
  lim := array(select unnest(array[coalesce(public.setting_num('rider_max_length_cm'), 55), coalesce(public.setting_num('rider_max_width_cm'), 45),
                                    coalesce(public.setting_num('rider_max_height_cm'), 45)]) order by 1);
  for r in
    select p.length_cm, p.width_cm, p.height_cm, i.qty
      from (select (x ->> 'variant_id')::uuid as vid, sum((x ->> 'qty')::int) as qty from jsonb_array_elements(p_items) x group by 1) i
      join public.product_variants v on v.id = i.vid join public.products p on p.id = v.product_id
     where p.length_cm is not null and p.width_cm is not null and p.height_cm is not null
  loop
    d := array(select unnest(array[r.length_cm, r.width_cm, r.height_cm]) order by 1);
    if d[1] > lim[1] or d[2] > lim[2] or d[3] > lim[3] then
      return msg || 'An item is too large for a rider. Please choose another delivery method.';
    end if;
    vol := vol + r.length_cm * r.width_cm * r.height_cm * r.qty;
  end loop;
  if vol > lim[1] * lim[2] * lim[3] then
    return msg || 'The items together are too bulky for a rider. Please choose another delivery method.';
  end if;
  return null;
end $$;
revoke execute on function public._rider_block(jsonb) from public, anon, authenticated;

drop function public._cart_shop_lines(jsonb);
create function public._cart_shop_lines(p_items jsonb)
returns table (shop_id uuid, region text, city text, weight_kg numeric)
language sql stable security definer set search_path = public as $$
  select p.shop_id, s.region, s.city, sum(coalesce(p.weight_kg, 0.5) * i.qty)
    from (select (x ->> 'variant_id')::uuid as vid, sum((x ->> 'qty')::int) as qty
            from jsonb_array_elements(p_items) x group by 1) i
    join public.product_variants v on v.id = i.vid
    join public.products p on p.id = v.product_id
    join public.shops s on s.id = p.shop_id
   group by p.shop_id, s.region, s.city
$$;
revoke execute on function public._cart_shop_lines(jsonb) from public, anon, authenticated;

drop function public._package_fee(text, text, text, public.addresses, numeric);
create function public._package_fee(p_method text, p_speed text, p_shop_region text, p_shop_city text,
                                    p_addr public.addresses, p_weight numeric)
returns table (fee numeric, min_days int, max_days int)
language plpgsql stable security definer set search_path = public as $$
declare m public.delivery_methods; s public.delivery_speeds; r record; z public.delivery_zones; v numeric;
begin
  select * into m from public.delivery_methods where code = p_method and is_active;
  select * into s from public.delivery_speeds  where code = p_speed  and is_active;
  if m.code is null or s.code is null then return; end if;
  if not exists (select 1 from public.delivery_method_speeds where method_code = p_method and speed_code = p_speed) then return; end if;

  if m.kind = 'local' then
    if p_addr.country_code <> 'GH' then return; end if;
    if s.same_region_only and p_shop_region is distinct from p_addr.region then return; end if;
    if s.allowed_cities is not null then
      if not exists (select 1 from unnest(s.allowed_cities) c where lower(coalesce(p_addr.city, '')) like '%' || c || '%') then return; end if;
      if btrim(coalesce(p_shop_city, '')) <> '' and not exists (select 1 from unnest(s.allowed_cities) c where lower(p_shop_city) like '%' || c || '%') then return; end if;
    end if;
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
  end if;
  return query select round(v * m.factor * s.multiplier, 2), s.min_days, s.max_days;
end $$;
revoke execute on function public._package_fee(text,text,text,text,public.addresses,numeric) from public, anon, authenticated;

create or replace function public.delivery_quote(p_address uuid, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a public.addresses; out jsonb := '[]'; m record; s record; l record; f record;
        total numeric; dmin int; dmax int; ok boolean; v_block text;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into a from public.addresses where id = p_address and user_id = auth.uid();
  if not found then raise exception 'address_not_found'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'empty_cart'; end if;
  v_block := public._rider_block(p_items);

  for m in select * from public.delivery_methods where is_active order by sort loop
    for s in select ds.* from public.delivery_speeds ds join public.delivery_method_speeds ms on ms.speed_code = ds.code
              where ms.method_code = m.code and ds.is_active order by ds.sort loop
      total := 0; dmin := 0; dmax := 0; ok := true;
      for l in select * from public._cart_shop_lines(p_items) loop
        select * into f from public._package_fee(m.code, s.code, l.region, l.city, a, l.weight_kg);
        if not found then ok := false; exit; end if;
        total := total + f.fee; dmin := greatest(dmin, f.min_days); dmax := greatest(dmax, f.max_days);
      end loop;
      if ok then
        out := out || jsonb_build_object('method', m.code, 'method_label', m.label, 'kind', m.kind,
          'speed', s.code, 'speed_label', s.label, 'fee', total, 'min_days', dmin, 'max_days', dmax,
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
            current_date + v_fee.min_days, current_date + v_fee.max_days,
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
