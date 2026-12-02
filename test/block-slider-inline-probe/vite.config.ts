import { createProbeViteConfig } from "../browser-probe/vite-config.ts";

export default createProbeViteConfig(import.meta.url, { tokenStyles: true });
