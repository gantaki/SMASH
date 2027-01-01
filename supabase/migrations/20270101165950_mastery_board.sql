-- Everyone's mastery (ADR 0071): what each account has played of each champion, as champions_played counts it for one,
-- under the name it last played as. For the game server, which makes the levels of it and shows them without the ids.
create function public.everyone_played() returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with seats as (
    select p.account, p.name, p.champion, p.won, p.left_match, m.id, m.vs, m.ended_at, m.score[1] + m.score[2] as rounds
    from public.match_players p
    join public.matches m on m.id = p.match_id
    where p.account is not null
  ),
  names as (
    select distinct on (account) account, name from seats order by account, ended_at desc, id
  ),
  sums as (
    select account, champion, vs, sum(rounds) as rounds, count(*) filter (where won) as wins
    from seats
    where not left_match
    group by account, champion, vs
  )
  select coalesce(jsonb_agg(jsonb_build_object('account', t.account, 'name', t.name, 'played', t.played)), '[]')
  from (
    select n.account, n.name, jsonb_agg(jsonb_build_object('champion', s.champion, 'vs', s.vs, 'rounds', s.rounds, 'wins', s.wins)) as played
    from names n
    join sums s on s.account = n.account
    group by n.account, n.name
  ) t;
$$;

revoke all on function public.everyone_played() from public, anon, authenticated;
grant execute on function public.everyone_played() to service_role;
