-- Run once, after 10_gateway_notifications.sql.
-- A paid order is confirmed automatically, without owner approval.
create or replace function public.confirm_food_checkout_payment(p_shop uuid, p_order uuid, p_reference text)
returns void language plpgsql as $$
declare records jsonb; item jsonb; updated jsonb := '[]'::jsonb;
begin
  select order_records into strict records from public.shops where id = p_shop for update;
  for item in select value from jsonb_array_elements(records) loop
    if item->>'id' = p_order::text and item->>'status' = 'Awaiting payment' then
      item := item || jsonb_build_object('status','Accepted','history',
        (item->'history') || jsonb_build_array(
          jsonb_build_object('status','Placed','at',now()),
          jsonb_build_object('status','Accepted','at',now())));
    end if;
    updated := updated || jsonb_build_array(item);
  end loop;
  update public.shops set order_records = updated where id = p_shop;
  perform public.confirm_food_payment_with_email(p_shop,p_order,p_reference);
end;
$$;

-- Queue one email only. The owner receives it as BCC.
create or replace function public.confirm_food_payment_with_email(p_shop uuid, p_order uuid, p_reference text)
returns void language plpgsql as $$
declare records jsonb; item jsonb; was_paid boolean;
begin
  select order_records into strict records from public.shops where id = p_shop for update;
  select v into item from jsonb_array_elements(records) v where v->>'id' = p_order::text;
  was_paid := coalesce(item->>'payment_status' = 'Paid',false);
  perform public.confirm_food_payment(p_shop,p_order,p_reference);
  if not was_paid then
    perform public.enqueue_food_email(p_shop,p_order,'customer_paid');
  end if;
end;
$$;

-- Cash received: also one email only.
do $$
declare def text;
begin
  select pg_get_functiondef('public.confirm_food_cash_payment(uuid,uuid,boolean)'::regprocedure) into def;
  execute replace(def, 'perform public.enqueue_food_email(p_shop,p_order,''owner_paid'');', '');
end;
$$;
