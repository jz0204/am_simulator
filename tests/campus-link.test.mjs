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

test("switching to WebRTC delivers pending race commands once", (t) => {
  const a = new Events(), b = new Events();
  a.close = b.close = () => {};
  a.send = data => b.emit("data",data);
  b.send = data => a.emit("data",data);
  const sender = new CampusLink(a,"0".repeat(32),0);
  const receiver = new CampusLink(b,"0".repeat(32),1);
  t.after(()=>{sender.close();receiver.close();});
  sender.ready();
  sender.send({type:"race-action",action:"invite"});
  sender.send({type:"race-action",action:"accept"});
  receiver.received = 1;
  const received = [];
  receiver.on("data", d=>received.push(d.action));
  a.emit("open");
  assert.deepEqual(received,["accept"]);
});
