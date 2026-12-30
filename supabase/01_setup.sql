create table public.shops (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  contact_phone text,
  is_open boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.shop_members (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','manager','staff')),
  unique (shop_id, user_id)
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id),
  name text not null,
  display_order int not null default 0,
  is_active boolean not null default true
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id),
  category_id uuid references public.categories(id),
  name text not null,
  full_description text,
  food_type text,
  base_price numeric(10,2) not null check (base_price >= 0),
  stock_quantity int check (stock_quantity >= 0),
  is_available boolean not null default true,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  archived_at timestamptz
);

-- RLS on with no public policy: only our server can read the data
alter table public.shops enable row level security;
alter table public.shop_members enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;

grant usage on schema public to service_role;
grant all on public.shops, public.shop_members, public.categories, public.products to service_role;

insert into public.shops (name, description)
values ('My Food Shop', 'Fresh food, made to order.');
