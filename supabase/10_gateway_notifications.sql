-- Run after 08. Orders are notified only after payment is confirmed.
alter table public.shops add column if not exists whatsapp_jobs jsonb not null default '[]'::jsonb;

-- Stop unsent legacy placement emails. Already sent emails cannot be recalled.
update public.shops s set email_jobs = coalesce((
  select jsonb_agg(j) from jsonb_array_elements(s.email_jobs) j
  where not (j->>'kind' in ('owner_placed','customer_placed') and j->>'status' in ('pending','sending'))
), '[]'::jsonb);

create or replace function public.place_food_gateway_checkout(
  p_shop uuid, p_customer text, p_phone text, p_address text, p_fulfillment text,
  p_lines jsonb, p_payment text, p_email text, p_whatsapp_opt_in boolean
) returns jsonb language plpgsql as $$
declare result jsonb; s public.shops%rowtype; item jsonb; job jsonb; new_id text;
  records jsonb := '[]'::jsonb; jobs jsonb := '[]'::jsonb;
begin
  if p_payment not in ('cash','upi') or p_payment is null then raise exception 'Invalid payment method'; end if;
  -- The existing cash calculation provides the same server-priced bill and stock reservation.
  result := public.place_food_checkout(p_shop,p_customer,p_phone,p_address,p_fulfillment,p_lines,'cash',p_email);
  new_id := result->>'id';
  select * into strict s from public.shops where id = p_shop for update;
  for item in select value from jsonb_array_elements(s.order_records) loop
    if item->>'id' = new_id then
      item := item || jsonb_build_object('whatsapp_opt_in',coalesce(p_whatsapp_opt_in,false));
      if p_payment = 'upi' then
        item := item || jsonb_build_object('payment_method','upi','payment_status','Pending','status','Awaiting payment',
          'history',jsonb_build_array(jsonb_build_object('status','Awaiting payment','at',now())));
      end if;
    end if;
    records := records || jsonb_build_array(item);
  end loop;
  for job in select value from jsonb_array_elements(s.email_jobs) loop
    if job->>'id' not in (new_id || '/owner_placed',new_id || '/customer_placed') then
      jobs := jobs || jsonb_build_array(job);
    end if;
  end loop;
  update public.shops set order_records = records, email_jobs = jobs where id = p_shop;
  return (result - 'upi_id' - 'payee_name') || jsonb_build_object('payment_method',p_payment);
end;
$$;

create or replace function public.link_food_gateway(p_shop uuid, p_order uuid, p_gateway text, p_mode text)
returns void language plpgsql as $$
declare records jsonb; item jsonb; updated jsonb := '[]'::jsonb; found_order boolean := false;
begin
  select order_records into strict records from public.shops where id = p_shop for update;
  for item in select value from jsonb_array_elements(records) loop
    if item->>'id' = p_order::text then
      if item->>'status' <> 'Awaiting payment' then raise exception 'Order is not awaiting payment'; end if;
      found_order := true;
      item := item || jsonb_build_object('gateway_order_id',p_gateway,'gateway_mode',p_mode);
    end if;
    updated := updated || jsonb_build_array(item);
  end loop;
  if not found_order then raise exception 'Order not found'; end if;
  update public.shops set order_records = updated where id = p_shop;
end;
$$;

create or replace function public.confirm_food_gateway(
  p_shop uuid, p_order uuid, p_gateway text, p_payment text, p_whatsapp boolean
) returns void language plpgsql as $$
declare s public.shops%rowtype; item jsonb; jobs jsonb;
begin
  select * into strict s from public.shops where id = p_shop for update;
  select v into item from jsonb_array_elements(s.order_records) v where v->>'id' = p_order::text;
  if item is null or item->>'gateway_order_id' is distinct from p_gateway then raise exception 'Order not found'; end if;
  if item->>'payment_status' = 'Paid' then return; end if;
  if item->>'status' <> 'Awaiting payment' then raise exception 'Order is not awaiting payment'; end if;
  perform public.confirm_food_checkout_payment(p_shop,p_order,p_payment);
  if p_whatsapp and item->>'gateway_mode' = 'live' then
    select * into strict s from public.shops where id = p_shop;
    select v into item from jsonb_array_elements(s.order_records) v where v->>'id' = p_order::text;
    jobs := s.whatsapp_jobs;
    if coalesce((item->>'whatsapp_opt_in')::boolean,false) then
      jobs := jobs || jsonb_build_array(jsonb_build_object('id',p_order::text || '/customer',
        'kind','customer','recipient',item->>'phone','shop_name',s.name,'order',item,'status','pending','next_at',now()));
    end if;
    if coalesce(s.whatsapp_number,'') <> '' then
      jobs := jobs || jsonb_build_array(jsonb_build_object('id',p_order::text || '/owner',
        'kind','owner','recipient',s.whatsapp_number,'shop_name',s.name,'order',item,'status','pending','next_at',now()));
    end if;
    update public.shops set whatsapp_jobs = jobs where id = p_shop;
  end if;
end;
$$;

create or replace function public.claim_food_whatsapp(p_shop uuid)
returns jsonb language plpgsql as $$
declare jobs jsonb; job jsonb; updated jsonb := '[]'::jsonb; claimed jsonb := '[]'::jsonb; n int := 0;
begin
  select whatsapp_jobs into strict jobs from public.shops where id = p_shop for update;
  for job in select value from jsonb_array_elements(jobs) loop
    if n < 5 and ((job->>'status' = 'pending' and (job->>'next_at')::timestamptz <= now())
      or (job->>'status' = 'sending' and (job->>'lease_until')::timestamptz <= now())) then
      job := job || jsonb_build_object('status','sending','lease_until',now()+interval '5 minutes');
      claimed := claimed || jsonb_build_array(job); n := n + 1;
    end if;
    updated := updated || jsonb_build_array(job);
  end loop;
  if n > 0 then update public.shops set whatsapp_jobs = updated where id = p_shop; end if;
  return claimed;
end;
$$;

create or replace function public.finish_food_whatsapp(p_shop uuid, p_job text, p_sent boolean)
returns void language plpgsql as $$
declare jobs jsonb; job jsonb; updated jsonb := '[]'::jsonb;
begin
  select whatsapp_jobs into strict jobs from public.shops where id = p_shop for update;
  for job in select value from jsonb_array_elements(jobs) loop
    if job->>'id' = p_job then
      if p_sent then job := job || jsonb_build_object('status','sent','sent_at',now());
      else job := job || jsonb_build_object('status','pending','next_at',now()+interval '15 minutes'); end if;
    end if;
    updated := updated || jsonb_build_array(job);
  end loop;
  update public.shops set whatsapp_jobs = updated where id = p_shop;
end;
$$;

create or replace function public.confirm_food_cash_payment(p_shop uuid, p_order uuid, p_whatsapp boolean)
returns void language plpgsql as $$
declare s public.shops%rowtype; item jsonb; records jsonb := '[]'::jsonb; changed boolean := false; jobs jsonb;
begin
  select * into strict s from public.shops where id = p_shop for update;
  for item in select value from jsonb_array_elements(s.order_records) loop
    if item->>'id' = p_order::text then
      if item->>'payment_method' <> 'cash' or item->>'status' = 'Cancelled' then raise exception 'Invalid cash order'; end if;
      if item->>'payment_status' <> 'Paid' then
        item := item || jsonb_build_object('payment_status','Paid','payment_reference','Cash received');
        changed := true;
      end if;
    end if;
    records := records || jsonb_build_array(item);
  end loop;
  update public.shops set order_records = records where id = p_shop;
  if changed then
    perform public.enqueue_food_email(p_shop,p_order,'customer_paid');
    perform public.enqueue_food_email(p_shop,p_order,'owner_paid');
    if p_whatsapp then
      select * into strict s from public.shops where id = p_shop;
      select v into item from jsonb_array_elements(s.order_records) v where v->>'id' = p_order::text;
      jobs := s.whatsapp_jobs;
      if coalesce((item->>'whatsapp_opt_in')::boolean,false) then
        jobs := jobs || jsonb_build_array(jsonb_build_object('id',p_order::text || '/customer',
          'kind','customer','recipient',item->>'phone','shop_name',s.name,'order',item,'status','pending','next_at',now()));
      end if;
      if coalesce(s.whatsapp_number,'') <> '' then
        jobs := jobs || jsonb_build_array(jsonb_build_object('id',p_order::text || '/owner',
          'kind','owner','recipient',s.whatsapp_number,'shop_name',s.name,'order',item,'status','pending','next_at',now()));
      end if;
      update public.shops set whatsapp_jobs = jobs where id = p_shop;
    end if;
  end if;
end;
$$;
