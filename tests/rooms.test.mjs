import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { WebSocket } from "ws";
import { attachRooms } from "../scripts/room-server.mjs";

test("room relay delivers a guest's pose to its host and reports host departure", async (t) => {
  const server = createServer(),
    clients = [];
  attachRooms(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    for (const c of clients) c.terminate();
    await new Promise((r) => server.close(r));
  });
  const domain = "127.0.0.1:" + server.address().port,
    hostId = "aggieland-v2-ABCDEFGH",
    guestId = "aggieland-v2-guest-ABCDEFGH";
  const next = async (c) => JSON.parse((await once(c, "message"))[0]);
  async function connect(id) {
    const client = new WebSocket("ws://" + domain + "/campus-rooms?id=" + id, {
      origin: "http://" + domain,
    });
    clients.push(client);
    assert.deepEqual(await next(client), { type: "ready" });
    return client;
  }
  const host = await connect(hostId),
    guest = await connect(guestId);
  const joined = Promise.all([next(host), next(guest)]);
  guest.send(JSON.stringify({ type: "join", to: hostId }));
  assert.deepEqual(await joined, [
    { type: "linked", peer: guestId },
    { type: "linked", peer: hostId },
  ]);
  const pose = { pose: [15, -40, 0.25, 1] },
    received = next(host);
  guest.send(JSON.stringify({ type: "data", to: hostId, data: pose }));
  assert.deepEqual(await received, { type: "data", peer: guestId, data: pose });
  const ended = next(guest);
  host.close();
  assert.deepEqual(await ended, { type: "dropped", peer: hostId });
});
