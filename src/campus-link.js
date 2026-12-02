import { Events } from "./room-relay.js";

// Both ends get the same private mailbox key in the original WebRTC offer.
export class CampusLink extends Events {
  constructor(channel, key, side) {
    super();
    this.channel = channel;
    this.peer = channel.peer;
    this.key = key;
    this.side = side;
    this.events = [];
    this.sequence = this.tick = this.seen = this.received = 0;
    this.lastReply = performance.now();
    this.timer = setTimeout(() => this.poll(), 3000);
    channel.on("open", () => {
      if (this.dead) return;
      this.direct = true;
      if (this.snapshot) channel.send(this.snapshot);
      for (const [id, event] of this.events) {
        if (event.type === "race-action" || event.type === "race-event") channel.send({type:"mailbox-replay", id, event});
      }
      this.events.length = 0;
      this.ready();
    });
    channel.on("data", data => {
      if (this.dead) return;
      if (data?.type === "mailbox-replay") {
        if (!Number.isSafeInteger(data.id) || data.id <= this.received) return;
        this.received = data.id;
        this.emit("data",data.event);
      } else this.emit("data", data);
    });
    const lost = () => {
      if (this.direct && !this.dead) this.close();
    };
    channel.on("close", lost);
    channel.on("error", lost);
  }
  get bufferSize() { return this.direct ? this.channel.bufferSize : 0; }
  ready() {
    if (this.open) return;
    this.open = true;
    this.emit("open");
  }
  send(data) {
    if (!this.open) return;
    if (this.direct) return this.channel.send(data);
    if (data.type === "state" || data.pose) this.snapshot = data;
    else {
      this.events.push([++this.sequence, data]);
      if (this.events.length > 24) this.events.shift();
    }
  }
  async poll() {
    if (this.dead || this.direct) return;
    try {
      const response = await fetch("/api/campus-link", {
        method: "POST", headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(4500),
        body: JSON.stringify({ key: this.key, side: this.side,
          frame: { tick: ++this.tick, snapshot: this.snapshot, events: this.events, ack: this.received } }),
      });
      if (response.ok && !this.dead && !this.direct) {
        const { frame } = await response.json();
        if (this.dead || this.direct) return;
        if (frame && frame.tick > this.seen) {
          this.seen = frame.tick;
          this.lastReply = performance.now();
          this.ready();
          if (frame.snapshot) this.emit("data", frame.snapshot);
          for (const [id, data] of frame.events) {
            if (id > this.received) {
              this.received = id;
              this.emit("data", data);
            }
          }
          this.events = this.events.filter(([id]) => id > frame.ack);
        }
      }
    } catch { /* A dropped request is retried with its unacknowledged events. */ }
    if (this.dead || this.direct) return;
    if (performance.now() - this.lastReply > 15000) this.close();
    else this.timer = setTimeout(() => this.poll(), 600);
  }
  close() {
    if (this.dead) return;
    this.dead = true;
    this.open = false;
    clearTimeout(this.timer);
    this.channel.close();
    this.emit("close");
  }
}
