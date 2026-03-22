-- JLB ERP initial cloud schema (tenant-aware)
-- Run this in Supabase SQL editor.

create extension if not exists pgcrypto;

create table if not exists companies (
  id text primary key,
  name text not null,
  logo_url text,
  org_no text,
  email text,
  phone text,
  address text,
  website text,
  created_at timestamptz not null default now()
);

create table if not exists app_users (
  id uuid primary key default gen_random_uuid(),
  username text not null,
  role text not null check (role in ('superadmin','admin','user')),
  company_id text references companies(id) on delete cascade,
  phone text,
  profession text,
  platform text default 'web',
  permissions jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(username, company_id)
);

create table if not exists orders (
  id text primary key,
  company_id text not null references companies(id) on delete cascade,
  order_no text,
  title text,
  client text,
  address text,
  phone text,
  email text,
  start_at timestamptz,
  end_at timestamptz,
  status text,
  color text,
  lat double precision,
  lon double precision,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_orders_company_start on orders(company_id, start_at);
create index if not exists idx_orders_company_orderno on orders(company_id, order_no);

create table if not exists customers (
  id bigint generated always as identity primary key,
  company_id text not null references companies(id) on delete cascade,
  name text not null,
  phone text,
  email text,
  address text,
  orders_count integer not null default 0,
  total_spent numeric(12,2) not null default 0,
  last_order date,
  created_at timestamptz not null default now()
);

create index if not exists idx_customers_company_name on customers(company_id, name);

create table if not exists quotes (
  id text primary key,
  company_id text not null references companies(id) on delete cascade,
  quote_no text,
  client_name text,
  email text,
  amount numeric(12,2),
  status text,
  decision_token text,
  expires_at timestamptz,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_quotes_company_status on quotes(company_id, status);

create table if not exists field_events (
  id uuid primary key default gen_random_uuid(),
  company_id text references companies(id) on delete cascade,
  worker_username text,
  event_type text not null,
  order_id text,
  order_no text,
  occurred_at timestamptz not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_field_events_company_occurred on field_events(company_id, occurred_at desc);

-- Minimal RLS baseline: keep disabled until auth mapping is finalized.
-- alter table companies enable row level security;
-- alter table app_users enable row level security;
-- alter table orders enable row level security;
-- alter table customers enable row level security;
-- alter table quotes enable row level security;
-- alter table field_events enable row level security;
