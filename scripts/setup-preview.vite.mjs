// Dev server config for the setup preview only. It keeps Vite from watching
// build output, which can be locked while the app is being packaged.
import { defineConfig } from "vite";

export default defineConfig({
  root: new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"),
  base: "./",
  server: {
    port: 5199,
    strictPort: true,
    watch: {
      ignored: [
        "**/release/**",
        "**/dist/**",
        "**/test-results/**",
        "**/.impeccable/**",
        "**/node_modules/**",
      ],
    },
  },
});
