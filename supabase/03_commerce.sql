-- Local development extension to 01_setup.sql.
alter table public.products add column if not exists image_url text;
alter table public.products add column if not exists variants jsonb not null default '[]'::jsonb;
alter table public.products add column if not exists addons jsonb not null default '[]'::jsonb;
alter table public.shops add column if not exists delivery_fee numeric(10,2) not null default 0;
alter table public.shops add column if not exists pickup_enabled boolean not null default true;
alter table public.shops add column if not exists delivery_enabled boolean not null default true;
alter table public.shops add column if not exists order_records jsonb not null default '[]'::jsonb;

-- One-shop development order ledger. Prices and stock are calculated together.
create or replace function public.place_food_order(
  p_shop uuid, p_customer text, p_phone text, p_address text,
  p_fulfillment text, p_lines jsonb
) returns uuid language plpgsql as $$
declare
  s public.shops%rowtype;
  p public.products%rowtype;
  line jsonb;
  opt jsonb;
  variant jsonb;
  addon text;
  qty int;
  unit numeric;
  subtotal numeric := 0;
  fee numeric := 0;
  new_id uuid := gen_random_uuid();
  items jsonb := '[]'::jsonb;
  stamp timestamptz := now();
  record jsonb;
begin
  select * into strict s from public.shops where id = p_shop for update;
  if not s.is_open then raise exception 'Shop is closed'; end if;
  if p_fulfillment = 'delivery' then
    if not s.delivery_enabled or coalesce(trim(p_address),'') = '' then raise exception 'Delivery address required'; end if;
    fee := s.delivery_fee;
  elsif p_fulfillment = 'pickup' then
    if not s.pickup_enabled then raise exception 'Pickup unavailable'; end if;
  else raise exception 'Invalid fulfillment'; end if;
  if coalesce(trim(p_customer),'') = '' or coalesce(trim(p_phone),'') = '' then raise exception 'Contact details required'; end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 100 then raise exception 'Invalid cart'; end if;
  for line in select value from jsonb_array_elements(p_lines) loop
    qty := (line->>'quantity')::int;
    if qty is null or qty < 1 or qty > 99 then raise exception 'Invalid quantity'; end if;
    select * into p from public.products where id = (line->>'product_id')::uuid and shop_id = p_shop for update;
    if not found or not p.is_published or not p.is_available or p.archived_at is not null then raise exception 'Product unavailable'; end if;
    if p.stock_quantity is not null then
      if p.stock_quantity < qty then raise exception 'Insufficient stock for %', p.name; end if;
      update public.products set stock_quantity = stock_quantity - qty where id = p.id;
    end if;
    unit := p.base_price;
    variant := null;
    if jsonb_array_length(p.variants) > 0 then
      select value into variant from jsonb_array_elements(p.variants) where value->>'name' = line->>'variant' limit 1;
      if variant is null then raise exception 'Choose a variant for %', p.name; end if;
      unit := unit + (variant->>'price')::numeric;
    end if;
    if jsonb_typeof(coalesce(line->'addons','[]'::jsonb)) <> 'array' then raise exception 'Invalid add-ons'; end if;
    for addon in select distinct jsonb_array_elements_text(coalesce(line->'addons','[]'::jsonb)) loop
      select value into opt from jsonb_array_elements(p.addons) where value->>'name' = addon limit 1;
      if opt is null then raise exception 'Invalid add-on'; end if;
      unit := unit + (opt->>'price')::numeric;
    end loop;
    subtotal := subtotal + unit * qty;
    items := items || jsonb_build_array(jsonb_build_object('product_id',p.id,'name',p.name,'quantity',qty,'unit_price',unit,'variant',variant,'addons',coalesce(line->'addons','[]'::jsonb)));
  end loop;
  record := jsonb_build_object('id',new_id,'customer_name',trim(p_customer),'phone',trim(p_phone),'address',p_address,'fulfillment',p_fulfillment,'payment_method','cash','subtotal',subtotal,'delivery_fee',fee,'total',subtotal+fee,'status','Placed','created_at',stamp,'items',items,'history',jsonb_build_array(jsonb_build_object('status','Placed','at',stamp)));
  update public.shops set order_records = order_records || jsonb_build_array(record) where id = p_shop;
  return new_id;
end;
$$;

create or replace function public.update_food_order(p_shop uuid, p_order uuid, p_status text)
returns void language plpgsql as $$
declare
  records jsonb;
  item jsonb;
  result jsonb := '[]'::jsonb;
  found_order boolean := false;
  allowed boolean;
begin
  select order_records into strict records from public.shops where id = p_shop for update;
  for item in select value from jsonb_array_elements(records) loop
    if item->>'id' = p_order::text then
      found_order := true;
      allowed := case item->>'status'
        when 'Placed' then p_status in ('Accepted','Cancelled')
        when 'Accepted' then p_status in ('Preparing','Cancelled')
        when 'Preparing' then p_status in ('Ready','Out for delivery','Cancelled')
        when 'Ready' then p_status = 'Completed'
        when 'Out for delivery' then p_status = 'Completed'
        else false end;
      if not allowed then raise exception 'Invalid status change'; end if;
      if p_status = 'Cancelled' then
        update public.products p set stock_quantity = p.stock_quantity + x.qty
        from (select (v->>'product_id')::uuid id, sum((v->>'quantity')::int)::int qty
              from jsonb_array_elements(item->'items') v group by 1) x
        where p.id = x.id and p.stock_quantity is not null;
      end if;
      item := jsonb_set(item,'{status}',to_jsonb(p_status));
      item := jsonb_set(item,'{history}',(item->'history') || jsonb_build_array(jsonb_build_object('status',p_status,'at',now())));
    end if;
    result := result || jsonb_build_array(item);
  end loop;
  if not found_order then raise exception 'Order not found'; end if;
  update public.shops set order_records = result where id = p_shop;
end;
$$;
