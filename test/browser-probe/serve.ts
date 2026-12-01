/**
 * Dev-server child for the browser probes; `server.ts` spawns it.
 *
 * It binds port 0, so concurrent probes never collide, and reports the port it
 * was given over IPC, so a probe only ever talks to its own server. It exits
 * when the probe goes away, even when the probe was killed.
 *
 *   bun serve.ts <vite entry> <config file> <cache dir> <log level>
 */
import { rmSync } from "node:fs";
import type { createServer as viteCreateServer } from "vite";

const [viteEntry, configFile, cacheDir, logLevel] = process.argv.slice(2);
if (
  !viteEntry ||
  !configFile ||
  !cacheDir ||
  (logLevel !== "info" && logLevel !== "error") ||
  !process.send
) {
  throw new Error("serve.ts is spawned by test/browser-probe/server.ts");
}

process.on("exit", () => rmSync(cacheDir, { recursive: true, force: true }));
process.on("disconnect", () => process.exit(0));

function isViteModule(value: unknown): value is { createServer: typeof viteCreateServer } {
  return (
    typeof value === "object" &&
    value !== null &&
    "createServer" in value &&
    typeof value.createServer === "function"
  );
}

const vite: unknown = await import(viteEntry);
if (!isViteModule(vite)) {
  throw new Error(`Vite entry ${viteEntry} does not export createServer`);
}
const { createServer } = vite;
const server = await createServer({
  configFile,
  // A private optimizer cache: two servers sharing one rewrite each other's deps.
  cacheDir,
  logLevel,
  server: { host: "127.0.0.1", port: 0, strictPort: true },
});
await server.listen();
const address = server.httpServer?.address();
if (!address || typeof address === "string") {
  throw new Error("Browser probe server has no TCP listener");
}
const { port } = address;
process.send({ url: `http://127.0.0.1:${port}` });
