import type { PluginOption } from "vite";

export type JsExportMap = {
  types: string;
  import: string;
  default: string;
};

export type LibraryEntry = {
  name: string;
  source: string;
  outputExt: ".js" | ".mjs";
};

export type AssetCopy = {
  from: string;
  to: string;
};

export type ReceiptTools = {
  svelte: string;
  typescript: string;
  vite: string;
};

export type ReceiptOutput = {
  path: string;
  sha256: string;
};

export type BuildReceipt = {
  cssPolicy: string;
  inputs: Array<string>;
  lanes: Array<string>;
  markdownPolicy: string;
  outputs: Array<ReceiptOutput>;
  package: string;
  schemaVersion: 1;
  sourceCommit: string;
  sourceMaps: false;
  tools: ReceiptTools;
  version: string;
};

export type PackageBuildSpec = {
  packageDir: string;
  packageName: string;
  version: string;
  lanes: ["single"] | ["client", "server"];
  cssPolicy: string;
  markdownPolicy: string;
  entries: Array<LibraryEntry>;
  assets: Array<AssetCopy>;
  declarationTsconfig: string;
  extraDeclarationCopies?: Array<AssetCopy>;
  forbiddenModules: Array<string>;
  externalModules?: Array<string>;
  vitePlugins?: Array<PluginOption>;
  chunkFileNames?: string;
};

export type BuiltPackage = {
  packageDir: string;
  distDir: string;
  receipt: BuildReceipt;
  receiptPath: string;
};
