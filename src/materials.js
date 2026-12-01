import * as T from "three";

export function random(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export function painted(width, height, draw, repeat = false) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d"), width, height);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = matchMedia("(pointer:coarse)").matches ? 4 : 8;
  if (repeat) texture.wrapS = texture.wrapT = T.RepeatWrapping;
  return texture;
}
export function facade(style) {
  const palettes = {
    brick: ["#ad846b", "#754f40", "#cfb99c"],
    stone: ["#c9baa2", "#a69883", "#d8cbb4"],
    glass: ["#a6aaa6", "#7e8581", "#d2d0c3"],
    garage: ["#c4bdb0", "#918d83", "#d7d1c4"],
    small: ["#c0b3a0", "#9e8874", "#e0d2bf"],
  };
  const [base, mortar, trim] = palettes[style];
  const texture = painted(
    512,
    256,
    (ctx, w, h) => {
      const rng = random(592);
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      if (style === "brick" || style === "small") {
        ctx.fillStyle = mortar;
        ctx.fillRect(0, 0, w, h);
        for (let r = 0; r < 32; r++)
          for (let c = -1; c < 16; c++) {
            const x = c * 34 + (r % 2) * 17;
            ctx.fillStyle = base;
            ctx.fillRect(x, r * 8, 33, 7.3);
            ctx.fillStyle = "rgba(53,39,29," + rng() * 0.16 + ")";
            ctx.fillRect(x, r * 8, 33, 7.3);
          }
      } else {
        ctx.strokeStyle = mortar;
        ctx.lineWidth = 1;
        for (let j = 0; j < h; j += 32) {
          ctx.beginPath();
          ctx.moveTo(0, j);
          ctx.lineTo(w, j);
          ctx.stroke();
          for (let i = j % 64 ? 32 : 0; i < w; i += 86) {
            ctx.beginPath();
            ctx.moveTo(i, j);
            ctx.lineTo(i, j + 32);
            ctx.stroke();
          }
        }
      }
      const count = style === "glass" ? 6 : 4;
      for (let j = 0; j < count; j++) {
        const bay = w / count;
        const ww =
          style === "glass"
            ? bay - 5
            : style === "garage"
              ? bay - 12
              : bay * 0.61;
        const left = j * bay + (bay - ww) / 2;
        const top = style === "garage" ? 46 : 38;
        const hh = style === "garage" ? 131 : 149;
        ctx.fillStyle = trim;
        ctx.fillRect(left - 4, top - 5, ww + 8, hh + 12);
        ctx.fillStyle = "#484842";
        ctx.fillRect(left, top, ww, hh);
        const g = ctx.createLinearGradient(0, top, 0, top + hh);
        if (style === "garage") {
          g.addColorStop(0, "#383c38");
          g.addColorStop(1, "#66685e");
        } else {
          g.addColorStop(0, "#71858b");
          g.addColorStop(0.43, "#889999");
          g.addColorStop(0.46, "#6c7f80");
          g.addColorStop(1, "#4a5552");
        }
        ctx.fillStyle = g;
        ctx.fillRect(left + 4, top + 5, ww - 8, hh - 10);
        if (style !== "garage") {
          ctx.fillStyle = "#c7c5b4";
          ctx.fillRect(left + ww * 0.5 - 1.6, top, 3.2, hh);
          ctx.fillRect(left, top + hh * 0.34, ww, 3);
          if (j % 3 === 1) {
            ctx.fillStyle = "#b0aea0";
            ctx.fillRect(left + 3, top + 4, ww - 6, hh * 0.23);
          }
        } else {
          ctx.fillStyle = "#807c70";
          ctx.fillRect(left, top + hh * 0.64, ww, 5);
        }
        ctx.fillStyle = "#44433745";
        ctx.fillRect(left - 4, top + hh + 7, ww + 8, 5);
      }
      ctx.fillStyle = trim;
      ctx.fillRect(0, 0, w, 5);
      ctx.fillStyle = mortar;
      ctx.fillRect(0, 6, w, 3);
      for (let n = 0; n < 5500; n++) {
        ctx.fillStyle = rng() > 0.5 ? "#fff1" : "#0001";
        ctx.fillRect(rng() * w, rng() * h, 1, 1);
      }
    },
    true,
  );
  return new T.MeshLambertMaterial({ map: texture, side: T.DoubleSide });
}
export function signage(
  text,
  bg = "#612938",
  fg = "#faf1dc",
  width = 1024,
  height = 128,
) {
  return painted(width, height, (c, w, h) => {
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);
    c.fillStyle = fg;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "bold " + Math.round(h * 0.68) + "px Georgia";
    c.fillText(text, w / 2, h * 0.55, w * 0.93);
  });
}
export function fieldTexture() {
  return painted(1024, 2048, (c, w, h) => {
    const rng = random(12),
      fieldX = 74,
      fieldW = w - 148,
      top = 80,
      full = h - 160,
      yard = full / 120;
    c.fillStyle = "#4d7441";
    c.fillRect(0, 0, w, h);
    for (let k = 0; k < 24; k++) {
      c.fillStyle = k % 2 ? "#537c47" : "#5e874d";
      c.fillRect(fieldX, top + k * yard * 5, fieldW, yard * 5 + 0.5);
    }
    c.fillStyle = "#682e3b";
    c.fillRect(fieldX, top, fieldW, 10 * yard);
    c.fillRect(fieldX, top + 110 * yard, fieldW, 10 * yard);
    c.fillStyle = "#faf5de";
    c.strokeStyle = "#f5f2e3";
    c.lineWidth = 5;
    c.strokeRect(fieldX, top, fieldW, full);
    function endzone(y, rot, text) {
      c.save();
      c.translate(w / 2, y);
      c.rotate(rot);
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.font = "bold 113px Georgia";
      c.fillText(text, 0, 4, fieldW * 0.87);
      c.restore();
    }
    endzone(top + yard * 5, Math.PI, "TEXAS A&M");
    endzone(top + yard * 115, 0, "AGGIES");
    for (let n = 10; n <= 110; n++) {
      const y = top + n * yard;
      if (n % 5 === 0) c.fillRect(fieldX, y - 1.7, fieldW, 3.4);
      else
        for (const x of [
          fieldX + 7,
          fieldX + fieldW * 0.38,
          fieldX + fieldW * 0.62,
          fieldX + fieldW - 18,
        ])
          c.fillRect(x, y - 1.3, 12, 2.6);
      if (n % 10 === 0 && n > 10 && n < 110) {
        for (const sign of [-1, 1]) {
          c.save();
          c.translate(w / 2 + sign * fieldW * 0.32, y);
          c.rotate((sign * Math.PI) / 2);
          c.font = "bold 39px Georgia";
          c.textAlign = "center";
          c.fillText(String(50 - Math.abs(60 - n)), 0, 12);
          c.restore();
        }
      }
    }
    c.save();
    c.translate(w / 2, h / 2);
    c.rotate(-Math.PI / 2);
    c.textAlign = "center";
    c.textBaseline = "middle";
    for (const [s, x, y, size] of [
      ["A", -68, 20, 103],
      ["M", 67, 20, 103],
      ["T", 0, -7, 172],
    ]) {
      c.font = "bold " + size + "px Georgia";
      c.lineWidth = 7;
      c.strokeStyle = "#fff5e2";
      c.strokeText(s, x, y);
      c.fillStyle = "#662d3b";
      c.fillText(s, x, y);
    }
    c.restore();
    for (let i = 0; i < 85000; i++) {
      c.fillStyle = rng() > 0.5 ? "#e7f6ba18" : "#21391d20";
      c.fillRect(rng() * w, rng() * h, 1, 2);
    }
  });
}
