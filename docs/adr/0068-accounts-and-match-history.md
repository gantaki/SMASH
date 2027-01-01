# ADR 0068: Accounts and the match history

Status: accepted (1 January 2027, the owner's call)

## Context

Nothing of a match outlived its end screen: the server works out the winner and a full count for each champion, and
throws both away. The owner wants accounts and, later, a mastery of each champion. The game promises a fight from a link
in under 15 seconds and no farming (`docs/GAME_DESIGN.md` §1), so neither a sign-up form nor power bought with time fits.

## Decision

1. **An account makes itself.** The first time a browser goes into a room or a quick match, it gets an anonymous account
   (Supabase Auth, `signInAnonymously`), kept in its storage. No form. A visitor who only looks at the menu or practises
   gets none. A sign-in keeps it beyond the browser
   ([ADR 0069](0069-signing-in.md)).
2. **Supabase, a project of its own** (SMASH, Frankfurt, beside the game server): accounts and Postgres in one, and the
   sign-ins to come without code of ours.
3. **The game server writes, never the client.** It alone knows the result. The client shows its access token (`auth`,
   after hello, to a server whose welcome says `accounts`); the server asks Supabase whose it is and, when a match is
   over, calls `record_match` with the secret key. A player reads its own history through `my_profile`. The tables
   themselves are open to nobody.
4. **The fight waits for none of it.** The token is checked while the player is already in the room; a match is written
   after it is over, tried four times under one id (so it is kept once), then given up with a line in the log. With the
   database down everything plays and the record is lost.
5. **Kept**: online matches with at least one account in them, against players and against bots, with each champion's whole
   count (`PlayerStats`) as the sim has it, so mastery can be worked out later from matches already played. Not kept:
   Practice and the P2P rooms, whose results only a browser knows.
6. **Leaving is losing.** Whoever leaves a fight loses and the other team wins; the leaver's team-mates neither win nor
   lose. A connection that does not come back within its 30 s (ADR 0055) is a player who left. Three exceptions: on the
   loading screen nothing is kept; a player who leaves a fight paused for somebody absent is not the leaver, the absent one
   is; and when everyone's connection is lost nobody is.
7. **An account plays one seat.** Two pages of one browser share its account; in a match where both sit, neither counts.
8. **A match is the account's that its player had shown when the fight began.** One shown later counts from the next match,
   or a player about to lose could put the loss on another account.

## Consequences

- An account without a sign-in is lost with the browser's data, and is another one on another device. The profile says so.
- A short drop can be used against a player: an opponent who leaves during the pause is given the win. The other way
  round, closing the tab would be a way out of every lost match.
- A match running when the server restarts is not kept.
- Accounts are off where they are not configured: the server without `SUPABASE_URL` and `SUPABASE_SECRET_KEY`, a client
  build without a service (`apps/client/src/account/account.ts`). The profile's button is then not there.
- The schema is `supabase/migrations`; `tests/matchHistory.test.ts` runs it on a Postgres of its own (PGlite) and holds
  who may do what. A changed migration is a new file, never an edit of one already applied.

## Rejected

- **SQLite on the Fly machine's volume**: no second service, but the sign-ins, sessions and backups would be ours to write.
- **The client sends its results**: anyone could send any.
- **Sharing the owner's other Supabase project**: one's users, keys and outages would be the other's.
