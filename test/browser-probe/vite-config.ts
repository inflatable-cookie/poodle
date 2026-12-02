/**
 * The Vite config every browser-probe fixture shares. A fixture's
 * `vite.config.ts` passes its own `import.meta.url`, so the fixture is served
 * from its own directory and Poodle's core package resolves to source.
 *
 *   export default createProbeViteConfig(import.meta.url, { tokenStyles: true });
 *
 * The factory lives here rather than beside each fixture so the aliases are
 * written once. Its paths are relative to this file, which sits at the same
 * depth as every fixture directory.
 */
import { fileURLToPath } from "node:url";

import { svelte } from "@sveltejs/vite-plugin-svelte";

export type ProbeAlias = { find: string | RegExp; replacement: string };

export type ProbeViteOptions = {
  /** Also alias the generated token stylesheet, for fixtures that import it. */
  tokenStyles?: boolean;
  /**
   * Fixture-owned packages, resolved after the core aliases. Poodle declares
   * no grammar or other app dependency, so a fixture names its own here.
   */
  aliases?: ReadonlyArray<ProbeAlias>;
};

const CORE_INDEX = fileURLToPath(new URL("../../packages/core/src/index.ts", import.meta.url));
const CORE_INTERNAL = fileURLToPath(
  new URL("../../packages/core/src/internal.ts", import.meta.url),
);
const CORE_STYLES = fileURLToPath(new URL("../../packages/core/src/styles", import.meta.url));
const TOKENS_CSS = fileURLToPath(
  new URL("../../packages/core/src/tokens/generated/css/poodle-tokens.css", import.meta.url),
);

export function createProbeViteConfig(probeUrl: string, options: ProbeViteOptions = {}) {
  const alias: Array<ProbeAlias> = [];
  if (options.tokenStyles) {
    alias.push({
      find: "@inflatable-cookie/poodle-core/tokens/styles.css",
      replacement: TOKENS_CSS,
    });
  }
  // Exact-match for the package root: the component packages resolve their own
  // sub-path imports (`/icons`, `/tokens`) through workspace links, and a prefix
  // alias here would shadow them with a path that has no exports map.
  alias.push(
    { find: "@inflatable-cookie/poodle-core/styles", replacement: CORE_STYLES },
    { find: /^@inflatable-cookie\/poodle-core$/, replacement: CORE_INDEX },
    { find: /^@inflatable-cookie\/poodle-core\/internal$/, replacement: CORE_INTERNAL },
    ...(options.aliases ?? []),
  );

  return {
    root: fileURLToPath(new URL(".", probeUrl)),
    plugins: [svelte()],
    // The fixtures mount React as well as Svelte, and esbuild's automatic JSX
    // runtime is the whole requirement: no fixture hot-reloads.
    esbuild: { jsx: "automatic" as const },
    resolve: { alias },
    server: {
      host: "127.0.0.1",
      strictPort: true,
    },
  };
}
