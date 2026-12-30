-- Strategy Arena — Hardened Supabase Postgres schema & RLS
-- Built strictly from live POST /decode and POST /backtest responses (2026-12-30).
-- No mock seed rows are included.

-- Admin roster: add your own auth.users UUID here via SQL editor or service role.
create table if not exists public.arena_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.arena_admins enable row level security;

create or replace function public.is_arena_admin(uid uuid)
returns boolean
language sql
security definer
stable
as $$
  select exists (select 1 from public.arena_admins where user_id = uid);
$$;

-- Contest rounds ("issues"): move strictly submit -> voting -> results
create table if not exists public.arena_issues (
  id uuid primary key default gen_random_uuid(),
  issue_no integer unique not null,
  title text not null,
  symbol text not null check (symbol in ('BTC', 'ETH', 'SOL', 'DOGE')),
  from_date date not null,
  to_date date not null,
  capital_usd integer not null default 1000 check (capital_usd >= 10),
  max_entries integer not null default 50 check (max_entries between 2 and 90),
  status text not null default 'submit' check (status in ('submit', 'voting', 'results')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  voting_started_at timestamptz,
  published_at timestamptz
);

-- Guard strict forward-only status transitions (submit -> voting -> results)
create or replace function public.enforce_issue_status_transition()
returns trigger
language plpgsql
as $$
begin
  if new.status = old.status then
    return new;
  end if;
  if old.status = 'submit' and new.status = 'voting' then
    new.voting_started_at := coalesce(new.voting_started_at, now());
    return new;
  end if;
  if old.status = 'voting' and new.status = 'results' then
    new.published_at := coalesce(new.published_at, now());
    return new;
  end if;
  raise exception 'Invalid round transition: % -> % (allowed: submit -> voting -> results)', old.status, new.status;
end;
$$;

drop trigger if exists trg_enforce_issue_status on public.arena_issues;
create trigger trg_enforce_issue_status
  before update on public.arena_issues
  for each row execute function public.enforce_issue_status_transition();

-- Submitted entries: decoded once, backtested once under the round's locked settings
create table if not exists public.arena_entries (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null references public.arena_issues (id) on delete cascade,
  author_user_id uuid not null references auth.users (id) on delete cascade,
  author_alias text not null,
  headline text not null,
  rule_text text not null,
  -- Real POST /decode fields
  decode_id text not null,
  decode_status text,
  decode_confidence text,
  backtestable boolean not null default false,
  not_backtestable text,
  deployable boolean,
  rule_kind text,
  cadence text,
  not_stated jsonb,
  -- Real POST /backtest fields (stored once; page views never call Krexa)
  refused boolean not null default false,
  refused_reason text,
  bt_symbol text,
  bt_from date,
  bt_to date,
  bt_capital numeric,
  net_pct numeric,
  net_days integer,
  net_annualised_pct numeric,
  gross_pct numeric,
  gross_annualised_pct numeric,
  cost_drag_pct numeric,
  cost_paid_usd numeric,
  trades integer,
  max_drawdown_pct numeric,
  benchmark_pct numeric,
  worst_window_pct numeric,
  best_window_pct numeric,
  grade_score numeric,
  grade_worked text,
  grade_verdict text,
  curve jsonb not null default '[]'::jsonb,
  qualified boolean generated always as (not refused and coalesce(trades, 0) >= 5) stored,
  created_at timestamptz not null default now(),
  -- One entry per user per round
  unique (issue_id, author_user_id),
  -- One decoded rule per round
  unique (issue_id, decode_id)
);

-- Enforce round is in 'submit' status and has not hit max_entries (<= 90 to stay under 100 decodes/day)
create or replace function public.enforce_entry_constraints()
returns trigger
language plpgsql
as $$
declare
  v_status text;
  v_max integer;
  v_count integer;
begin
  select status, max_entries into v_status, v_max
  from public.arena_issues
  where id = new.issue_id;

  if v_status is null then
    raise exception 'Round not found';
  end if;
  if v_status <> 'submit' then
    raise exception 'Submissions are closed for this round (status: %)', v_status;
  end if;

  select count(*) into v_count
  from public.arena_entries
  where issue_id = new.issue_id;

  if v_count >= v_max then
    raise exception 'Entry cap reached for this round (%/% entries)', v_count, v_max;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_entry_constraints on public.arena_entries;
create trigger trg_enforce_entry_constraints
  before insert on public.arena_entries
  for each row execute function public.enforce_entry_constraints();

-- Anonymous votes: one per user per round, no self-votes, qualified entries only, voting phase only
create table if not exists public.arena_votes (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null references public.arena_issues (id) on delete cascade,
  entry_id uuid not null references public.arena_entries (id) on delete cascade,
  voter_user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  -- One vote per user per round
  unique (issue_id, voter_user_id)
);

create or replace function public.enforce_vote_constraints()
returns trigger
language plpgsql
as $$
declare
  v_status text;
  v_author uuid;
  v_entry_issue uuid;
  v_qualified boolean;
begin
  select status into v_status from public.arena_issues where id = new.issue_id;
  if v_status <> 'voting' then
    raise exception 'Voting is only open during the voting phase (status: %)', v_status;
  end if;

  select issue_id, author_user_id, qualified
    into v_entry_issue, v_author, v_qualified
  from public.arena_entries
  where id = new.entry_id;

  if v_entry_issue is null or v_entry_issue <> new.issue_id then
    raise exception 'Entry does not belong to this round';
  end if;
  if v_author = new.voter_user_id then
    raise exception 'Self-votes are not allowed';
  end if;
  if not v_qualified then
    raise exception 'Only qualified entries (not refused and >= 5 trades) can receive votes';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_vote_constraints on public.arena_votes;
create trigger trg_enforce_vote_constraints
  before insert on public.arena_votes
  for each row execute function public.enforce_vote_constraints();

-- Enable Row Level Security on every table
alter table public.arena_issues enable row level security;
alter table public.arena_entries enable row level security;
alter table public.arena_votes enable row level security;

-- arena_admins policies
create policy "Admins can view own admin row"
  on public.arena_admins for select
  using (auth.uid() = user_id);

-- arena_issues policies
create policy "Public read issues"
  on public.arena_issues for select
  using (true);

create policy "Admins create issues"
  on public.arena_issues for insert
  with check (public.is_arena_admin(auth.uid()));

create policy "Admins update issues"
  on public.arena_issues for update
  using (public.is_arena_admin(auth.uid()))
  with check (public.is_arena_admin(auth.uid()));

-- arena_entries policies:
-- Raw table is NOT publicly readable so author_user_id/author_alias stay hidden until 'results'.
create policy "Author or admin reads own entry"
  on public.arena_entries for select
  using (
    author_user_id = auth.uid()
    or public.is_arena_admin(auth.uid())
    or exists (
      select 1 from public.arena_issues i
      where i.id = arena_entries.issue_id and i.status = 'results'
    )
  );

create policy "Authenticated user inserts own entry in submit phase"
  on public.arena_entries for insert
  with check (
    auth.uid() = author_user_id
    and exists (
      select 1 from public.arena_issues i
      where i.id = arena_entries.issue_id and i.status = 'submit'
    )
  );

create policy "Admins moderate entries"
  on public.arena_entries for delete
  using (public.is_arena_admin(auth.uid()));

-- arena_votes policies:
-- Vote counts are hidden until status = 'results'. Voters can only see their own ballot.
create policy "Voter reads own vote"
  on public.arena_votes for select
  using (voter_user_id = auth.uid() or public.is_arena_admin(auth.uid()));

create policy "Authenticated user casts valid non-self vote"
  on public.arena_votes for insert
  with check (
    auth.uid() = voter_user_id
    and exists (
      select 1 from public.arena_issues i
      where i.id = arena_votes.issue_id and i.status = 'voting'
    )
    and exists (
      select 1 from public.arena_entries e
      where e.id = arena_votes.entry_id
        and e.issue_id = arena_votes.issue_id
        and e.author_user_id <> auth.uid()
        and e.qualified = true
    )
  );

-- Safe blind-read view: hides author identity and vote counts until status = 'results'
create or replace view public.arena_entries_safe
with (security_invoker = false) as
select
  e.id,
  e.issue_id,
  e.headline,
  e.rule_text,
  e.decode_id,
  e.decode_confidence,
  e.rule_kind,
  e.cadence,
  e.refused,
  e.refused_reason,
  e.bt_symbol,
  e.bt_from,
  e.bt_to,
  e.bt_capital,
  e.net_pct,
  e.net_days,
  e.net_annualised_pct,
  e.gross_pct,
  e.cost_drag_pct,
  e.cost_paid_usd,
  e.trades,
  e.max_drawdown_pct,
  e.benchmark_pct,
  e.grade_score,
  e.grade_worked,
  e.grade_verdict,
  e.curve,
  e.qualified,
  e.created_at,
  case when i.status = 'results' then e.author_alias else null end as author_alias,
  case
    when i.status = 'results' then (
      select count(*)::integer from public.arena_votes v where v.entry_id = e.id
    )
    else null
  end as vote_count
from public.arena_entries e
join public.arena_issues i on i.id = e.issue_id;

grant select on public.arena_entries_safe to anon, authenticated;

-- Paper trading agents for top contest entries (strict limit: 5 running/paused agents total).
-- No live trading. Old agents must be stopped before launching a new issue's agents.
create table if not exists public.arena_paper_agents (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null references public.arena_issues (id) on delete cascade,
  entry_id uuid not null references public.arena_entries (id) on delete cascade,
  paper_agent_id text unique not null,
  end_user_id text not null,
  venue text not null default 'solana',
  name text not null,
  start_usd integer not null default 1000 check (start_usd >= 10),
  award_label text, -- e.g. 'People''s Choice', 'Best Performer'
  status text not null default 'running' check (status in ('running', 'paused', 'stopped')),
  last_summary jsonb,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  stopped_at timestamptz,
  unique (issue_id, entry_id)
);

-- Enforce developer-account limit of at most 5 running or paused paper agents across all issues.
create or replace function public.enforce_paper_agent_limit()
returns trigger
language plpgsql
as $$
declare
  v_active_count integer;
begin
  if new.status in ('running', 'paused') then
    select count(*) into v_active_count
    from public.arena_paper_agents
    where status in ('running', 'paused')
      and id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid);

    if v_active_count >= 5 then
      raise exception 'Paper agent limit reached (5 running or paused). Stop old agents before starting new ones.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_paper_agent_limit on public.arena_paper_agents;
create trigger trg_enforce_paper_agent_limit
  before insert or update on public.arena_paper_agents
  for each row execute function public.enforce_paper_agent_limit();

alter table public.arena_paper_agents enable row level security;

create policy "Public read paper agents once results published"
  on public.arena_paper_agents for select
  using (
    public.is_arena_admin(auth.uid())
    or exists (
      select 1 from public.arena_issues i
      where i.id = arena_paper_agents.issue_id and i.status = 'results'
    )
  );

create policy "Admins insert paper agents"
  on public.arena_paper_agents for insert
  with check (public.is_arena_admin(auth.uid()));

create policy "Admins update paper agents"
  on public.arena_paper_agents for update
  using (public.is_arena_admin(auth.uid()))
  with check (public.is_arena_admin(auth.uid()));
