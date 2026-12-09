# ADR 0030. Match identity and per-player network input

Status: accepted

The duel reuses its WebRTC room for rematches. The fast input channel can deliver a command from the previous fight after the new fight starts. Team modes also need several players to send the same sequence number independently.

- The host increments a room-local match ID on each start. The roster lists champions in simulation slot order. Commands, snapshots, kill cams, loading handshakes and rematch readiness carry the match ID. A receiver discards packets for another match before advancing its sequence or tick.
- The room binds a peer ID to its assigned slot. Slot 0 is the authority's local player. Guests send input directly to the host on both the fast channel and its reliable fallback. Each remote slot has its own sequence, bounded queue and nine-tick grace period for missing commands. Snapshots carry the consumed sequence and queue depth for each remote slot (since [ADR 0060](0060-acknowledged-commands-are-the-ticks-played.md), the last command its ticks stood for). Each guest reconciles against its own entry.
- Replays include an input for every slot. The session and simulation support six slots. The two-peer lobby creates duels or co-op matches against two bots. Bots have no peer or acknowledgement and run their normal AI during prediction. Team formation, a six-player lobby and reconnect remain future work.
- Online simulation uses elapsed frame time at 60 Hz with the existing five-tick catch-up cap. Rendering keeps its own 50 ms delta cap.

The P2P room namespace is versioned because the wire format changed. The dedicated WebSocket lobby uses its existing protocol.
