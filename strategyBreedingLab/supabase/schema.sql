-- Strategy Breeding Lab — Supabase Postgres schema
-- Built strictly from live POST /decode and POST /backtest responses (2026-12-30).
-- No mock seed rows are included.

create table if not exists public.breeding_specimens (
  id uuid primary key default gen_random_uuid(),
  owner_user_id text not null,
  name text not null,
  generation integer not null default 0 check (generation >= 0),
  parent_a_id uuid references public.breeding_specimens (id) on delete set null,
  parent_b_id uuid references public.breeding_specimens (id) on delete set null,
  symbol text not null check (symbol in ('BTC', 'ETH', 'SOL', 'DOGE')),
  -- Human-readable DNA gene slots
  gene_entry text not null,
  gene_exit text not null,
  gene_filter text not null,
  gene_risk text,
  gene_sources jsonb not null default '{}'::jsonb,
  rule_text text not null,
  -- Real POST /decode fields
  decode_id text not null,
  decode_confidence text,
  rule_kind text,
  -- Real POST /backtest fields (training window 2022-01-01 to 2025-12-31)
  refused boolean not null default false,
  refused_reason text,
  bt_from date,
  bt_to date,
  bt_capital numeric not null default 1000,
  net_pct numeric,
  gross_pct numeric,
  cost_drag_pct numeric,
  trades integer,
  max_drawdown_pct numeric,
  benchmark_pct numeric,
  curve jsonb not null default '[]'::jsonb,
  -- Optional one-shot Final Exam (held-back 2026 period)
  exam_net_pct numeric,
  exam_trades integer,
  exam_max_drawdown_pct numeric,
  exam_refused boolean,
  exam_tested_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.breeding_specimens enable row level security;

create policy "Public read specimens"
  on public.breeding_specimens for select
  using (true);
