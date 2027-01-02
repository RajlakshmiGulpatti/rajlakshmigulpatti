-- Run once, after 11_auto_confirm_single_email.sql.
-- Online payment: one email for the customer and one for the owner.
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
    perform public.enqueue_food_email(p_shop,p_order,'owner_paid');
  end if;
end;
$$;

-- Cash orders: keep the emails queued when the order is placed.
do $$
declare def text;
begin
  select pg_get_functiondef('public.place_food_gateway_checkout(uuid,text,text,text,text,jsonb,text,text,boolean)'::regprocedure) into def;
  execute replace(def, 'if job->>''id'' not in', 'if p_payment <> ''upi'' or job->>''id'' not in');
end;
$$;
