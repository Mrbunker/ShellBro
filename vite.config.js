import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    include: [
      "react",
      "react-dom",
      "react-dom/client",
      "@ui-sdk/react/button",
      "@ui-sdk/react/input",
      "@ui-sdk/react/select",
      "@ui-sdk/react/dialog",
      "@ui-sdk/react/file-input",
      "@ui-sdk/react/avatar",
      "@ui-sdk/react/textarea",
      "@ui-sdk/react/radio",
    ],
  },
  server: {
    watch: {
      usePolling: true,
      interval: 150,
      ignored: ["**/src-tauri/**", "**/artifacts/**"],
    },
  },
  build: {
    target: "es2022",
    rollupOptions: {
      input: {
        shell: fileURLToPath(new URL("./index.html", import.meta.url)),
        start: fileURLToPath(new URL("./start.html", import.meta.url)),
      },
    },
  },
});
