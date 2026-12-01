import { build } from "vite";
import type { PluginOption } from "vite";

export type ViteLibraryBuild = {
  root: string;
  outDir: string;
  entries: Record<string, string>;
  fileName: (entryName: string) => string;
  externals?: Array<string>;
  plugins?: Array<PluginOption>;
  ssr?: boolean;
  chunkFileNames?: string | ((chunk: { name: string }) => string);
};

export function isExternalId(id: string, modules: ReadonlyArray<string>): boolean {
  if (id.startsWith("\0") || id.startsWith(".") || id.startsWith("/")) {
    return false;
  }
  if (/^[A-Za-z]:[\\/]/.test(id)) {
    return false;
  }
  return modules.some((name) => id === name || id.startsWith(`${name}/`));
}

function chunkFileName(
  spec: string | ((chunk: { name: string }) => string) | undefined,
  chunk: { name: string },
): string {
  const name = chunk.name.replace(/\.svelte$/, "");
  if (typeof spec === "function") {
    return spec({ name });
  }
  return (spec ?? "chunks/[name].js").replace("[name]", name);
}

export type ViteLibraryGraph = {
  moduleIds: Array<string>;
  specifiers: Array<string>;
};

function stringArray(value: unknown): Array<string> {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function collectGraph(result: unknown): ViteLibraryGraph {
  const outputs: Array<unknown> = Array.isArray(result) ? result : [result];
  const moduleIds: Array<string> = [];
  const specifiers: Array<string> = [];
  for (const output of outputs) {
    if (typeof output !== "object" || output === null || !("output" in output)) {
      continue;
    }
    const rawChunks = output.output;
    if (!Array.isArray(rawChunks)) {
      continue;
    }
    for (const rawChunk of rawChunks) {
      const chunk: unknown = rawChunk;
      if (
        typeof chunk !== "object" ||
        chunk === null ||
        !("type" in chunk) ||
        chunk.type !== "chunk"
      ) {
        continue;
      }
      if ("moduleIds" in chunk) {
        moduleIds.push(...stringArray(chunk.moduleIds));
      }
      if ("imports" in chunk) {
        specifiers.push(...stringArray(chunk.imports));
      }
      if ("dynamicImports" in chunk) {
        specifiers.push(...stringArray(chunk.dynamicImports));
      }
    }
  }
  return { moduleIds, specifiers };
}

export async function buildViteLibrary(options: ViteLibraryBuild): Promise<ViteLibraryGraph> {
  const names = Object.keys(options.entries);
  if (names.length === 0) {
    throw new Error("vite library build needs at least one entry");
  }
  const sorted = [...names].sort();
  if (names.join("\0") !== sorted.join("\0")) {
    throw new Error("vite library entries must be supplied in sorted name order");
  }

  const externals = options.externals ?? [];
  const result = await build({
    configFile: false,
    root: options.root,
    logLevel: "warn",
    plugins: options.plugins,
    oxc: { jsx: { runtime: "automatic", development: false } },
    build: {
      target: "es2022",
      minify: false,
      sourcemap: false,
      emptyOutDir: false,
      cssCodeSplit: false,
      ssr: options.ssr === true,
      outDir: options.outDir,
      lib: {
        entry: options.entries,
        formats: ["es"],
        fileName: (_format, entryName) => options.fileName(entryName),
      },
      rollupOptions: {
        preserveEntrySignatures: "exports-only",
        external: (id) => isExternalId(id, externals),
        output: {
          entryFileNames: (chunk) => options.fileName(chunk.name),
          chunkFileNames: (chunk) => chunkFileName(options.chunkFileNames, chunk),
          assetFileNames: "[name][extname]",
        },
      },
    },
  });

  return collectGraph(result);
}
