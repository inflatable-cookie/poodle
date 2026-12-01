import cloudflare from "@cloudflare/oxlint-config";
import { defineConfig } from "oxlint";

export default defineConfig({
  ...cloudflare,
  ignorePatterns: [
    ...(cloudflare.ignorePatterns ?? []),
    // Build outputs
    "**/dist/**",
    "target/**",
    // Generated artifacts owned by byte-exact drift gates (audit:icons, audit:tokens, ir:check, catalogue:check)
    "**/*.generated.ts",
    "**/generated/**",
    "packages/core/src/icons/generated.ts",
    "packages/core/src/icons/icons/**",
    // Token build & stylesheets (out of bounds for level-up; owned by token/style gates)
    "packages/core/src/tokens/**",
    "packages/core/src/styles/**",
    "packages/tokens/**",
    // Documentation and agent skill trees
    "docs/**",
    ".agents/**",
    ".claude/**",
    // Isolated consumer-install test fixtures and private pinned TS6/Svelte toolchain
    "test/package-install/fixture/**",
    "scripts/web-distribution/declaration-tools/**",
  ],
  overrides: [
    ...(cloudflare.overrides ?? []),
    {
      // CLI scripts and test harnesses legitimately write to stdout/stderr.
      files: ["scripts/**/*.ts", "test/**/*.{ts,tsx}"],
      rules: {
        "no-console": "off",
      },
    },
    {
      // Svelte 5 runes are compiler-injected globals in .svelte and .svelte.ts modules
      // (including Svelte test harnesses under test/).
      files: ["**/*.{svelte,svelte.ts}"],
      globals: {
        $bindable: "readonly",
        $derived: "readonly",
        $effect: "readonly",
        $host: "readonly",
        $inspect: "readonly",
        $props: "readonly",
        $state: "readonly",
      },
    },
  ],
});
