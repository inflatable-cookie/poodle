import { createProbeViteConfig } from "../browser-probe/vite-config.ts";

// The component fixture mounts the real Svelte and React composites, so the
// page proves what a consumer actually renders rather than a hand-built
// stand-in.
export default createProbeViteConfig(import.meta.url);
