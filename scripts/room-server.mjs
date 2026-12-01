import { WebSocketServer, WebSocket } from "ws";
export function attachRooms(server) {
  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: 96000,
    perMessageDeflate: false,
  });
  const players = new Map(),
    valid = /^aggieland-v2-(guest-)?[A-HJ-NP-Z2-9]{8}$/;
  const extraOrigins = new Set(
    (process.env.ROOM_ORIGINS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
  server.on("upgrade", (req, socket, head) => {
    if (req.url.split("?")[0] !== "/campus-rooms") return;
    let url, origin, host;
    try {
      url = new URL(req.url, "http://localhost");
      origin = new URL(req.headers.origin);
      host = req.headers.host;
    } catch {
      socket.destroy();
      return;
    }
    if (
      !(origin.host === host || extraOrigins.has(origin.origin)) ||
      !valid.test(url.searchParams.get("id"))
    ) {
      socket.destroy();
      return;
    }
    sockets.handleUpgrade(req, socket, head, (ws) =>
      sockets.emit("connection", ws, url.searchParams.get("id")),
    );
  });
  function send(ws, msg) {
    if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 180000)
      ws.send(JSON.stringify(msg));
  }
  function removeLink(a, b) {
    if (!b || !a.links.delete(b.id)) return;
    b.links.delete(a.id);
    send(a, { type: "dropped", peer: b.id });
    send(b, { type: "dropped", peer: a.id });
  }
  sockets.on("connection", (ws, id) => {
    if (players.has(id) || players.size >= 512) {
      send(ws, { type: "error", reason: "unavailable-id" });
      ws.close();
      return;
    }
    ws.id = id;
    ws.links = new Set();
    ws.alive = true;
    players.set(id, ws);
    send(ws, { type: "ready" });
    ws.on("pong", () => (ws.alive = true));
    ws.on("message", (bytes) => {
      let msg;
      try {
        msg = JSON.parse(bytes);
      } catch {
        return;
      }
      if (!msg || typeof msg.to !== "string") return;
      const other = players.get(msg.to);
      if (msg.type === "join") {
        if (
          !id.includes("-guest-") ||
          !other ||
          other.id.includes("-guest-") ||
          ws.links.size
        ) {
          send(ws, { type: "error", reason: "peer-unavailable" });
          return;
        }
        if (other.links.size >= 7) {
          send(ws, { type: "error", reason: "room-full" });
          return;
        }
        ws.links.add(other.id);
        other.links.add(id);
        send(other, { type: "linked", peer: id });
        send(ws, { type: "linked", peer: other.id });
        return;
      }
      if (!other || !ws.links.has(other.id)) return;
      if (msg.type === "data")
        send(other, { type: "data", peer: id, data: msg.data });
      if (msg.type === "drop") removeLink(ws, other);
    });
    ws.on("close", () => {
      players.delete(id);
      for (const remote of ws.links) removeLink(ws, players.get(remote));
    });
    ws.on("error", () => ws.terminate());
  });
  const heartbeat = setInterval(() => {
    for (const ws of players.values()) {
      if (!ws.alive) {
        ws.terminate();
        continue;
      }
      ws.alive = false;
      ws.ping();
    }
  }, 25000);
  server.on("close", () => clearInterval(heartbeat));
}
