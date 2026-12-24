-- Run in the Supabase SQL editor before enabling ECHO_SUPABASE_SYNC.
create table if not exists public.echo_records (
  collection text not null,
  record_id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (collection, record_id)
);
alter table public.echo_records enable row level security;
