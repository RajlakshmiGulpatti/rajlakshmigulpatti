-- Run after 03 through 07. UPI orders remain pending until the owner confirms payment.
create or replace function public.place_food_checkout(
  p_shop uuid, p_customer text, p_phone text, p_address text,
  p_fulfillment text, p_lines jsonb, p_payment text, p_email text
) returns jsonb language plpgsql as $$
declare result jsonb; s public.shops%rowtype; item jsonb; job jsonb;
  updated jsonb := '[]'::jsonb; jobs jsonb := '[]'::jsonb; bill jsonb; new_id text;
begin
  result := public.place_food_order_with_email(p_shop,p_customer,p_phone,p_address,p_fulfillment,p_lines,p_payment,p_email);
  new_id := result->>'id';
  select * into strict s from public.shops where id = p_shop for update;
  for item in select value from jsonb_array_elements(s.order_records) loop
    if item->>'id' = new_id then
      if p_payment = 'upi' then
        item := item || jsonb_build_object('status','Awaiting payment',
          'history',jsonb_build_array(jsonb_build_object('status','Awaiting payment','at',now())));
      end if;
      bill := jsonb_build_object('items',item->'items','subtotal',item->'subtotal',
        'delivery_fee',item->'delivery_fee','total',item->'total');
    end if;
    updated := updated || jsonb_build_array(item);
  end loop;
  for job in select value from jsonb_array_elements(s.email_jobs) loop
    if p_payment = 'upi' and job->>'id' = new_id || '/owner_placed' then
      select v into item from jsonb_array_elements(updated) v where v->>'id' = new_id;
      job := job || jsonb_build_object('order',item);
    end if;
    jobs := jobs || jsonb_build_array(job);
  end loop;
  update public.shops set order_records = updated, email_jobs = jobs where id = p_shop;
  return result || jsonb_build_object('bill',bill);
end;
$$;

create or replace function public.confirm_food_checkout_payment(p_shop uuid, p_order uuid, p_reference text)
returns void language plpgsql as $$
declare records jsonb; item jsonb; updated jsonb := '[]'::jsonb;
begin
  select order_records into strict records from public.shops where id = p_shop for update;
  for item in select value from jsonb_array_elements(records) loop
    if item->>'id' = p_order::text and item->>'status' = 'Awaiting payment' then
      item := item || jsonb_build_object('status','Placed','history',
        (item->'history') || jsonb_build_array(jsonb_build_object('status','Placed','at',now())));
    end if;
    updated := updated || jsonb_build_array(item);
  end loop;
  update public.shops set order_records = updated where id = p_shop;
  perform public.confirm_food_payment_with_email(p_shop,p_order,p_reference);
end;
$$;

create or replace function public.update_food_checkout_status(p_shop uuid, p_order uuid, p_status text)
returns void language plpgsql as $$
declare records jsonb; item jsonb; updated jsonb := '[]'::jsonb;
begin
  select order_records into strict records from public.shops where id = p_shop for update;
  for item in select value from jsonb_array_elements(records) loop
    if item->>'id' = p_order::text and item->>'status' = 'Awaiting payment' then
      if p_status <> 'Cancelled' then raise exception 'Confirm payment first'; end if;
      item := item || jsonb_build_object('status','Placed');
    end if;
    updated := updated || jsonb_build_array(item);
  end loop;
  update public.shops set order_records = updated where id = p_shop;
  perform public.update_food_order(p_shop,p_order,p_status);
end;
$$;
