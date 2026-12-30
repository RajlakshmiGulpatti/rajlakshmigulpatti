-- Run once, after 11_auto_confirm_single_email.sql.
-- Lets the server queue WhatsApp messages for Razorpay test payments too.
do $$
declare def text;
begin
  select pg_get_functiondef('public.confirm_food_gateway(uuid,uuid,text,text,boolean)'::regprocedure) into def;
  execute replace(def, 'item->>''gateway_mode'' = ''live''', 'item->>''gateway_mode'' in (''live'',''test'')');
end;
$$;
