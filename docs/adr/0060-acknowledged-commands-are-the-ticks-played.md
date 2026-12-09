# ADR 0060: A snapshot acknowledges the commands its ticks stood for

Status: accepted in December 2026. It changes what ADR 0030's acknowledgement names.

## Context

A remote player's commands are queued on the authoritative side, one played a tick (`RemoteInputBuffer`, ADR 0030). A
tick that finds none waiting plays the last one held, and the snapshot acknowledged the last command *played*.

A player's page that stalls (a long frame: the fight's first seconds, while what was left of the loading finishes, a
busy machine) runs the ticks it missed at once after the stall and sends their commands at once. The server had
already played those ticks on the command it held. Two things then went wrong. The snapshots of the stall held those
ticks in their state but acknowledged none of the commands, so the player's prediction replayed them all on top: the
champion jumped ahead. Then the commands came in together, more than the queue's bound, and were cut off: the
acknowledgement leapt forward and the champion was pulled back. A page that stalled often twitched on the spot.
Measured in a headless run of the server's match against a walking player whose page stalls for part of every 0.3 s,
over 8 s: with 0.1 s stalls, 17 pull-backs and 12 jumps ahead, about 2 m each way; with 0.2 s stalls, 16 and 36, 5 m
each way.

## Decision

- A tick played on the held command stands for the player's next command. The acknowledgement (`inputAcks[slot].seq`)
  is the last command the ticks played so far stand for (`RemoteInputBuffer.covered`): the last one played, plus one
  for each tick since that found none, at most `ONLINE_CATCH_UP_TICKS` (half a second, as far as a page catches up
  at once; a longer stall drops the rest of its time, so it sends no commands for it). Before the player's first
  command, none: the match starts before its page hears so.
- A command that comes in for a tick that stood for it already is late: it is dropped, and its presses (with their EX
  and a cancel) carried on to the next command kept. Commands come in order, so nothing waits behind it.
- If no command waits by the next tick, the newest late one is played after all, and the ticks stand for commands from
  it on. A stall's burst always has a command that is not late, unless the page is behind the match's clock; commands
  that are all late, one by one, mean the link got slower for good. Dropped too, every command after the first would
  be one tick late as well, and the player would lose its champion for half a second (the held command, then none,
  until the cap). Played, the queue takes up the new delay as it always did. The acknowledgement can then step back:
  the player follows the latest one.
- The player (`GuestSession`) replays only the commands after the acknowledgement. One the snapshot says was played
  already, before the page had run its tick (its snapshot came in before the burst), is sent but not predicted again,
  and its presses go on to the next command predicted, as the server carries them.
- No protocol change: the field is the same, an older page reading it as before only replays fewer commands.

## Consequences

- A stall up to the grace (nine ticks held, `INPUT_GRACE_TICKS`) costs a walking player nothing: the prediction and
  the server agree, tick for tick (the same run: no correction at all with 0.1 s or 0.2 s stalls). Beyond the grace
  the server stops the champion while the page still walked it: the difference is pulled back, once (0.28 s stalls:
  16 small pull-backs, 0.7 m in all). A grace as long as `ONLINE_CATCH_UP_TICKS` would cover those too (none left),
  at the price of a champion whose player's link is gone walking on for half a second; it is not taken here.
- A packet late by more than the queue's depth, followed by one on time, is now dropped instead of queued: the held
  command stands for it, and the queue (the player's input delay) does not grow by it.
- A burst the queue's bound still cuts (commands for ticks the server had not played, such as a stall before the
  player's first command) is still pulled back once.
