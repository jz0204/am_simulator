import express from "express";
import { attachRooms } from "./room-server.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const dist = fileURLToPath(new URL("../dist/", import.meta.url)),
  app = express(),
  server = createServer(app);
attachRooms(server);
app.get(["/", "/index.html"], async (_req, res, next) => {
  try {
    const html = await readFile(dist + "index.html", "utf8");
    res
      .type("html")
      .send(
        html.replace(
          "</head>",
          '<meta name="campus-relay" content="/campus-rooms"></head>',
        ),
      );
  } catch (e) {
    next(e);
  }
});
app.use(express.static(dist));
server.listen(Number(process.env.PORT || 3000), "0.0.0.0", () =>
  console.log(
    "Serving campus and multiplayer rooms on port",
    server.address().port,
  ),
);
