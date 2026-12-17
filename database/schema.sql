-- Data-changing DDL; review and approve before executing.
create table if not exists public.shipments (
  id BIGINT generated always as identity primary key,
  tracking_id VARCHAR(50) not null unique,
  product VARCHAR(100) not null,
  quantity INTEGER not null check (quantity > 0),
  origin VARCHAR(100) not null,
  destination VARCHAR(100) not null,
  status VARCHAR(30) not null default 'Created' check (
    status in (
      'Created',
      'Dispatched',
      'In Transit',
      'Out for Delivery',
      'Delayed',
      'Delivered'
    )
  ),
  created_at TIMESTAMPTZ not null default NOW(),
  updated_at TIMESTAMPTZ not null default NOW()
);

create table if not exists public.shipment_history (
  id BIGINT generated always as identity primary key,
  shipment_id BIGINT not null references public.shipments (id),
  status VARCHAR(30) not null check (
    status in (
      'Created',
      'Dispatched',
      'In Transit',
      'Out for Delivery',
      'Delayed',
      'Delivered'
    )
  ),
  remarks TEXT,
  created_at TIMESTAMPTZ not null default NOW()
);

create index IF not exists shipments_status_idx on public.shipments (status);

create index IF not exists shipments_created_at_idx on public.shipments (created_at);

create index IF not exists shipment_history_shipment_id_created_at_idx on public.shipment_history (shipment_id, created_at);

alter table public.shipments ENABLE row LEVEL SECURITY;

alter table public.shipment_history ENABLE row LEVEL SECURITY;

-- Separate read-only verification queries:
select
  table_schema,
  table_name
from
  information_schema.tables
where
  table_schema = 'public'
  and table_name in ('shipments', 'shipment_history')
order by
  table_name;

select
  schemaname,
  tablename,
  indexname
from
  pg_indexes
where
  schemaname = 'public'
  and tablename in ('shipments', 'shipment_history')
order by
  tablename,
  indexname;

select
  n.nspname as schema_name,
  c.relname as table_name,
  c.relrowsecurity as row_level_security_enabled
from
  pg_class as c
  join pg_namespace as n on n.oid = c.relnamespace
where
  n.nspname = 'public'
  and c.relname in ('shipments', 'shipment_history')
order by
  c.relname;

select
  conrelid::regclass as table_name,
  conname as constraint_name,
  contype as constraint_type
from
  pg_constraint
where
  conrelid in (
    'public.shipments'::regclass,
    'public.shipment_history'::regclass
  )
order by
  table_name,
  constraint_name;