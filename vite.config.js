import { defineConfig } from "vite";
import { attachRooms } from "./scripts/room-server.mjs";
export default defineConfig({
  plugins: [
    {
      name: "campus-development-rooms",
      apply: "serve",
      configureServer(server) {
        if (server.httpServer) attachRooms(server.httpServer);
      },
      transformIndexHtml() {
        return [
          {
            tag: "meta",
            attrs: { name: "campus-relay", content: "/campus-rooms" },
            injectTo: "head",
          },
        ];
      },
    },
  ],
});
