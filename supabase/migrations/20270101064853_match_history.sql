-- Accounts and the match history (ADR 0068). An account is a row of Supabase's own auth.users (anonymous until it is
-- linked to a sign-in); what it did is here. The game server writes (record_match, with the secret key), a player reads
-- its own history (my_profile, with its session). Nobody else reaches the tables: no policies, no grants.

create table public.matches (
  -- Made by the game server, so a write sent twice is one match.
  id uuid primary key,
  ended_at timestamptz not null default now(),
  arena text not null,
  team_size smallint not null check (team_size between 1 and 3),
  vs text not null check (vs in ('players', 'bots')),
  -- The bots' level, against bots.
  difficulty text,
  -- A quick match, not a room.
  quick boolean not null,
  -- Played out; false when it stopped because somebody left.
  finished boolean not null,
  -- Null: nobody won (it stopped with leavers on both teams).
  winner smallint check (winner in (0, 1)),
  -- Rounds won by team 0 and by team 1.
  score smallint[] not null check (array_length(score, 1) = 2),
  seconds integer not null check (seconds >= 0)
);

create table public.match_players (
  match_id uuid not null references public.matches (id) on delete cascade,
  slot smallint not null,
  team smallint not null check (team in (0, 1)),
  -- Null: a bot, or a player without an account. An account deleted leaves the match to the others.
  account uuid references auth.users (id) on delete set null,
  bot boolean not null,
  name text not null,
  champion text not null,
  -- Null: neither won nor lost (a team-mate left and the match stopped).
  won boolean,
  left_match boolean not null,
  -- The sim's whole count for the champion (PlayerStats): what mastery will be worked out from.
  stats jsonb not null,
  primary key (match_id, slot)
);

create index match_players_account on public.match_players (account, match_id) where account is not null;

alter table public.matches enable row level security;
alter table public.match_players enable row level security;
revoke all on public.matches, public.match_players from anon, authenticated;
grant select on public.matches, public.match_players to service_role;

-- One match and everyone in it, in one transaction. `m`: the game server's MatchResult (apps/server/src/results.ts).
-- Security definer: it looks an account up in auth.users.
create function public.record_match(id uuid, m jsonb) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.matches (id, arena, team_size, vs, difficulty, quick, finished, winner, score, seconds)
  values (
    record_match.id, m ->> 'arena', (m ->> 'teamSize')::smallint, m ->> 'vs', m ->> 'difficulty', (m ->> 'quick')::boolean,
    (m ->> 'finished')::boolean, (m ->> 'winner')::smallint,
    array[(m -> 'score' ->> 0)::smallint, (m -> 'score' ->> 1)::smallint], (m ->> 'seconds')::integer
  )
  on conflict do nothing;
  -- Sent again after an answer that was lost: it is here already.
  if not found then
    return;
  end if;
  insert into public.match_players (match_id, slot, team, account, bot, name, champion, won, left_match, stats)
  select
    record_match.id, (p ->> 'slot')::smallint, (p ->> 'team')::smallint,
    -- An account deleted while it played is a player without one, not a match lost to everyone.
    (select u.id from auth.users u where u.id = (p ->> 'account')::uuid),
    (p ->> 'bot')::boolean, p ->> 'name', p ->> 'champion', (p ->> 'won')::boolean, (p ->> 'left')::boolean, p -> 'stats'
  from jsonb_array_elements(m -> 'players') p;
end;
$$;

-- What the profile shows of whoever asks: the record by champion, the record with and against each other account, and
-- the last matches. Reads past the tables' lock (security definer), so every part starts from the caller's own rows.
create function public.my_profile() returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select p.match_id, p.slot, p.team, p.champion, p.won, p.left_match, m.ended_at, m.arena, m.team_size, m.vs, m.finished, m.score, m.seconds
    from public.match_players p
    join public.matches m on m.id = p.match_id
    where p.account = (select auth.uid())
  ),
  champions as (
    select champion, vs, count(*) filter (where won) as won, count(*) filter (where not won) as lost
    from mine
    where won is not null
    group by champion, vs
  ),
  rivals as (
    select
      (array_agg(o.name order by mine.ended_at desc))[1] as name,
      count(*) filter (where o.team <> mine.team and mine.won) as beat,
      count(*) filter (where o.team <> mine.team and not mine.won) as lost_to,
      count(*) filter (where o.team = mine.team and mine.won) as won_with,
      count(*) filter (where o.team = mine.team and not mine.won) as lost_with,
      count(*) as played,
      max(mine.ended_at) as last
    from mine
    join public.match_players o on o.match_id = mine.match_id and o.slot <> mine.slot
    where o.account is not null and mine.vs = 'players' and mine.won is not null
    group by o.account
    order by played desc, last desc
    limit 20
  ),
  recent as (
    select * from mine order by ended_at desc, match_id limit 20
  )
  select jsonb_build_object(
    'champions', coalesce((select jsonb_agg(jsonb_build_object('champion', champion, 'vs', vs, 'won', won, 'lost', lost) order by won + lost desc, champion) from champions), '[]'),
    'rivals', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'beat', beat, 'lostTo', lost_to, 'wonWith', won_with, 'lostWith', lost_with) order by played desc, last desc) from rivals), '[]'),
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.match_id, 'endedAt', r.ended_at, 'arena', r.arena, 'size', r.team_size, 'vs', r.vs, 'finished', r.finished,
        'seconds', r.seconds, 'champion', r.champion, 'won', r.won, 'left', r.left_match,
        -- "us : them".
        'score', jsonb_build_array(r.score[r.team + 1], r.score[2 - r.team]),
        'players', (
          select jsonb_agg(jsonb_build_object('name', p.name, 'champion', p.champion, 'bot', p.bot, 'left', p.left_match, 'me', p.slot = r.slot, 'ally', p.team = r.team) order by p.slot)
          from public.match_players p
          where p.match_id = r.match_id
        )
      ) order by r.ended_at desc, r.match_id) from recent r
    ), '[]')
  );
$$;

-- A function is everyone's to call until said otherwise.
revoke all on function public.record_match(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.my_profile() from public, anon;
grant execute on function public.record_match(uuid, jsonb) to service_role;
grant execute on function public.my_profile() to authenticated;
