import { readFile, readdir, writeFile } from "node:fs/promises";
const packages = [
  "three",
  "peerjs",
  "peerjs-js-binarypack",
  "eventemitter3",
  "webrtc-adapter",
  "sdp",
  "@msgpack/msgpack",
  "@vercel/analytics",
];
const notices = [];
for (const pkg of packages) {
  const dir = new URL("../node_modules/" + pkg + "/", import.meta.url);
  const file = (await readdir(dir)).find((f) =>
    /^licen[cs]e(?:\.md|\.txt)?$/i.test(f),
  );
  const info = JSON.parse(await readFile(new URL("package.json", dir), "utf8"));
  notices.push(
    pkg +
      " " +
      info.version +
      "\n" +
      (await readFile(new URL(file, dir), "utf8")),
  );
}
await writeFile(
  new URL("../dist/library-license.txt", import.meta.url),
  notices.join("\n\n"),
);
