-- A player who signs in to an account they already have (another browser's) brings this browser's matches along
-- (ADR 0069). Two steps, each by the account it concerns, so nobody takes a history that was not handed over: the
-- anonymous account offers its own and gets a secret code; the account signed in to takes what the code stands for.

create table public.history_offers (
  account uuid primary key references auth.users (id) on delete cascade,
  code uuid not null unique,
  made_at timestamptz not null
);

alter table public.history_offers enable row level security;
revoke all on public.history_offers from anon, authenticated;

-- The code for the caller's matches, good for a quarter of an hour; a new one replaces the last. Only an anonymous
-- account gives its history away: one with a sign-in of its own is somebody's for good.
create function public.offer_history() returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  given uuid := gen_random_uuid();
begin
  if not exists (select 1 from auth.users u where u.id = auth.uid() and u.is_anonymous) then
    raise exception 'only an anonymous account offers its history' using errcode = '42501';
  end if;
  insert into public.history_offers (account, code, made_at) values (auth.uid(), given, now())
  on conflict (account) do update set code = excluded.code, made_at = excluded.made_at;
  return given;
end;
$$;

-- The offered matches become the caller's, and the emptied anonymous account goes. Returns whether there was an offer.
create function public.take_history(code uuid) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  guest uuid;
begin
  delete from public.history_offers o
  where o.code = take_history.code and o.made_at > now() - interval '15 minutes' and o.account <> me
  returning o.account into guest;
  if guest is null then
    return false;
  end if;
  -- A match the two played in together stays the one the caller already had: an account has one seat in a match.
  update public.match_players p
  set account = case when exists (select 1 from public.match_players q where q.match_id = p.match_id and q.account = me) then null else me end
  where p.account = guest;
  delete from auth.users u where u.id = guest and u.is_anonymous;
  return true;
end;
$$;

revoke all on function public.offer_history() from public, anon;
revoke all on function public.take_history(uuid) from public, anon;
grant execute on function public.offer_history() to authenticated;
grant execute on function public.take_history(uuid) to authenticated;
