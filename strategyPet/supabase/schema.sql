-- Strategy Pet — Supabase Postgres schema
-- Built strictly from live POST /decode, POST /paper, and GET /paper/:id/summary responses (2026-12-30).
-- No mock seed rows are included.

create table if not exists public.strategy_pets (
  id uuid primary key default gen_random_uuid(),
  owner_user_id text not null,
  paper_agent_id text unique not null,
  name text not null,
  species text not null check (species in ('sprout', 'pebble', 'cloud')),
  venue text not null default 'solana',
  symbol text,
  rule_text text not null,
  decode_id text not null,
  status text not null default 'running' check (status in ('running', 'paused', 'stopped')),
  start_usd numeric not null default 1000,
  total_usd numeric not null default 1000,
  profit_usd numeric not null default 0,
  profit_pct numeric not null default 0,
  trades integer not null default 0,
  runs integer not null default 0,
  mood text not null default 'resting' check (mood in ('thriving', 'content', 'resting', 'worried')),
  last_decision_at timestamptz,
  last_decision_action text,
  last_decision_reason text,
  last_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  retired_at timestamptz
);

create table if not exists public.strategy_pet_diary (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.strategy_pets (id) on delete cascade,
  kind text not null check (kind in ('hatched', 'mood_change', 'trade', 'decision', 'paused', 'resumed', 'stopped')),
  mood text not null check (mood in ('thriving', 'content', 'resting', 'worried')),
  note text not null,
  profit_pct numeric,
  trades integer,
  created_at timestamptz not null default now()
);

create table if not exists public.strategy_pet_waitlist (
  id uuid primary key default gen_random_uuid(),
  owner_user_id text not null,
  name text not null,
  species text not null check (species in ('sprout', 'pebble', 'cloud')),
  rule_text text not null,
  venue text not null default 'solana',
  created_at timestamptz not null default now()
);

alter table public.strategy_pets enable row level security;
alter table public.strategy_pet_diary enable row level security;
alter table public.strategy_pet_waitlist enable row level security;

create policy "Public read pets"
  on public.strategy_pets for select
  using (true);

create policy "Public read pet diary"
  on public.strategy_pet_diary for select
  using (true);

create policy "Public read pet waitlist"
  on public.strategy_pet_waitlist for select
  using (true);
