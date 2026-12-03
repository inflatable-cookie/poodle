import { readFileSync } from "node:fs";
import { join } from "node:path";

export const FROZEN_ROSTER_COUNT = 177;
export const FROZEN_COMPONENT_COUNT = 172;
export const FROZEN_ROSTER_NAMES_SHA256 =
  "f8268375eb0280def789f46f473ea0c0c8e538487cefe7329befbf18f890be36";

const MARKDOWN_COMPONENT_NAMES = [
  "AgentMessage",
  "AgentPlan",
  "AgentPlanRecord",
  "AgentTranscript",
  "MarkdownEditor",
] as const;

// These are public React-root runtime exports outside the frozen component
// denominator. Keep this authority explicit and bounded: a new root export
// must either join the frozen roster or be deliberately classified here.
const REACT_NON_COMPONENT_ROOT_EXPORTS = [
  "AnchoredSurface",
  "DEFAULT_COMPRESSION",
  "DragDropProvider",
  "MenuSurface",
  "PillContext",
  "ThemeControllerProvider",
  "ThemePortal",
  "agentQuestionCanSubmit",
  "compressImage",
  "createAudioMeterContext",
  "createGainReductionMeterContext",
  "createMeterBus",
  "detectParsedEmbed",
  "formatFileSize",
  "generateFileUploadId",
  "iconForToolCallLabel",
  "resolveEmbedParseState",
  "resolveIconNodes",
  "resolveSemanticControlSize",
  "resolveSupportingVisualSize",
  "useDragDrop",
  "useDragSource",
  "useDropTarget",
  "useKeyboardDropTarget",
  "usePillContext",
  "useThemeController",
  "useMotionPolicy",
  "useMotionReady",
  "useOverlayBinding",
  "useUiPresentation",
  "validateUploadFile",
] as const;

export type FrameworkRoster = {
  componentNames: Array<string>;
  rootRuntimeNames: Array<string>;
  nonComponentRootNames: Array<string>;
  sourceMissingNames: Array<string>;
  sourceExtraNames: Array<string>;
};

export type WebPackageRoster = {
  frozenNames: Array<string>;
  svelte: FrameworkRoster;
  react: FrameworkRoster;
};

function sortedUnique(names: Iterable<string>): Array<string> {
  return [...new Set(names)].sort();
}

function difference(left: Iterable<string>, right: Iterable<string>): Array<string> {
  const rightSet = new Set(right);
  return sortedUnique([...left].filter((name) => !rightSet.has(name)));
}

function duplicateNames(names: Array<string>): Array<string> {
  return sortedUnique(names.filter((name, index) => names.indexOf(name) !== index));
}

function parseExplicitRootExports(source: string): Array<string> {
  const names: Array<string> = [];
  const exportBlocks = /export\s*\{([\s\S]*?)\}\s*from\s+"[^"]+"/g;

  for (const match of source.matchAll(exportBlocks)) {
    const block = match[1];
    if (block === undefined) {
      continue;
    }
    for (const rawSpecifier of block.split(",")) {
      const specifier = rawSpecifier.trim();
      if (!specifier || specifier.startsWith("type ")) {
        continue;
      }

      const alias = specifier.match(/(?:default|[A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/);
      const name = alias?.[1] ?? specifier.split(/\s+/)[0];
      if (name) {
        names.push(name);
      }
    }
  }

  return sortedUnique(names);
}

function parseFrozenNames(rosterMarkdown: string): Array<string> {
  const start = rosterMarkdown.indexOf("## Svelte Denominator Surfaces");
  const end = rosterMarkdown.indexOf("## Cross-Runtime Surfaces", start);
  if (start < 0 || end < 0) {
    throw new Error(
      "Could not locate the frozen Svelte denominator tables in web-package-roster.md",
    );
  }

  return [...rosterMarkdown.slice(start, end).matchAll(/^\| `([^`]+)` \|/gm)]
    .flatMap((match) => (match[1] !== undefined ? [match[1]] : []))
    .sort();
}

function parseSvelteComponentExports(source: string): Array<string> {
  return [
    ...source.matchAll(/export\s*\{\s*default as\s+(\w+)\s*\}\s*from\s+"\.\/[^"\n]+\.svelte"/g),
  ].flatMap((match) => (match[1] !== undefined ? [match[1]] : []));
}

function rootComponentNames(frozenNames: Array<string>): Array<string> {
  const markdown = new Set<string>(MARKDOWN_COMPONENT_NAMES);
  return frozenNames.filter((name) => !markdown.has(name));
}

function buildFrameworkRoster(
  frozenNames: Array<string>,
  sourceComponentNames: Array<string>,
  rootRuntimeNames: Array<string>,
  nonComponentRootNames = difference(rootRuntimeNames, frozenNames),
): FrameworkRoster {
  const componentNames = rootComponentNames(frozenNames);
  return {
    componentNames,
    rootRuntimeNames: sortedUnique(rootRuntimeNames),
    nonComponentRootNames: sortedUnique(nonComponentRootNames),
    sourceMissingNames: difference(componentNames, sourceComponentNames),
    sourceExtraNames: difference(sourceComponentNames, componentNames),
  };
}

function validateFrozenNames(frozenNames: Array<string>): void {
  if (frozenNames.length !== FROZEN_ROSTER_COUNT) {
    throw new Error(
      `Frozen roster denominator changed: expected ${FROZEN_ROSTER_COUNT}, found ${frozenNames.length}`,
    );
  }
  const missingMarkdown = MARKDOWN_COMPONENT_NAMES.filter((name) => !frozenNames.includes(name));
  if (missingMarkdown.length > 0) {
    throw new Error(
      `Frozen roster is missing markdown component(s): ${missingMarkdown.join(", ")}`,
    );
  }
  if (rootComponentNames(frozenNames).length !== FROZEN_COMPONENT_COUNT) {
    throw new Error(
      `Root component count drifted: expected ${FROZEN_COMPONENT_COUNT}, found ${rootComponentNames(frozenNames).length}`,
    );
  }
  const duplicates = duplicateNames(frozenNames);
  if (duplicates.length > 0) {
    throw new Error(`Frozen roster contains duplicate component name(s): ${duplicates.join(", ")}`);
  }
}

function validateMarkdownBarrels(svelteMarkdown: string, reactMarkdown: string): void {
  const svelteNames = parseSvelteComponentExports(svelteMarkdown);
  const reactNames = parseExplicitRootExports(reactMarkdown);
  for (const name of MARKDOWN_COMPONENT_NAMES) {
    if (!svelteNames.includes(name)) {
      throw new Error(`Svelte markdown barrel is missing ${name}`);
    }
    if (!reactNames.includes(name)) {
      throw new Error(`React markdown barrel is missing ${name}`);
    }
  }
}

export function buildWebPackageRoster(
  frozenNames: Array<string>,
  svelteSource: string,
  reactSource: string,
): WebPackageRoster {
  validateFrozenNames(frozenNames);

  const svelteSourceNames = parseSvelteComponentExports(svelteSource);
  const svelteRootNames = parseExplicitRootExports(svelteSource);
  const reactRootNames = parseExplicitRootExports(reactSource);
  const reactNonComponentRootNames = [...REACT_NON_COMPONENT_ROOT_EXPORTS];
  const missingReactNonComponentRootNames = difference(reactNonComponentRootNames, reactRootNames);
  if (missingReactNonComponentRootNames.length > 0) {
    throw new Error(
      `React non-component root export authority references missing name(s): ${missingReactNonComponentRootNames.join(", ")}`,
    );
  }
  const reactSourceNames = difference(reactRootNames, reactNonComponentRootNames);

  const roster = {
    frozenNames,
    svelte: buildFrameworkRoster(frozenNames, svelteSourceNames, svelteRootNames),
    react: buildFrameworkRoster(
      frozenNames,
      reactSourceNames,
      reactRootNames,
      reactNonComponentRootNames,
    ),
  } satisfies WebPackageRoster;

  for (const [framework, frameworkRoster] of Object.entries({
    svelte: roster.svelte,
    react: roster.react,
  })) {
    if (
      frameworkRoster.sourceMissingNames.length > 0 ||
      frameworkRoster.sourceExtraNames.length > 0
    ) {
      throw new Error(
        `${framework} source root disagrees with frozen roster: ${JSON.stringify({
          missing: frameworkRoster.sourceMissingNames,
          extra: frameworkRoster.sourceExtraNames,
        })}`,
      );
    }
  }

  return roster;
}

export function readWebPackageRoster(repoRoot: string): WebPackageRoster {
  const frozenNames = parseFrozenNames(
    readFileSync(join(repoRoot, "docs/evidence/releases/web-package-roster.md"), "utf8"),
  );
  const svelteSource = readFileSync(
    join(repoRoot, "packages/svelte/components/src/index.ts"),
    "utf8",
  );
  const reactSource = readFileSync(
    join(repoRoot, "packages/react/components/src/index.ts"),
    "utf8",
  );
  validateMarkdownBarrels(
    readFileSync(join(repoRoot, "packages/svelte/components/src/markdown.ts"), "utf8"),
    readFileSync(join(repoRoot, "packages/react/components/src/markdown.ts"), "utf8"),
  );

  return buildWebPackageRoster(frozenNames, svelteSource, reactSource);
}
