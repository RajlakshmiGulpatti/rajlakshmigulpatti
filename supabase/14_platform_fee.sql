-- Run once, after 13_separate_emails.sql.
-- Adds a platform fee: Rs 1 on cash orders; Rs 1 plus gateway charges (2% + GST) online.
alter function public.place_food_gateway_checkout(uuid,text,text,text,text,jsonb,text,text,boolean)
  rename to place_food_gateway_base;

create function public.place_food_gateway_checkout(
  p_shop uuid, p_customer text, p_phone text, p_address text, p_fulfillment text,
  p_lines jsonb, p_payment text, p_email text, p_whatsapp_opt_in boolean
) returns jsonb language plpgsql as $$
declare result jsonb; s public.shops%rowtype; item jsonb; job jsonb; new_id text;
  records jsonb := '[]'::jsonb; jobs jsonb := '[]'::jsonb; old_total numeric; new_total numeric; extra jsonb;
begin
  result := public.place_food_gateway_base(p_shop,p_customer,p_phone,p_address,p_fulfillment,p_lines,p_payment,p_email,p_whatsapp_opt_in);
  new_id := result->>'id';
  select * into strict s from public.shops where id = p_shop for update;
  for item in select value from jsonb_array_elements(s.order_records) loop
    if item->>'id' = new_id then
      old_total := (item->>'total')::numeric;
      new_total := case when p_payment = 'upi' then ceil((old_total + 1) / 0.9764) else old_total + 1 end;
      extra := jsonb_build_object('platform_fee',new_total - old_total,'total',new_total);
      item := item || extra;
    end if;
    records := records || jsonb_build_array(item);
  end loop;
  for job in select value from jsonb_array_elements(s.email_jobs) loop
    if job->'order'->>'id' = new_id then
      job := jsonb_set(job, '{order}', (job->'order') || extra);
    end if;
    jobs := jobs || jsonb_build_array(job);
  end loop;
  update public.shops set order_records = records, email_jobs = jobs where id = p_shop;
  return result || extra || jsonb_build_object('bill', coalesce(result->'bill','{}'::jsonb) || extra);
end;
$$;

revoke all on function public.place_food_gateway_checkout(uuid,text,text,text,text,jsonb,text,text,boolean) from public, anon, authenticated;
grant execute on function public.place_food_gateway_checkout(uuid,text,text,text,text,jsonb,text,text,boolean) to service_role;
