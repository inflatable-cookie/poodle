import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { compile } from "svelte/compiler";
import { parseSync, Visitor } from "vite";

import {
  parseSveltePublicComponentExports,
  SVELTE_PUBLIC_BARRELS,
} from "../../test/fixtures/svelte-public-components";
import { auditStagedDist } from "./audit";
import { findRepoRoot } from "./core-build";
import { readWebPackageRoster } from "../../test/package-install/roster";
import { sha256File } from "./hash";
import { readReceipt } from "./receipt";
import {
  INTERNAL_SVELTE_NAMES,
  SHELL_ROSTER_NAMES,
  SVELTE_PACKAGE_DIR,
  rootRosterNames,
  sveltePublicFiles,
} from "./shell-contract";
import {
  assertSvelteManifest,
  buildSvelte,
  supplySvelteServerComponentContext,
} from "./svelte-build";

const repoRoot = findRepoRoot();
const svelteRoot = join(repoRoot, SVELTE_PACKAGE_DIR);

function writeConsumer(moduleResolution: "bundler" | "nodenext", probe: string): string {
  const consumer = mkdtempSync(join(tmpdir(), `poodle-svelte-${moduleResolution}-`));
  mkdirSync(join(consumer, "node_modules", "@inflatable-cookie"), { recursive: true });
  symlinkSync(svelteRoot, join(consumer, "node_modules", "@inflatable-cookie", "poodle-svelte"));
  symlinkSync(
    join(repoRoot, "packages/core"),
    join(consumer, "node_modules", "@inflatable-cookie", "poodle-core"),
  );
  symlinkSync(join(repoRoot, "node_modules/svelte"), join(consumer, "node_modules", "svelte"));
  writeFileSync(
    join(consumer, "package.json"),
    `${JSON.stringify({ name: "probe", type: "module", private: true })}\n`,
  );
  writeFileSync(join(consumer, "probe.ts"), probe);
  const tsconfig =
    moduleResolution === "bundler"
      ? {
          compilerOptions: {
            module: "ESNext",
            moduleResolution: "bundler",
            strict: true,
            noEmit: true,
            skipLibCheck: true,
            types: [],
          },
          include: ["probe.ts"],
        }
      : {
          compilerOptions: {
            module: "NodeNext",
            moduleResolution: "NodeNext",
            strict: true,
            noEmit: true,
            skipLibCheck: true,
            types: [],
          },
          include: ["probe.ts"],
        };
  writeFileSync(join(consumer, "tsconfig.json"), `${JSON.stringify(tsconfig, null, 2)}\n`);
  return consumer;
}

const COMPILER_TIMEOUT_MS = 30_000;

function runDevConsumer(probe: (consumer: string) => string) {
  const consumer = writeConsumer("nodenext", "");
  try {
    const cssLoader = join(consumer, "ignore-css.mjs");
    writeFileSync(
      cssLoader,
      `import { registerHooks } from "node:module";
       registerHooks({
         load(url, context, nextLoad) {
           if (url.endsWith(".css")) {
             return { format: "module", shortCircuit: true, source: "" };
           }
           return nextLoad(url, context);
         },
       });`,
    );
    const entry = probe(consumer);
    const result = spawnSync(
      "node",
      ["--conditions=development", "--import", pathToFileURL(cssLoader).href, entry],
      {
        cwd: consumer,
        encoding: "utf8",
        timeout: COMPILER_TIMEOUT_MS,
      },
    );
    if (result.status !== 0) {
      throw new Error(result.stderr, { cause: result.error });
    }
    return { html: result.stdout, diagnostics: result.stderr };
  } finally {
    rmSync(consumer, { recursive: true, force: true });
  }
}

function snippetProps(name: string): Array<string> {
  const component = join(svelteRoot, "dist", `${name}.svelte.d.ts`);
  // DragDropProvider's declaration is internal to the root barrel.
  const filename =
    name === "DragDropProvider" ? join(svelteRoot, "dist", `${name}.d.ts`) : component;
  const { errors, program } = parseSync(filename, readFileSync(filename, "utf8"));
  if (errors.length > 0) {
    throw new Error(`Could not parse ${name}'s Svelte props`);
  }
  const props = new Set<string>();
  new Visitor({
    TSPropertySignature(node) {
      const type = node.typeAnnotation?.typeAnnotation;
      const members = type?.type === "TSUnionType" ? type.types : [type];
      if (
        !node.computed &&
        node.key.type === "Identifier" &&
        members.some(
          (member) =>
            member?.type === "TSTypeReference" &&
            member.typeName.type === "Identifier" &&
            member.typeName.name === "Snippet",
        )
      ) {
        props.add(node.key.name);
      }
    },
  }).visit(program);
  return [...props];
}

function writeSnippetSweep(consumer: string): string {
  const option = { value: "a", label: "First item" };
  // Open or populate components whose default fixtures never invoke a snippet in SSR.
  const snippetStates = {
    BlockEditor: { blocks: [{ id: "block", type: "text" }] },
    CardRadioGroup: { items: [option] },
    CardToggleGroup: { items: [option] },
    EditableList: { items: [{ id: "item", label: "First item" }] },
    InlineListSection: { items: [option] },
    LogList: {
      entries: [
        {
          id: "entry",
          occurredAt: "2026-08-01T10:00:00Z",
          action: "item.created",
          resourceType: "item",
          resourceId: "item",
        },
      ],
    },
    NavigationMenu: { value: option.value },
    RelationPicker: { items: [{ id: "item", label: "First item" }] },
    StateTile: { hasSparkline: true },
  };
  const imports: Array<string> = [];
  const cases: Array<{ name: string; markup: string }> = [];
  const seen = new Set<string>();
  for (const barrel of SVELTE_PUBLIC_BARRELS) {
    const entry = basename(barrel, ".ts");
    const subpath = entry === "index" || entry === "drag-drop" ? "" : `/${entry}`;
    for (const [name, file] of parseSveltePublicComponentExports(
      readFileSync(join(repoRoot, barrel), "utf8"),
    )) {
      if (seen.has(name)) {
        continue;
      }
      seen.add(name);
      const props = snippetProps(file);
      if (props.length === 0) {
        continue;
      }
      imports.push(`import { ${name} } from "@inflatable-cookie/poodle-svelte${subpath}";`);
      const attributes = props.map((prop) => `${prop}={element}`).join(" ");
      cases.push({
        name,
        markup: `{#if name === "${name}"}<${name} {...props} ${attributes} />{/if}`,
      });
    }
  }
  const source = `
    <script>
      ${imports.join("\n")}
      let { name, props } = $props();
    </script>
    {#snippet element()}<span data-ssr-snippet>Consumer element</span>{/snippet}
    <main>
      ${cases.map(({ markup }) => markup).join("\n")}
    </main>
  `;
  const { js } = compile(source, { filename: "Sweep.svelte", generate: "server", dev: true });
  writeFileSync(join(consumer, "Sweep.js"), js.code);
  const entry = "sweep.mjs";
  const fixtureUrl = pathToFileURL(join(repoRoot, "test/fixtures/component-props.ts")).href;
  writeFileSync(
    join(consumer, entry),
    `import Page from "./Sweep.js";
     import { render } from "svelte/server";
     import { COMPONENT_PROPS } from ${JSON.stringify(fixtureUrl)};
     const states = ${JSON.stringify(snippetStates)};
     const unrendered = [];
     for (const name of ${JSON.stringify(cases.map(({ name }) => name))}) {
       try {
         const props = { ...COMPONENT_PROPS[name], ...states[name] };
         const { body } = render(Page, { props: { name, props } });
         if (!body.includes("data-ssr-snippet")) unrendered.push(name);
       } catch (error) {
         throw new Error("Cannot dev server-render snippets for " + name, { cause: error });
       }
     }
     process.stdout.write(JSON.stringify(unrendered));`,
  );
  return entry;
}

function runTsc(moduleResolution: "bundler" | "nodenext"): void {
  const consumer = writeConsumer(
    moduleResolution,
    `import { Button as RootButton, DragDropProvider } from "@inflatable-cookie/poodle-svelte";
import DirectButton from "@inflatable-cookie/poodle-svelte/Button.svelte";
import { AgentMessage, AgentPlan, AgentPlanRecord, AgentTranscript, MarkdownEditor } from "@inflatable-cookie/poodle-svelte/markdown";
import type { ControlSize } from "@inflatable-cookie/poodle-svelte/types";
import type { ControlSize as TypesSize } from "@inflatable-cookie/poodle-svelte/types";
import type { ComponentProps } from "svelte";
void RootButton;
void DragDropProvider;
void DirectButton;
void AgentMessage;
void AgentPlan;
void AgentPlanRecord;
void AgentTranscript;
void MarkdownEditor;
const size: ControlSize = "md";
const typesSize: TypesSize = size;
void typesSize;
const okButton: ComponentProps<typeof DirectButton> = {
  disabled: false,
  onClick: (_event: MouseEvent) => {},
  pressed: false,
};
void okButton;
`,
  );
  const result = spawnSync("bun", ["x", "tsc", "-p", "tsconfig.json", "--pretty", "false"], {
    cwd: consumer,
    encoding: "utf8",
    timeout: COMPILER_TIMEOUT_MS,
  });
  if (result.status !== 0) {
    throw new Error(
      `${moduleResolution} Svelte resolution failed:\n${result.stdout ?? ""}${result.stderr ?? ""}`,
    );
  }
}

function runNegativeTsc(moduleResolution: "bundler" | "nodenext") {
  const consumer = writeConsumer(
    moduleResolution,
    `import type { ComponentProps } from "svelte";
import Button from "@inflatable-cookie/poodle-svelte/Button.svelte";
import Select from "@inflatable-cookie/poodle-svelte/Select.svelte";
const badButtonDisabled: ComponentProps<typeof Button> = { disabled: "yes" };
const badButtonClick: ComponentProps<typeof Button> = { onClick: 123 };
const badButtonSnippet: ComponentProps<typeof Button> = { children: 123 };
const badButtonBindable: ComponentProps<typeof Button> = { pressed: "yes" };
const badSelectCallback: ComponentProps<typeof Select> = { onValueChange: 123 };
const badSelectSnippet: ComponentProps<typeof Select> = { trigger: 123 };
void badButtonDisabled;
void badButtonClick;
void badButtonSnippet;
void badButtonBindable;
void badSelectCallback;
void badSelectSnippet;
`,
  );
  const result = spawnSync("bun", ["x", "tsc", "-p", "tsconfig.json", "--pretty", "false"], {
    cwd: consumer,
    encoding: "utf8",
    timeout: COMPILER_TIMEOUT_MS,
  });
  return {
    status: result.status,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`,
  };
}

function compiledComponent(body: string): string {
  return `export default function Owner($$renderer) { ${body} }`;
}

describe("Svelte server component context", () => {
  const filename = "Fixture.svelte";
  const call = "$$renderer.component(($$renderer) => {})";

  test("adds the owning function to a compiler-generated call", () => {
    expect(supplySvelteServerComponentContext(compiledComponent(`${call};`), filename)).toBe(
      compiledComponent("$$renderer.component(($$renderer) => {}, Owner);"),
    );
  });

  test.each([
    ["a call after the first statement", `let local; ${call};`],
    ["a call with a second argument", "$$renderer.component(($$renderer) => {}, WrongOwner);"],
    ["an unexpected renderer receiver", "$$renderer2.component(($$renderer) => {});"],
    ["a computed component call", '$$renderer["component"](($$renderer) => {});'],
  ])("rejects %s", (_label, body) => {
    expect(() => supplySvelteServerComponentContext(compiledComponent(body), filename)).toThrow(
      "Cannot supply the owning component to the Svelte server renderer in Fixture.svelte",
    );
  });

  test("rejects an unexpected component export", () => {
    expect(() => supplySvelteServerComponentContext("export default () => {};", filename)).toThrow(
      "Unexpected Svelte server component output in Fixture.svelte",
    );
  });
});

describe("Svelte compiled distribution", () => {
  test("frozen roster and package exports match spec 070", () => {
    const roster = readWebPackageRoster(repoRoot);
    const shellNames: Array<string> = [...SHELL_ROSTER_NAMES];
    expect(shellNames.sort()).toEqual(roster.frozenNames);
    expect(rootRosterNames().sort()).toEqual(roster.svelte.componentNames);
    expect(() => assertSvelteManifest(repoRoot)).not.toThrow();
  });

  test("two clean Svelte builds match and keep client/server lanes distinct", async () => {
    const first = await buildSvelte(repoRoot);
    const firstReceipt = readReceipt(svelteRoot);
    expect(first.receipt.package).toBe("@inflatable-cookie/poodle-svelte");
    expect(first.receipt.lanes).toEqual(["client", "server"]);
    expect(first.receipt.markdownPolicy).toBe("optional-peer-on-./markdown");
    expect(first.receipt.sourceMaps).toBe(false);
    expect(firstReceipt).not.toContain("/Users/");
    for (const path of sveltePublicFiles()) {
      expect(existsSync(join(svelteRoot, path))).toBe(true);
    }
    for (const name of INTERNAL_SVELTE_NAMES) {
      expect(existsSync(join(svelteRoot, "dist", `${name}.client.js`))).toBe(false);
      expect(existsSync(join(svelteRoot, "dist", `${name}.svelte.d.ts`))).toBe(false);
    }
    const jsWithSvelteName = readdirSync(join(svelteRoot, "dist"), { recursive: true })
      .map(String)
      .filter((name) => name.endsWith(".js") && name.includes(".svelte"));
    expect(jsWithSvelteName).toEqual([]);
    const buttonClient = readFileSync(join(svelteRoot, "dist/Button.client.js"), "utf8");
    const buttonServer = readFileSync(join(svelteRoot, "dist/Button.server.js"), "utf8");
    expect(buttonClient).toContain("svelte/internal/client");
    expect(buttonServer).toContain("svelte/internal/server");
    expect(buttonClient).toContain("@inflatable-cookie/poodle-core/styles/button.css");
    expect(buttonClient).not.toContain("markdown-editor.css");
    expect(buttonClient).not.toMatch(/from ["']marked["']/);
    expect(readFileSync(join(svelteRoot, "dist/index.client.js"), "utf8")).not.toMatch(
      /from ["']marked["']/,
    );
    expect(readFileSync(join(svelteRoot, "dist/AgentMessage.client.js"), "utf8")).toMatch(
      /from ["']marked["']/,
    );
    expect(readFileSync(join(svelteRoot, "dist/AgentPlan.client.js"), "utf8")).toMatch(
      /AgentMessage|marked/,
    );
    expect(readFileSync(join(svelteRoot, "dist/index.d.ts"), "utf8")).not.toContain("AgentMessage");
    expect(readFileSync(join(svelteRoot, "dist/index.d.ts"), "utf8")).not.toMatch(/\bAgentPlan\b/);
    expect(readFileSync(join(svelteRoot, "dist/index.d.ts"), "utf8")).not.toMatch(
      /\bAgentPlanRecord\b/,
    );
    expect(readFileSync(join(svelteRoot, "dist/index.d.ts"), "utf8")).not.toContain(
      "AgentTranscript",
    );
    expect(readFileSync(join(svelteRoot, "dist/index.d.ts"), "utf8")).not.toContain(
      "MarkdownEditor",
    );
    const markdownDts = readFileSync(join(svelteRoot, "dist/markdown.d.ts"), "utf8");
    expect(markdownDts).toContain("AgentMessage");
    expect(markdownDts).toMatch(/\bAgentPlan\b/);
    expect(markdownDts).toMatch(/\bAgentPlanRecord\b/);
    expect(markdownDts).toContain("AgentTranscript");
    expect(markdownDts).toContain("MarkdownEditor");
    const buttonDts = readFileSync(join(svelteRoot, "dist/Button.svelte.d.ts"), "utf8");
    expect(buttonDts).not.toMatch(/declare const Button: Component;/);
    expect(buttonDts).toMatch(/disabled|onClick|variant/);

    const second = await buildSvelte(repoRoot);
    expect(second.receipt.outputs).toEqual(first.receipt.outputs);
    expect(readReceipt(svelteRoot)).toBe(firstReceipt);
    expect(sha256File(first.receiptPath)).toBe(sha256File(second.receiptPath));
  }, 120_000);

  test("Svelte declarations resolve under Bundler and NodeNext", () => {
    runTsc("bundler");
    runTsc("nodenext");
  }, 60_000);

  test("invalid Button/Select props fail unsuppressed under Bundler and NodeNext", () => {
    for (const resolution of ["bundler", "nodenext"] as const) {
      const negative = runNegativeTsc(resolution);
      expect(negative.status).not.toBe(0);
      expect(negative.output).toMatch(/TS2322/);
      expect((negative.output.match(/TS2322/g) ?? []).length).toBeGreaterThanOrEqual(6);
    }
  }, 60_000);

  test("client artifacts fail svelte/server while server artifacts render", async () => {
    const { render } = await import("svelte/server");
    const server = await import(join(svelteRoot, "dist/Button.server.js"));
    const rendered = render(server.default, { props: { type: "button" } });
    expect(rendered.body).toContain("poodle-button");
    const client = await import(join(svelteRoot, "dist/Button.client.js"));
    expect(() => render(client.default, { props: { type: "button" } }).body).toThrow();
  }, 30_000);

  test("dev-compiled pages preserve valid paragraph, list and table markup", () => {
    const { diagnostics } = runDevConsumer((consumer) => {
      const fixture = join(repoRoot, "test/package-install/fixture");
      for (const file of ["DevSsrPage.svelte", "dev-ssr-probe.mjs"]) {
        cpSync(join(fixture, file), join(consumer, file));
      }
      return "dev-ssr-probe.mjs";
    });
    expect(diagnostics).not.toContain("node_invalid_placement_ssr");
  });

  test("dev-compiled pages pass elements into public Svelte snippet props", () => {
    const { html, diagnostics } = runDevConsumer(writeSnippetSweep);
    expect(diagnostics).not.toContain("node_invalid_placement_ssr");
    const unrendered: unknown = JSON.parse(html);
    // SettingsShell opens its inner dialog in a client effect, after SSR.
    expect(unrendered).toEqual(["SettingsShell"]);
  });

  test("oracle plants fail closed and restore", () => {
    const distDir = join(svelteRoot, "dist");
    const publicFiles = sveltePublicFiles();
    const plantedInternal = join(distDir, "MenuSurface.client.js");
    const plantedSource = join(distDir, "Button.svelte");
    writeFileSync(plantedInternal, "export default {};\n");
    try {
      expect(() => auditStagedDist({ distDir, publicFiles, forbiddenModules: [] })).toThrow(
        /unexpected staged file dist\/MenuSurface\.client\.js/,
      );
    } finally {
      rmSync(plantedInternal, { force: true });
    }
    writeFileSync(plantedSource, "<button></button>\n");
    try {
      expect(() => auditStagedDist({ distDir, publicFiles, forbiddenModules: [] })).toThrow(
        /raw source is forbidden/,
      );
    } finally {
      rmSync(plantedSource, { force: true });
    }
    const typesJs = join(distDir, "types.js");
    const typesBytes = readFileSync(typesJs);
    rmSync(typesJs);
    try {
      expect(() => auditStagedDist({ distDir, publicFiles, forbiddenModules: [] })).toThrow(
        /missing staged public file/,
      );
    } finally {
      writeFileSync(typesJs, typesBytes);
    }
    expect(() => auditStagedDist({ distDir, publicFiles, forbiddenModules: [] })).not.toThrow();
  }, 60_000);
});
