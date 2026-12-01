import { asset } from "./assets.js";
import { bounds } from "./world.js";

// A navigable orthophoto keeps the campus accessible on devices without WebGL 2.
export class AerialMap {
  constructor(oldCanvas, onState) {
    this.flat = true;
    this.walking = false;
    this.onState = onState;
    this.keys = new Set();
    this.stick = {};
    this.canvas = oldCanvas.cloneNode(false);
    oldCanvas.replaceWith(this.canvas);
    this.canvas.setAttribute(
      "aria-label",
      "Aerial campus map. Drag or use W A S D to pan. Use plus and minus to zoom.",
    );
    this.ctx = this.canvas.getContext("2d");
    this.area = new Image();
    this.area.onload = () => this.draw();
    this.area.src = asset("/data/area-aerial.webp");
    this.image = new Image();
    this.image.onload = () => this.draw();
    this.image.src = asset("/data/campus-aerial.webp");
    let drag = null;
    this.canvas.onpointerdown = (e) => {
      drag = [e.clientX, e.clientY];
      this.canvas.setPointerCapture(e.pointerId);
      this.canvas.focus();
    };
    this.canvas.onpointermove = (e) => {
      if (!drag) return;
      this.x -= (e.clientX - drag[0]) / this.scale;
      this.z -= (e.clientY - drag[1]) / this.scale;
      drag = [e.clientX, e.clientY];
      this.draw();
    };
    this.canvas.onpointerup = this.canvas.onpointercancel = () => (drag = null);
    this.canvas.onwheel = (e) => {
      e.preventDefault();
      this.zoom(Math.exp(e.deltaY * 0.0015));
    };
    this.canvas.addEventListener("wheel", (e) => e.preventDefault(), {
      passive: false,
    });
    this.resize = new ResizeObserver(() => this.draw());
    this.resize.observe(this.canvas);
  }
  visit(p) {
    this.x = p.x;
    this.z = p.z;
    this.span = Math.max(430, p.orbit[0] * 1.9);
    this.draw();
  }
  zoom(f) {
    this.span = Math.max(90, Math.min(9000, this.span * f));
    this.draw();
  }
  clearInput() {
    this.keys.clear();
  }
  north() {
    this.draw();
  }
  start() {
    let last = 0;
    const loop = (t) => {
      requestAnimationFrame(loop);
      const d = Math.min(t - last, 80) / 1000;
      last = t;
      if (this.keys.size) {
        const speed = this.span * d * 0.49,
          k = this.keys;
        this.x += speed * (k.has("d") - k.has("a"));
        this.z += speed * (k.has("s") - k.has("w"));
        this.draw();
      }
    };
    requestAnimationFrame(loop);
  }
  project(x, y, z) {
    return {
      x: (x - this.x) * this.scale + this.canvas.clientWidth / 2,
      y: (z - this.z) * this.scale + this.canvas.clientHeight / 2,
      visible: true,
    };
  }
  draw() {
    if (!this.span || !this.image.naturalWidth || !this.canvas.clientWidth)
      return;
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight,
      r = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = w * r;
    this.canvas.height = h * r;
    this.ctx.setTransform(r, 0, 0, r, 0, 0);
    this.scale = w / this.span;
    this.x = Math.max(bounds.west, Math.min(bounds.east, this.x));
    this.z = Math.max(bounds.north, Math.min(bounds.south, this.z));
    const b = this.project(-1600, 0, -1600);
    this.ctx.fillStyle = "#78856c";
    this.ctx.fillRect(0, 0, w, h);
    if (this.area.naturalWidth) {
      const a = this.project(bounds.west, 0, bounds.north);
      this.ctx.drawImage(
        this.area,
        a.x,
        a.y,
        6400 * this.scale,
        8800 * this.scale,
      );
    }
    this.ctx.drawImage(
      this.image,
      b.x,
      b.y,
      3200 * this.scale,
      3200 * this.scale,
    );
    this.onState({
      x: this.x,
      z: this.z,
      focusX: this.x,
      focusZ: this.z,
      bearing: 0,
      walking: false,
      alt: 0,
    });
  }
}
