# ADR 0072: Snapshots go packed

Status: accepted (1 January 2027). Builds on [ADR 0063](0063-compact-commands-and-snapshots-that-are-never-resent.md) and
[ADR 0064](0064-snapshots-that-never-wait-in-sctp.md).

## Context

A 3v3 with bots lagged from its first second in a room on the server, and not in Practice, which has no network. The
server kept its 60 ticks and the prediction cost what it did. ADR 0064 was measured on duels alone, whose snapshot is
about 1 KB. A 3v3's is 3–4 KB, three or four packets: the whole of it is lost with any one of them, and after a loss it
does not fit SCTP's shrunken window and waits there. 9 % of a 3v3's snapshots fit one packet, 79 % of a duel's.

## Decision

1. **A snapshot on the data channel is raw deflate** of the JSON it was (`deflateRawSync` in `peer.ts`, 0.1 ms each): about a
   third of the size. The browser unpacks it itself (`DecompressionStream`, `net/unpack.ts`), so no library is added.
2. **The page asks for it** (`packed`, with its answer to the server's WebRTC offer). A page that does not, an older build or
   an older browser, is sent plain JSON as before, so the protocol's version stays.
3. The WebSocket and the P2P rooms still carry JSON: both are reliable streams, where a packet more loses nothing.

## Consequences

`apps/server/bench/lossbench.ts` (now with `--size` for the champions a side and `--packed 0` for plain JSON), 3v3, 60 ms round
trip, 40 s each:

| loss                | stalls > 100 ms a minute | lateness p95 | snapshots held back a minute | down          |
| ------------------- | ------------------------ | ------------ | ---------------------------- | ------------- |
| 0 %                 | 0 → 0                    | 13 → 12 ms   | 0 → 0                        | 508 → 182 kbit/s |
| 1 %                 | 25 → 3                   | 110 → 13 ms  | 21 → 1.5                     | 552 → 187 kbit/s |
| 1 %, in bursts of 3 | 10 → 1.5                 | 90 → 14 ms   | 63 → 3                       | 530 → 177 kbit/s |
| 3 %                 | 36 → 12                  | 183 → 45 ms  | 303 → 9                      | 500 → 184 kbit/s |

Single runs, and they differ; the gain does not hang on that. Whether the lag reported was this is not proven: the loss on
that player's link was not measured. `smash_snapshot_bytes_total` now counts the packed bytes on UDP.

## Rejected

- **A binary codec** (open since ADR 0061): smaller still, but every field of the state would need its schema kept.
- **A preset dictionary**: `DecompressionStream` takes none.
