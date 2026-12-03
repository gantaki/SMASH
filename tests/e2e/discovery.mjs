// A local Nostr discovery relay for the two browser processes. Gameplay uses real WebRTC data channels.
export function createDiscoveryRelay() {
  const clients = new Map();
  return (socket) => {
    const subscriptions = new Map();
    clients.set(socket, subscriptions);
    const send = (peer, message) => peer.send(JSON.stringify(message));
    socket.onClose(() => clients.delete(socket));
    socket.onMessage((raw) => {
      const [type, value, filter] = JSON.parse(raw);
      if (type === "REQ") {
        subscriptions.set(value, new Set(filter["#x"]));
        send(socket, ["EOSE", value]);
      } else if (type === "CLOSE") {
        subscriptions.delete(value);
      } else if (type === "EVENT") {
        send(socket, ["OK", value.id, true, ""]);
        const topics = value.tags.filter(([key]) => key === "x").map(([, topic]) => topic);
        for (const [peer, subs] of clients) {
          if (peer === socket || peer.url() !== socket.url()) continue;
          for (const [id, wanted] of subs) {
            if (topics.some((topic) => wanted.has(topic))) send(peer, ["EVENT", id, value]);
          }
        }
      }
    });
  };
}
