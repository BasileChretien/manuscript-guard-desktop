import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { codeMirrorRepair } from "./scripts/codemirror-repair.ts";

export default defineConfig({
  plugins: [react(), codeMirrorRepair()],
  // Tauri waits for this address (src-tauri/tauri.conf.json), so another port is no use.
  server: { host: "127.0.0.1", port: 1420, strictPort: true },
  clearScreen: false,
  // WebView2 is kept up to date by Windows.
  build: { target: "chrome130" },
});
