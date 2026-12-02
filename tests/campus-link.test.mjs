import { test } from "node:test";
import assert from "node:assert/strict";
import { CampusLink } from "../src/campus-link.js";
import { Events } from "../src/room-relay.js";

test("HTTPS link keeps the latest pose and delivers each bell once across repeated polls", async (t) => {
  const mailbox = [];
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    const { side, frame } = JSON.parse(options.body);
    mailbox[side] = frame;
    return { ok: true, json: async () => ({ frame: mailbox[1 - side] }) };
  });
  function pair(side) {
    const channel = new Events();
    channel.close = () => {};
    const link = new CampusLink(channel, "0".repeat(32), side);
    clearTimeout(link.timer);
    t.after(() => link.close());
    return link;
  }
  const host = pair(0), guest = pair(1), heard = [];
  host.on("data", (data) => heard.push(data));
  async function exchange(link) {
    await link.poll();
    clearTimeout(link.timer);
  }
  await exchange(host);
  await exchange(guest);
  assert.ok(guest.open);
  guest.send({ pose: [0, 0, 0, 1] });
  guest.send({ pose: [4, 0, 0, 1] });
  guest.send({ type: "bell" });
  await exchange(guest);
  await exchange(host);
  await exchange(host);
  await exchange(guest);
  await exchange(host);
  assert.ok(host.open);
  assert.ok(heard.filter(d => d.pose).every(d => d.pose[0] === 4));
  assert.equal(heard.filter(d => d.type === "bell").length, 1);
  assert.equal(guest.events.length, 0);
});
