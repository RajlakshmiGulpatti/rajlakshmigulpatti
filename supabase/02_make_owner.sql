-- First create your user in Authentication > Users,
-- then enter your email below and click Run.
insert into public.shop_members (shop_id, user_id, role)
select s.id, u.id, 'owner'
from public.shops s, auth.users u
where u.email = 'mohankagankar0@gamil.com'
returning role;
