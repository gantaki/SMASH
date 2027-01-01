-- Mastery (ADR 0070): what an account has played of each champion, for the game server, which works the level out of it
-- (packages/content/src/mastery.ts) and shows it to everyone in the match. The sums are kept nowhere: a change of the
-- formula counts for every match already played. A match the account left gives nothing.
create function public.champions_played(account uuid) returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('champion', t.champion, 'vs', t.vs, 'rounds', t.rounds, 'wins', t.wins)), '[]')
  from (
    select p.champion, m.vs, sum(m.score[1] + m.score[2]) as rounds, count(*) filter (where p.won) as wins
    from public.match_players p
    join public.matches m on m.id = p.match_id
    where p.account = champions_played.account and not p.left_match
    group by p.champion, m.vs
  ) t;
$$;

revoke all on function public.champions_played(uuid) from public, anon, authenticated;
grant execute on function public.champions_played(uuid) to service_role;
