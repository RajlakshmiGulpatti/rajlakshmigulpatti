-- Run after 03_commerce.sql and 04_delivery_tracking.sql.
alter table public.shops add column if not exists upi_id text;
alter table public.shops add column if not exists upi_payee_name text;

-- Keep payment choice and the calculated total with the order.
create or replace function public.place_food_order_with_payment(
  p_shop uuid, p_customer text, p_phone text, p_address text,
  p_fulfillment text, p_lines jsonb, p_payment text
) returns jsonb language plpgsql as $$
declare
  s public.shops%rowtype;
  new_id uuid;
  item jsonb;
  updated jsonb := '[]'::jsonb;
  result jsonb;
begin
  select * into strict s from public.shops where id = p_shop for update;
  if p_payment not in ('cash','upi') or p_payment is null then raise exception 'Invalid payment method'; end if;
  if p_payment = 'upi' and coalesce(trim(s.upi_id),'') = '' then raise exception 'UPI is not configured'; end if;
  new_id := public.place_food_order(p_shop,p_customer,p_phone,p_address,p_fulfillment,p_lines);
  select order_records into s.order_records from public.shops where id = p_shop;
  for item in select value from jsonb_array_elements(s.order_records) loop
    if item->>'id' = new_id::text then
      item := item || jsonb_build_object('payment_method',p_payment,'payment_status','Pending',
        'upi_id',case when p_payment = 'upi' then s.upi_id else null end,
        'payee_name',coalesce(nullif(s.upi_payee_name,''),s.name));
      result := jsonb_build_object('id',new_id,'total',item->'total','payment_method',p_payment,
        'upi_id',case when p_payment = 'upi' then s.upi_id else null end,
        'payee_name',coalesce(nullif(s.upi_payee_name,''),s.name));
    end if;
    updated := updated || jsonb_build_array(item);
  end loop;
  update public.shops set order_records = updated where id = p_shop;
  return result;
end;
$$;

create or replace function public.confirm_food_payment(p_shop uuid, p_order uuid, p_reference text)
returns void language plpgsql as $$
declare
  records jsonb;
  item jsonb;
  updated jsonb := '[]'::jsonb;
  found_order boolean := false;
begin
  select order_records into strict records from public.shops where id = p_shop for update;
  for item in select value from jsonb_array_elements(records) loop
    if item->>'id' = p_order::text then
      found_order := true;
      if item->>'payment_method' <> 'upi' or item->>'status' = 'Cancelled' then raise exception 'Payment cannot be confirmed'; end if;
      item := item || jsonb_build_object('payment_status','Paid','payment_reference',p_reference,'payment_confirmed_at',now());
    end if;
    updated := updated || jsonb_build_array(item);
  end loop;
  if not found_order then raise exception 'Order not found'; end if;
  update public.shops set order_records = updated where id = p_shop;
end;
$$;
