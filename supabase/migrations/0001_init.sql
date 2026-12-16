-- Everyday MTG: first schema.
-- Everything is optional: the app works with no Supabase at all (decks and
-- scores stay in the browser). Connect a project to sync decks across devices
-- and share one Mana Dash leaderboard with your friends.
--
-- Apply with the Supabase CLI (`supabase db push`) or paste into the SQL editor.

-- Profiles ----------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 24),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles are visible to signed-in players"
  on public.profiles for select to authenticated using (true);
create policy "players edit their own profile"
  on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "players update their own profile"
  on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Decks ---------------------------------------------------------------------------
create table if not exists public.decks (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  format text not null check (format in ('commander', 'modern', 'standard')),
  commanders text[] not null default '{}',
  -- [{ quantity, section, scryfall_id, name }]
  cards jsonb not null check (jsonb_typeof(cards) = 'array'),
  updated_at timestamptz not null default now()
);

create index if not exists decks_owner_idx on public.decks (owner_id, updated_at desc);
alter table public.decks enable row level security;

create policy "players read their own decks"
  on public.decks for select to authenticated using (owner_id = auth.uid());
create policy "players add their own decks"
  on public.decks for insert to authenticated with check (owner_id = auth.uid());
create policy "players update their own decks"
  on public.decks for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "players delete their own decks"
  on public.decks for delete to authenticated using (owner_id = auth.uid());

-- Games (written by the table server with the service role) ------------------------
create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  table_code text not null,
  format text not null check (format in ('commander', 'modern', 'standard')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  winner_id uuid references auth.users (id),
  end_reason text,
  rounds int
);

create table if not exists public.game_players (
  game_id uuid not null references public.games (id) on delete cascade,
  player_id uuid not null references auth.users (id) on delete cascade,
  seat int not null,
  deck_name text,
  commanders text[] not null default '{}',
  place int,
  primary key (game_id, player_id)
);

alter table public.games enable row level security;
alter table public.game_players enable row level security;

-- Players can see games they sat in. Only the table server (service role,
-- which bypasses RLS) writes these tables. The check lives in a security
-- definer function so the game_players policy doesn't query itself (which
-- Postgres rejects as infinite recursion).
create or replace function public.played_in(p_game uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.game_players where game_id = p_game and player_id = auth.uid());
$$;

revoke all on function public.played_in(uuid) from public, anon;
grant execute on function public.played_in(uuid) to authenticated;

create policy "players see their games"
  on public.games for select to authenticated using (public.played_in(id));
create policy "players see who they played"
  on public.game_players for select to authenticated using (public.played_in(game_id));

-- Mana Dash scores ------------------------------------------------------------------
create table if not exists public.minigame_scores (
  id bigint generated always as identity primary key,
  player_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  game text not null default 'mana-dash',
  score int not null check (score > 0),
  frames int not null check (frames > 0),
  created_at timestamptz not null default now()
);

create index if not exists minigame_scores_board_idx on public.minigame_scores (game, score desc);
create index if not exists minigame_scores_week_idx on public.minigame_scores (game, created_at desc);
alter table public.minigame_scores enable row level security;

create policy "everyone signed in sees the leaderboard"
  on public.minigame_scores for select to authenticated using (true);
-- No insert policy: scores go through submit_minigame_score, which checks them.

-- Rejects scores that couldn't happen in a run of that length (the same bound
-- the client uses in lib/scores.ts) and limits each player to one score every
-- 5 seconds.
create or replace function public.submit_minigame_score(p_score int, p_frames int)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'sign in to post a score';
  end if;
  if p_score <= 0 or p_frames <= 0 or p_score > ceil(p_frames * 6.2 / 8 + p_frames * 2.5 + 2000) then
    raise exception 'score rejected';
  end if;
  if exists (
    select 1 from public.minigame_scores
    where player_id = auth.uid() and created_at > now() - interval '5 seconds'
  ) then
    raise exception 'slow down';
  end if;
  insert into public.minigame_scores (player_id, score, frames) values (auth.uid(), p_score, p_frames);
end;
$$;

revoke all on function public.submit_minigame_score(int, int) from public, anon;
grant execute on function public.submit_minigame_score(int, int) to authenticated;

-- Weekly board: best score per player since Monday 00:00 UTC.
create or replace view public.mana_dash_weekly
with (security_invoker = true) as
select distinct on (s.player_id)
  s.player_id,
  coalesce(p.display_name, 'Player') as display_name,
  s.score,
  s.created_at
from public.minigame_scores s
left join public.profiles p on p.id = s.player_id
where s.game = 'mana-dash' and s.created_at >= date_trunc('week', now() at time zone 'utc')
order by s.player_id, s.score desc;
