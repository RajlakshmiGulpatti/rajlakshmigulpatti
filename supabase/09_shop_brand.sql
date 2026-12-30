-- Optional one-shop branding update. Changes only the shop name.
update public.shops set name = 'Rajlakshmi Gulpatti'
where id = (select id from public.shops order by created_at limit 1);
