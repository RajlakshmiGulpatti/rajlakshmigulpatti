-- Run after 05_upi_payments.sql.
alter table public.shops add column if not exists notification_email text;
alter table public.shops add column if not exists email_jobs jsonb not null default '[]'::jsonb;

create or replace function public.enqueue_food_email(p_shop uuid, p_order uuid, p_kind text)
returns void language plpgsql as $$
declare s public.shops%rowtype; item jsonb; job_id text := p_order::text || '/' || p_kind;
begin
  select * into strict s from public.shops where id = p_shop for update;
  select v into item from jsonb_array_elements(s.order_records) v where v->>'id' = p_order::text;
  if item is null then return; end if;
  if p_kind like 'customer_%' and coalesce(item->>'customer_email','') = '' then return; end if;
  if exists(select 1 from jsonb_array_elements(s.email_jobs) j where j->>'id' = job_id) then return; end if;
  update public.shops set email_jobs = email_jobs || jsonb_build_array(jsonb_build_object(
    'id',job_id,'kind',p_kind,'status','pending','attempts',0,
    'shop_name',s.name,'order',item,'next_at',now()
  )) where id = p_shop;
end;
$$;

create or replace function public.place_food_order_with_email(
  p_shop uuid, p_customer text, p_phone text, p_address text,
  p_fulfillment text, p_lines jsonb, p_payment text, p_email text
) returns jsonb language plpgsql as $$
declare result jsonb; records jsonb; item jsonb; updated jsonb := '[]'::jsonb; new_id uuid;
begin
  if coalesce(trim(p_email),'') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'Enter a valid email';
  end if;
  result := public.place_food_order_with_payment(p_shop,p_customer,p_phone,p_address,p_fulfillment,p_lines,p_payment);
  new_id := (result->>'id')::uuid;
  select order_records into records from public.shops where id = p_shop;
  for item in select value from jsonb_array_elements(records) loop
    if item->>'id' = new_id::text then item := item || jsonb_build_object('customer_email',trim(p_email)); end if;
    updated := updated || jsonb_build_array(item);
  end loop;
  update public.shops set order_records = updated where id = p_shop;
  perform public.enqueue_food_email(p_shop,new_id,'owner_placed');
  if p_payment = 'cash' then perform public.enqueue_food_email(p_shop,new_id,'customer_placed'); end if;
  return result;
end;
$$;

create or replace function public.confirm_food_payment_with_email(p_shop uuid, p_order uuid, p_reference text)
returns void language plpgsql as $$
declare records jsonb; item jsonb; was_paid boolean := false;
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

-- Lease a small batch so a restarted worker can retry unfinished messages.
create or replace function public.claim_food_emails(p_shop uuid)
returns jsonb language plpgsql as $$
declare s public.shops%rowtype; job jsonb; updated jsonb := '[]'::jsonb;
  claimed jsonb := '[]'::jsonb; recipient text; count_claimed int := 0;
begin
  select * into strict s from public.shops where id = p_shop for update;
  for job in select value from jsonb_array_elements(s.email_jobs) loop
    recipient := coalesce(nullif(job->>'recipient',''),
      case when job->>'kind' like 'owner_%' then s.notification_email
           else job->'order'->>'customer_email' end);
    if count_claimed < 10 and coalesce(recipient,'') <> '' and
       ((job->>'status' = 'pending' and (job->>'next_at')::timestamptz <= now()) or
        (job->>'status' = 'sending' and (job->>'lease_until')::timestamptz <= now())) then
      job := job || jsonb_build_object('status','sending','lease_until',now()+interval '5 minutes',
        'attempts',coalesce((job->>'attempts')::int,0)+1,'recipient',recipient);
      claimed := claimed || jsonb_build_array(job);
      count_claimed := count_claimed + 1;
    end if;
    updated := updated || jsonb_build_array(job);
  end loop;
  if count_claimed > 0 then update public.shops set email_jobs = updated where id = p_shop; end if;
  return claimed;
end;
$$;

create or replace function public.finish_food_email(p_shop uuid, p_job text, p_sent boolean)
returns void language plpgsql as $$
declare jobs jsonb; job jsonb; updated jsonb := '[]'::jsonb;
begin
  select email_jobs into strict jobs from public.shops where id = p_shop for update;
  for job in select value from jsonb_array_elements(jobs) loop
    if job->>'id' = p_job then
      if p_sent then job := job || jsonb_build_object('status','sent','sent_at',now());
      else job := job || jsonb_build_object('status','pending','next_at',now()+interval '15 minutes'); end if;
    end if;
    updated := updated || jsonb_build_array(job);
  end loop;
  update public.shops set email_jobs = updated where id = p_shop;
end;
$$;
