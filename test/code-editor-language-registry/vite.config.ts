import { fileURLToPath } from "node:url";

import { createProbeViteConfig } from "../browser-probe/vite-config.ts";

// The fixture consumer — like the specimen previews — owns its grammar
// packages. Poodle itself declares none, so the fixture resolves the two
// grammars its registry names from the preview app that installs them.
const previewModules = fileURLToPath(
  new URL("../../packages/svelte/preview/node_modules", import.meta.url),
);

export default createProbeViteConfig(import.meta.url, {
  aliases: [
    { find: "@codemirror/lang-json", replacement: `${previewModules}/@codemirror/lang-json` },
    {
      find: "@codemirror/lang-javascript",
      replacement: `${previewModules}/@codemirror/lang-javascript`,
    },
  ],
});
