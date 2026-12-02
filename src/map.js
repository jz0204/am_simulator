import { places } from "./places.js";
import { bounds, inWorld } from "./world.js";

export class CampusMap {
  constructor(data) {
    this.data = data;
  }
  prepare() {
    const data = this.data;
    const size = matchMedia("(pointer:coarse)").matches ? 1600 : 2200;
    this.canvas = document.createElement("canvas");
    this.canvas.width = size;
    this.canvas.height = Math.round((size * 8800) / 6400);
    const ctx = this.canvas.getContext("2d"),
      s = size / 6400;
    ctx.setTransform(s, 0, 0, s, -bounds.west * s, -bounds.north * s);
    ctx.fillStyle = "#343b34";
    ctx.fillRect(bounds.west, bounds.north, 6400, 8800);
    function path(r, close = false) {
      if (!r.length) return;
      ctx.moveTo(r[0][0], r[0][1]);
      for (let i = 1; i < r.length; i++) ctx.lineTo(r[i][0], r[i][1]);
      if (close) ctx.closePath();
    }
    for (const ring of data.boundary) {
      ctx.beginPath();
      path(ring, true);
      ctx.fillStyle = "#414a3e";
      ctx.fill();
      ctx.strokeStyle = "#b4aa8260";
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    data.land.forEach(([type, r]) => {
      ctx.beginPath();
      path(r, true);
      ctx.fillStyle = type ? "#475343" : "#455e64";
      ctx.fill();
    });
    for (const b of data.buildings) {
      ctx.beginPath();
      b.r.forEach((r) => path(r, true));
      ctx.fillStyle = "#65665a";
      ctx.fill("evenodd");
      ctx.strokeStyle = "#30342e";
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    for (let kind = 0; kind < 5; kind++) {
      ctx.beginPath();
      data.roads.forEach(([t, r]) => {
        if (t === kind) path(r);
      });
      ctx.strokeStyle = ["#626b56", "#747569", "#838276", "#aba48f", "#c0b29b"][
        kind
      ];
      ctx.lineWidth = [1.35, 3, 4, 7, 10][kind];
      ctx.lineJoin = "round";
      ctx.stroke();
    }
  }
  draw(canvas, cx, cz, span, state, large = false) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    if (!this.canvas) this.prepare();
    const ratio = Math.min(window.devicePixelRatio || 1, 2),
      w = Math.round(rect.width * ratio),
      h = Math.round(rect.height * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext("2d");
    const scale = w / span,
      factor = this.canvas.width / 6400;
    ctx.fillStyle = "#343b34";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(
      this.canvas,
      (cx - bounds.west - span / 2) * factor,
      (cz - bounds.north - h / scale / 2) * factor,
      span * factor,
      (h / scale) * factor,
      0,
      0,
      w,
      h,
    );
    const px = (x) => (x - cx) * scale + w / 2,
      pz = (z) => (z - cz) * scale + h / 2;
    if (state?.trip?.status === "active") {
      const t = state.trip;
      ctx.beginPath();
      ctx.moveTo(px(state.x), pz(state.z));
      for (const [x, z] of t.guide.points) ctx.lineTo(px(x), pz(z));
      ctx.setLineDash(t.guide.bearingOnly ? [4 * ratio, 4 * ratio] : []);
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#382d22";
      ctx.lineWidth = 5 * ratio;
      ctx.stroke();
      ctx.strokeStyle = "#ffca63";
      ctx.lineWidth = 3 * ratio;
      ctx.stroke();
      ctx.setLineDash([]);
      const [endX, endZ] = t.destination;
      ctx.beginPath();
      ctx.arc(px(endX), pz(endZ), 6 * ratio, 0, 2 * Math.PI);
      ctx.fillStyle = "#326350";
      ctx.fill();
      ctx.strokeStyle = "#9bffe1";
      ctx.lineWidth = 2 * ratio;
      ctx.stroke();
    }
    if (state?.trip?.scooter) {
      const drop = state.trip.scooter;
      ctx.fillStyle = "#ffd050";
      ctx.strokeStyle = "#392a24";
      ctx.lineWidth = 2 * ratio;
      ctx.beginPath();
      ctx.arc(px(drop.x), pz(drop.z), 8 * ratio, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#392a24";
      ctx.font = "bold " + 10 * ratio + "px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("S", px(drop.x), pz(drop.z) + 3.5 * ratio);
    }
    if (large) {
      ctx.font = 9 * ratio + 'px "IBM Plex Mono", monospace';
      ctx.fillStyle = "#d8d6bba8";
      ctx.textAlign = "center";
      for (const [text, x, z] of [
        ["NORTHGATE", -630, -850],
        ["WEST CAMPUS", -840, 590],
        ["EAST CAMPUS", 1060, -100],
      ])
        ctx.fillText(text, px(x), pz(z));
    } else {
      for (const place of places) {
        ctx.beginPath();
        ctx.arc(px(place.x), pz(place.z), 2.2 * ratio, 0, Math.PI * 2);
        ctx.fillStyle = "#e6d4ad";
        ctx.fill();
      }
    }
    if (!state) return;
    if (!large) for (const rider of state.members?.values() || []) {
      const x = px(rider.pose[0]), y = pz(rider.pose[1]);
      if (x < 0 || y < 0 || x > w || y > h) continue;
      ctx.beginPath();
      ctx.arc(x, y, 3.5 * ratio, 0, 2 * Math.PI);
      ctx.fillStyle = "#72e7db";
      ctx.fill();
      ctx.strokeStyle = "#163f43";
      ctx.lineWidth = 1.6 * ratio;
      ctx.stroke();
    }
    const x = px(state.walking ? state.x : state.focusX),
      z = pz(state.walking ? state.z : state.focusZ);
    ctx.save();
    ctx.translate(x, z);
    ctx.rotate((state.bearing * Math.PI) / 180);
    const r = (large ? 7 : 6) * ratio;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.8);
    ctx.lineTo(r, r);
    ctx.lineTo(0, r * 0.65);
    ctx.lineTo(-r, r);
    ctx.closePath();
    ctx.lineWidth = 2 * ratio;
    ctx.strokeStyle = "#482e2b";
    ctx.stroke();
    ctx.fillStyle = "#ffda94";
    ctx.fill();
    ctx.restore();
  }
  mini(canvas, state) {
    const x = state.walking ? state.x : state.focusX,
      z = state.walking ? state.z : state.focusZ;
    this.draw(
      canvas,
      x,
      z,
      state.walking
        ? state.trip?.status === "active"
          ? state.riding
            ? 240
            : 165
          : 640
        : Math.max(960, Math.hypot(state.x - x, state.z - z) * 3.2),
      state,
    );
  }
  riders(layer, members) {
    const view = this.view;
    if (!view) return;
    this.markers ??= new Map();
    for (const [id, marker] of this.markers) {
      if (members?.has(id)) continue;
      marker.remove();
      this.markers.delete(id);
    }
    if (!members?.size) return;
    const w = layer.clientWidth, h = layer.clientHeight;
    for (const {id, name, pose} of members.values()) {
      let marker = this.markers.get(id);
      if (!marker) {
        marker = document.createElement("span");
        marker.className = "rider-marker";
        this.markers.set(id, marker);
        layer.append(marker);
      }
      const x = w/2 + (pose[0]-view.cx)*w/view.span;
      const y = h/2 + (pose[1]-view.cz)*w/view.span;
      marker.hidden = x < 0 || x > w || y < 0 || y > h;
      if (marker.hidden) continue;
      if (marker.textContent !== name) marker.textContent = name;
      marker.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
      marker.classList.toggle("at-right", x > w*.7);
    }
  }
  pointAt(canvas, clientX, clientY) {
    const rect = canvas.getBoundingClientRect(),
      v = this.view;
    if (!v) return null;
    const x =
        v.cx + ((clientX - rect.x - rect.width / 2) * v.span) / rect.width,
      z = v.cz + ((clientY - rect.y - rect.height / 2) * v.span) / rect.width;
    return inWorld(x, z, 3) ? { x, z } : null;
  }
  atlas(canvas, pins, state, selected, onPick, options) {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const { scope, route, selection, buses } = options;
    let cx = 85,
      cz = -65,
      span = Math.max(1970, (2340 * width) / height);
    if (scope === "all") {
      cx = -800;
      cz = 2000;
      span = Math.max(6500, (9000 * width) / height);
    } else if (scope === "near" && state) {
      cx = state.walking ? state.x : state.focusX;
      cz = state.walking ? state.z : state.focusZ;
      span = Math.max(800, (800 * width) / height);
    } else if (route) {
      const pts = route.line.filter(([x, z]) => inWorld(x, z));
      if (pts.length) {
        const xs = pts.map((p) => p[0]),
          zs = pts.map((p) => p[1]),
          x0 = Math.min(...xs),
          x1 = Math.max(...xs),
          z0 = Math.min(...zs),
          z1 = Math.max(...zs);
        cx = (x0 + x1) / 2;
        cz = (z0 + z1) / 2;
        span = Math.max(760, x1 - x0 + 360, ((z1 - z0 + 360) * width) / height);
      }
    } else if (scope === "landmarks") {
      const xs = places.map(p => p.x), zs = places.map(p => p.z);
      const left = Math.min(...xs), right = Math.max(...xs);
      const top = Math.min(...zs), bottom = Math.max(...zs);
      cx = (left + right) / 2;
      cz = (top + bottom) / 2;
      // Reserve screen space for numbered pins around closely spaced sites.
      span = Math.max((right - left) * width / Math.max(1, width - 84),
        (bottom - top) * width / Math.max(1, height - 84));
    }
    this.view = { cx, cz, span };
    this.draw(canvas, cx, cz, span, state, true);
    const project = (x, z) => [
      width / 2 + ((x - cx) * width) / span,
      height / 2 + ((z - cz) * width) / span,
    ];
    const g = canvas.getContext("2d"),
      dpr = canvas.width / width;
    g.save();
    g.scale(dpr, dpr);
    g.lineJoin = "round";
    g.lineCap = "round";
    if (route) {
      g.beginPath();
      route.line.forEach(([x, z], i) => {
        const p = project(x, z);
        if (i) g.lineTo(...p);
        else g.moveTo(...p);
      });
      g.strokeStyle = "#272925";
      g.lineWidth = 5.5;
      g.stroke();
      g.strokeStyle = "#e5bd79";
      g.lineWidth = 2.8;
      g.stroke();
      for (const [name, x, z] of route.stops) {
        const p = project(x, z);
        g.beginPath();
        g.arc(...p, 3, 0, 2 * Math.PI);
        g.fillStyle = "#fff1cb";
        g.fill();
        g.lineWidth = 1;
        g.strokeStyle = "#503b29";
        g.stroke();
      }
      for (const b of buses || [])
        if (b.route === route && inWorld(b.x, b.z)) {
          const [x, z] = project(b.x, b.z);
          g.fillStyle = "#6c303e";
          g.strokeStyle = "#fff4da";
          g.lineWidth = 1.3;
          g.fillRect(x - 10, z - 7, 20, 14);
          g.strokeRect(x - 10, z - 7, 20, 14);
          g.fillStyle = "#fff4da";
          g.font = "bold 9px sans-serif";
          g.textAlign = "center";
          g.fillText(route.number, x, z + 3);
        }
    }
    if (selection) {
      const [x, z] = project(selection.x, selection.z);
      g.beginPath();
      g.arc(x, z, 7, 0, Math.PI * 2);
      g.strokeStyle = "#ffe4a8";
      g.lineWidth = 2;
      g.stroke();
      g.beginPath();
      g.arc(x, z, 2, 0, Math.PI * 2);
      g.fillStyle = "#fff3df";
      g.fill();
    }
    g.restore();
    pins.hidden = Boolean(route);
    document.querySelector(".scale-bar").style.width =
      (500 / span) * width + "px";
    if (route) return;
    pins.replaceChildren();
    const placed = [];
    const ctx = canvas.getContext("2d"),
      ratio = canvas.width / width;
    ctx.save();
    ctx.scale(ratio, ratio);
    places.forEach((p, i) => {
      const b = document.createElement("button");
      b.className = "atlas-pin" + (p === selected ? " current" : "");
      b.textContent = String(i + 1).padStart(2, "0");
      b.title = p.name;
      b.setAttribute("aria-label", "Visit " + p.name);
      b.onclick = () => onPick(i);
      const x = width / 2 + ((p.x - cx) * width) / span,
        y = height / 2 + ((p.z - cz) * width) / span;
      if (x < 0 || x > width || y < 0 || y > height) return;
      let labelX = x, labelY = y;
      // Keep both ends of an alley, or two sights on one plaza, selectable.
      search: for (let ring = 0; ring <= placed.length; ring++) {
        const samples = Math.max(1, ring * 8);
        for (let k = 0; k < samples; k++) {
          const angle = k * Math.PI * 2 / samples;
          const px = Math.max(15, Math.min(width - 15, x + 32 * ring * Math.cos(angle)));
          const py = Math.max(15, Math.min(height - 15, y + 32 * ring * Math.sin(angle)));
          if (placed.every(mark => Math.hypot(px - mark.x, py - mark.y) >= 31)) {
            labelX = px;
            labelY = py;
            break search;
          }
        }
      }
      if (Math.hypot(labelX - x, labelY - y) > 1) {
        ctx.strokeStyle = "#ead6af";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(labelX, labelY);
        ctx.stroke();
        ctx.fillStyle = "#ffe9ba";
        ctx.beginPath();
        ctx.arc(x, y, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
      placed.push({ x: labelX, y: labelY });
      b.style.left = labelX + "px";
      b.style.top = labelY + "px";
      pins.append(b);
    });
    ctx.restore();
    document.querySelector(".scale-bar").style.width =
      (500 / span) * width + "px";
  }
}
