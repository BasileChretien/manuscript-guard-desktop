// Serves the editor's own page as the app's window would: built as the app is, and under the app's
// content policy.

import { createServer } from "node:http";
import { extname, join } from "node:path";
import { build } from "vite";
import { codeMirrorRepair } from "../../scripts/codemirror-repair.ts";
import tauri from "../../src-tauri/tauri.conf.json" with { type: "json" };

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
};
const POLICY = Object.entries(tauri.app.security.csp)
  .map(([what, where]) => `${what} ${where}`)
  .join("; ");

export interface Served {
  /** Where the page is. */
  address: string;
  close: () => void;
}

/** On this port, or on any that is free. */
export async function serveEditor(port = 0): Promise<Served> {
  const files = await built();
  const server = createServer(({ url = "/" }, answer) => {
    const path = new URL(url, "http://localhost").pathname.slice(1) || "page.html";
    const file = files.get(path);
    answer.writeHead(file === undefined ? 404 : 200, {
      "content-type": TYPES[extname(path)] ?? "text/plain",
      "content-security-policy": POLICY,
    });
    answer.end(file);
  });
  await new Promise<void>((listening, failed) => {
    server.once("error", failed).listen(port, "127.0.0.1", listening);
  });
  const at = server.address();
  if (at === null || typeof at === "string") throw new Error("the page has no port");
  return { address: `http://127.0.0.1:${at.port}/`, close: () => server.close() };
}

async function built(): Promise<Map<string, string | Uint8Array>> {
  const root = join(import.meta.dirname, "../editor");
  const made = await build({
    root,
    configFile: false,
    logLevel: "warn",
    plugins: [codeMirrorRepair()],
    build: {
      write: false,
      target: "chrome130",
      chunkSizeWarningLimit: 2000,
      rollupOptions: { input: join(root, "page.html") },
    },
  });
  const outputs = [made].flat().flatMap((one) => ("output" in one ? one.output : []));
  return new Map(
    outputs.map((one) => [one.fileName, one.type === "chunk" ? one.code : one.source]),
  );
}
