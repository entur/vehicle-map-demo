import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // yggdrasil's siri-vm-replay, for `?replay=` links: set
      // "vehicle-replay-subscriptions-endpoint" in public/bootstrap.json to
      // "/replay/subscriptions". REPLAY_URL is where it runs; by default a
      // port-forward to the one in dev (README, "Replaying a past day").
      "/replay": {
        target: process.env.REPLAY_URL ?? "http://localhost:4010",
        ws: true,
        rewrite: (path) => path.replace(/^\/replay/, ""),
      },
    },
  },
});
