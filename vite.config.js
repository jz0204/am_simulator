import { defineConfig } from "vite";
import { attachRooms } from "./scripts/room-server.mjs";
export default defineConfig({
  build: {
    // The project page and the simulator share no code, so each stays one script.
    modulePreload: { polyfill: false },
    rollupOptions: { input: { index: "index.html", play: "play.html" } },
  },
  define: { "import.meta.env.VERCEL_HOSTED": process.env.VERCEL === "1" },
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
    {
      // The simulator loads this from its own script.
      name: "project-page-analytics",
      apply: "build",
      transformIndexHtml(_html, { path }) {
        if (process.env.VERCEL !== "1" || path !== "/index.html") return;
        return [
          {
            tag: "script",
            attrs: { defer: true, src: "/_vercel/insights/script.js" },
            injectTo: "head",
          },
        ];
      },
    },
  ],
});
