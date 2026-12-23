import { readFile, readdir, writeFile } from "node:fs/promises";
import { join, extname } from "node:path/posix";

const dist = new URL("../dist/", import.meta.url);
const types = {
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".bin": "application/octet-stream",
  ".json": "application/json",
  ".gz": "application/gzip",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".txt": "text/plain",
};
let html = await readFile(new URL("play.html", dist), "utf8");
const files = {};
const notices = [];
async function collect(dir) {
  for (const entry of await readdir(new URL(dir || ".", dist), {
    withFileTypes: true,
  })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!["assets", "intro", "data/photography/compact"].includes(path)) await collect(path);
    } else if (types[extname(path)]) {
      const bytes = await readFile(new URL(path, dist));
      if (path.endsWith("-license.txt") || path.endsWith("sources.txt"))
        notices.push(bytes.toString("utf8"));
      files["/" + path] =
        "data:" + types[extname(path)] + ";base64," + bytes.toString("base64");
    }
  }
}
await collect("");
const scriptTag = html.match(
  /<script\b[^>]*type="module"[^>]*src="([^"]+)"[^>]*><\/script>/,
);
const styleTag = html.match(
  /<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/,
);
if (!scriptTag || !styleTag)
  throw Error("Expected a compiled JS and CSS entry in dist/play.html");
const [js, css, license] = await Promise.all([
  readFile(new URL(scriptTag[1].replace(/^\.?\//, ""), dist), "utf8"),
  readFile(new URL(styleTag[1].replace(/^\.?\//, ""), dist), "utf8"),
  readFile(new URL("../node_modules/three/LICENSE", import.meta.url), "utf8"),
]);
function inlineAssets(text) {
  return text.replace(
    /(?:\.\.?\/|\/)(?:(?:fonts|data|places)\/[\w.\-]+|mark\.svg)/g,
    (path) => files[path.replace(/^(?:\.\.?\/|\/)/, "/")] ?? path,
  );
}
html = html
  .replace(scriptTag[0], "")
  .replace(styleTag[0], () => "<style>" + inlineAssets(css) + "</style>");
html = html.replace(/<link[^>]+rel="preload"[^>]+>/g, "");
html = inlineAssets(html);
const embedded =
  "<script>window.__AGGIELAND_FILES__=" + JSON.stringify(files) + "</script>";
const bundle =
  '<script type="module">' +
  js.replace(/<\/script/gi, "<\\/script") +
  "</script>";
const legal =
  '<script type="text/plain" id="asset-notices">' +
  [...notices, license].join("\n\n") +
  "</script>";
html = html.replace("</body>", () => embedded + bundle + legal + "</body>");
await writeFile(new URL("aggieland.html", dist), html);
console.log("Standalone simulator saved to dist/aggieland.html");
