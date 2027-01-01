# ADR 0069: Signing in with Google or Discord

Status: accepted (1 January 2027, the owner's call). Builds on [ADR 0068](0068-accounts-and-match-history.md).

## Context

An account made by itself lives in one browser: clear its data and the history is gone, and another computer starts from
nothing. Players need a way to keep it that asks for no password of ours.

## Decision

1. **Google and Discord**, in the profile. Never asked for: the game plays the same without it. The buttons show only for
   the providers the Supabase project has on, so turning one on or off needs no build.
2. **The sign-in is added to this browser's account** (`linkIdentity`): its id, and with it its matches, stay. A browser with
   no account yet signs in.
3. **An account the player already has wins.** On a second browser the sign-in, or its email, belongs to another account; the page then
   goes straight on to sign in to that one and brings this browser's guest matches along. The guest account offers its
   history for a secret code (`offer_history`), the account signed in to takes it (`take_history`), and the emptied guest
   is deleted. Each step is made by the account it concerns, so nobody takes a history that was not handed over; only a
   guest's can be. In a match the two played in together the account keeps the seat it had.
4. **Two signed-in profiles are never merged**: adding a Google that belongs to another profile is refused.
5. **The name goes along** as `smash_name` on the account. The person's own name, address and picture, which the provider
   also hands to Supabase, are never read or shown by the game.
6. **The page leaves for the provider and comes back to the menu**, so the buttons are off in a room and while searching.
   The sign-in is finished before the page draws (10 s at most), so it opens as that player.
7. **Signing out** makes this browser forget the account and starts the page afresh.

## Consequences

- Each provider needs an OAuth application of the owner's, and the project needs manual linking on and the game's addresses
  in its redirect list (README "Deployment").
- If taking the guest's history fails three times, the sign-in stands and those matches stay with the guest account.

## Rejected

- **A popup**: the player would stay in their room, but browsers block them and the code to follow one is more than the
  case is worth.
- **Email and password, or a link by email**: a mail service, and more to type, for the same result.
