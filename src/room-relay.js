// Room links share the same send / data / close interface as WebRTC channels.
export class Events extends EventTarget {
  on(name, fn) {
    this.addEventListener(name, (e) => fn(e.detail));
  }
  emit(name, detail) {
    this.dispatchEvent(new CustomEvent(name, { detail }));
  }
}
class RoomLink extends Events {
  constructor(relay, peer) {
    super();
    this.relay = relay;
    this.peer = peer;
    this.open = false;
  }
  get bufferSize() {
    return this.relay.socket.bufferedAmount > 65536 ? 2 : 0;
  }
  send(data) {
    if (this.open) this.relay.send({ type: "data", to: this.peer, data });
  }
  close() {
    this.relay.send({ type: "drop", to: this.peer });
    this.relay.drop(this.peer);
  }
}
export class RoomRelay extends Events {
  constructor(id, endpoint) {
    super();
    this.links = new Map();
    this.id = id;
    const url = new URL(endpoint, location.href);
    if (url.protocol === "http:") url.protocol = "ws:";
    if (url.protocol === "https:") url.protocol = "wss:";
    url.searchParams.set("id", id);
    const ws = (this.socket = new WebSocket(url));
    ws.onmessage = (e) => {
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (msg.type === "ready") {
        this.emit("open", id);
        return;
      }
      if (msg.type === "error") {
        this.emit("error", { type: msg.reason });
        return;
      }
      if (msg.type === "linked") {
        let link = this.links.get(msg.peer);
        if (!link) {
          link = new RoomLink(this, msg.peer);
          this.links.set(msg.peer, link);
          this.emit("connection", link);
        }
        link.open = true;
        link.emit("open");
        return;
      }
      if (msg.type === "data") this.links.get(msg.peer)?.emit("data", msg.data);
      if (msg.type === "dropped") this.drop(msg.peer);
    };
    ws.onerror = () => this.emit("error", { type: "network" });
    ws.onclose = () => {
      for (const id of this.links.keys()) this.drop(id);
      this.emit("close");
    };
  }
  send(msg) {
    if (this.socket.readyState === WebSocket.OPEN)
      this.socket.send(JSON.stringify(msg));
  }
  connect(id) {
    const link = new RoomLink(this, id);
    this.links.set(id, link);
    this.send({ type: "join", to: id });
    return link;
  }
  drop(id) {
    const link = this.links.get(id);
    if (link) {
      this.links.delete(id);
      link.open = false;
      link.emit("close");
    }
  }
  destroy() {
    this.destroyed = true;
    this.socket.close();
  }
}
