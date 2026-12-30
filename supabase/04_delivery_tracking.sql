-- Add delivery tracking details to the existing development order ledger.
create or replace function public.set_food_delivery_tracking(
  p_shop uuid, p_order uuid, p_provider text, p_tracking_id text, p_tracking_url text
) returns void language plpgsql as $$
declare
  records jsonb;
  item jsonb;
  result jsonb := '[]'::jsonb;
  found_order boolean := false;
begin
  select order_records into strict records from public.shops where id = p_shop for update;
  for item in select value from jsonb_array_elements(records) loop
    if item->>'id' = p_order::text then
      if item->>'fulfillment' <> 'delivery' then raise exception 'This is a pickup order'; end if;
      found_order := true;
      item := item || jsonb_build_object('delivery_provider',p_provider,'tracking_id',p_tracking_id,'tracking_url',p_tracking_url);
    end if;
    result := result || jsonb_build_array(item);
  end loop;
  if not found_order then raise exception 'Order not found'; end if;
  update public.shops set order_records = result where id = p_shop;
end;
$$;
