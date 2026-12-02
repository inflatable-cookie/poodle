import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import {
  ICON_GEOMETRY_NORMALIZER_VERSION,
  ICON_GEOMETRY_SCHEMA_VERSION,
  planIconGeometryPairWithEndpoints,
  tryNormalizeIconGeometry,
  IconGeometryError,
} from "../packages/core/src/icons/geometry";
import type {
  IconGeometryInput,
  NormalizedIconGeometry,
  PlannedIconGeometryPair,
} from "../packages/core/src/icons/geometry";

export type IconNodes = Array<[string, Record<string, string>]>;
export type Manifest = {
  lucideVersion: string;
  icons: Array<string>;
  aliases: Record<string, string>;
};

type PairStatus = "candidate" | "accepted" | "rejected";
type PairReview = "candidate" | "accepted" | "rejected";
type PairManifestEntry = {
  id: string;
  from: string;
  to: string;
  semantic: string;
  status: PairStatus;
  rejectionReason?: string;
  quality: {
    review: PairReview;
    notes: string;
  };
};
export type PairManifest = {
  schemaVersion: number;
  normalizerVersion: string;
  pairs: Array<PairManifestEntry>;
};

function isPairStatus(value: unknown): value is PairStatus {
  return value === "candidate" || value === "accepted" || value === "rejected";
}

export function parseManifestJson(raw: unknown): Manifest {
  if (
    typeof raw !== "object" ||
    raw === null ||
    !("lucideVersion" in raw) ||
    !("icons" in raw) ||
    !("aliases" in raw) ||
    typeof raw.lucideVersion !== "string" ||
    !Array.isArray(raw.icons) ||
    typeof raw.aliases !== "object" ||
    raw.aliases === null ||
    Array.isArray(raw.aliases)
  ) {
    throw new Error("Invalid default-icons.json manifest.");
  }
  const icons = raw.icons.filter((item): item is string => typeof item === "string");
  const aliases: Array<[string, string]> = [];
  for (const [key, value] of Object.entries(raw.aliases)) {
    if (typeof value === "string") {
      aliases.push([key, value]);
    }
  }
  return {
    lucideVersion: raw.lucideVersion,
    icons,
    aliases: Object.fromEntries(aliases),
  };
}

export function parseLucideVersion(raw: unknown): string {
  if (
    typeof raw !== "object" ||
    raw === null ||
    !("version" in raw) ||
    typeof raw.version !== "string"
  ) {
    throw new Error("Invalid lucide-static package.json.");
  }
  return raw.version;
}

export function parseCatalogueJson(raw: unknown): Record<string, IconNodes> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error("Invalid lucide-static icon-nodes.json.");
  }
  const entries: Array<[string, IconNodes]> = [];
  for (const [iconName, rawNodes] of Object.entries(raw)) {
    const nodesVal: unknown = rawNodes;
    if (!Array.isArray(nodesVal)) {
      continue;
    }
    const nodes: IconNodes = [];
    for (const rawNode of nodesVal) {
      const node: unknown = rawNode;
      if (!Array.isArray(node) || node.length < 2) {
        continue;
      }
      const tag: unknown = node[0];
      const rawAttrs: unknown = node[1];
      if (
        typeof tag !== "string" ||
        typeof rawAttrs !== "object" ||
        rawAttrs === null ||
        Array.isArray(rawAttrs)
      ) {
        continue;
      }
      const attrs: Array<[string, string]> = [];
      for (const [k, v] of Object.entries(rawAttrs)) {
        if (typeof v === "string") {
          attrs.push([k, v]);
        }
      }
      nodes.push([tag, Object.fromEntries(attrs)]);
    }
    entries.push([iconName, nodes]);
  }
  return Object.fromEntries(entries);
}

export function parsePairManifestJson(raw: unknown): PairManifest {
  if (
    typeof raw !== "object" ||
    raw === null ||
    !("schemaVersion" in raw) ||
    !("normalizerVersion" in raw) ||
    !("pairs" in raw) ||
    typeof raw.schemaVersion !== "number" ||
    typeof raw.normalizerVersion !== "string" ||
    !Array.isArray(raw.pairs)
  ) {
    throw new Error("Invalid morph-pairs.json manifest.");
  }
  const pairs: Array<PairManifestEntry> = [];
  for (const rawEntry of raw.pairs) {
    const entry: unknown = rawEntry;
    if (
      typeof entry !== "object" ||
      entry === null ||
      !("id" in entry) ||
      !("from" in entry) ||
      !("to" in entry) ||
      !("semantic" in entry) ||
      !("status" in entry) ||
      !("quality" in entry) ||
      typeof entry.id !== "string" ||
      typeof entry.from !== "string" ||
      typeof entry.to !== "string" ||
      typeof entry.semantic !== "string" ||
      !isPairStatus(entry.status) ||
      typeof entry.quality !== "object" ||
      entry.quality === null ||
      !("review" in entry.quality) ||
      !("notes" in entry.quality) ||
      !isPairStatus(entry.quality.review) ||
      typeof entry.quality.notes !== "string"
    ) {
      throw new Error("Invalid morph-pairs.json pair entry.");
    }
    const rejectionReason =
      "rejectionReason" in entry && typeof entry.rejectionReason === "string"
        ? entry.rejectionReason
        : undefined;
    const pairEntry: PairManifestEntry = {
      id: entry.id,
      from: entry.from,
      to: entry.to,
      semantic: entry.semantic,
      status: entry.status,
      quality: {
        review: entry.quality.review,
        notes: entry.quality.notes,
      },
    };
    if (rejectionReason !== undefined) {
      pairEntry.rejectionReason = rejectionReason;
    }
    pairs.push(pairEntry);
  }
  return {
    schemaVersion: raw.schemaVersion,
    normalizerVersion: raw.normalizerVersion,
    pairs,
  };
}

export function validateDefaultIconManifest(
  manifest: Manifest,
  catalogue: Record<string, IconNodes>,
  lucidePackageVersion: string,
) {
  if (lucidePackageVersion !== manifest.lucideVersion) {
    throw new Error(
      `Default icons require lucide-static ${manifest.lucideVersion}; resolved ${lucidePackageVersion}.`,
    );
  }

  const canonicalNames = [...manifest.icons];
  const aliasNames = Object.keys(manifest.aliases);
  const supportedNames = [...canonicalNames, ...aliasNames].sort();
  if (new Set(supportedNames).size !== supportedNames.length) {
    throw new Error("Default icon names and aliases must be unique.");
  }
  if (canonicalNames.join("\n") !== [...canonicalNames].sort().join("\n")) {
    throw new Error("Canonical default icon names must be sorted.");
  }
  if (aliasNames.join("\n") !== [...aliasNames].sort().join("\n")) {
    throw new Error("Default icon aliases must be sorted.");
  }

  for (const [alias, target] of Object.entries(manifest.aliases)) {
    if (!canonicalNames.includes(target)) {
      throw new Error(`Alias ${alias} targets missing canonical icon ${target}.`);
    }
  }
  for (const name of canonicalNames) {
    if (!catalogue[name]) {
      throw new Error(`Lucide has no icon named ${name}.`);
    }
  }

  return { canonicalNames, aliasNames, supportedNames };
}

const reserved = new Set(["delete", "export", "import", "package", "private", "public", "static"]);
export function exportName(name: string): string {
  const candidate = name.replaceAll(/-([a-z0-9])/g, (_, character: string) =>
    character.toUpperCase(),
  );
  return reserved.has(candidate) ? `${candidate}Icon` : candidate;
}

export function nodesFor(
  name: string,
  manifest: Manifest,
  catalogue: Record<string, IconNodes>,
): IconNodes {
  const target = manifest.aliases[name] ?? name;
  const nodes = catalogue[target];
  if (!nodes) {
    throw new Error(`Icon catalogue is missing ${target} (resolved from ${name}).`);
  }
  return nodes;
}

export function renderModule(
  name: string,
  manifest: Manifest,
  catalogue: Record<string, IconNodes>,
): string {
  return [
    "// Generated by scripts/build-default-icons.ts. Do not edit.",
    'import type { IconNodes } from "../types";',
    "",
    `export const ${exportName(name)}: IconNodes = ${JSON.stringify(nodesFor(name, manifest, catalogue))};`,
    "",
  ].join("\n");
}

export function renderIndex(supportedNames: ReadonlyArray<string>): string {
  const imports = supportedNames.map(
    (name) => `import { ${exportName(name)} } from "./icons/${name}";`,
  );
  const exports = supportedNames.map((name) => `  ${exportName(name)},`);
  const entries = supportedNames.map((name) => `  ${JSON.stringify(name)}: ${exportName(name)},`);
  return [
    "// Generated by scripts/build-default-icons.ts. Do not edit.",
    ...imports,
    'import type { IconSet } from "./types";',
    "",
    "export {",
    ...exports,
    "};",
    "",
    "/** Poodle-owned Lucide names available without operator wiring. */",
    "export const defaultLucideIconSet: IconSet = {",
    ...entries,
    "};",
    "",
  ].join("\n");
}

export function renderAliases(aliases: Readonly<Record<string, string>>): string {
  return [
    "// Generated by scripts/build-default-icons.ts. Do not edit.",
    "/** Legacy and shorthand names mapped to canonical Lucide names. */",
    `export const iconAliases: Readonly<Record<string, string>> = ${JSON.stringify(aliases, null, 2)};`,
    "",
  ].join("\n");
}

export function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function renderSvg(
  name: string,
  manifest: Manifest,
  catalogue: Record<string, IconNodes>,
  vendoredCatalogue: Record<string, IconNodes> = {},
): string {
  const children = nodesFor(name, manifest, catalogue)
    .map(([tag, attributes]) => {
      const props = Object.entries(attributes)
        .map(([key, value]) => `${key}="${escapeXml(value)}"`)
        .join(" ");
      return `<${tag}${props ? ` ${props}` : ""}/>`;
    })
    .join("");
  return [
    `<!-- @license lucide-static v${vendoredCatalogue[manifest.aliases[name] ?? name] ? "1.57.0" : manifest.lucideVersion} - ISC -->`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${children}</svg>`,
    "",
  ].join("\n");
}

type GeometryDiagnostic = {
  code: string;
  message: string;
};

type GeneratedPairRecord = {
  id: string;
  authoredFrom: string;
  authoredTo: string;
  canonicalFrom: string;
  canonicalTo: string;
  semantic: string;
  status: PairStatus;
  sourceDigestLeft: string;
  sourceDigestRight: string;
  assetDigestLeft: string;
  assetDigestRight: string;
  normalizerVersion: string;
  schemaVersion: number;
  qualityStatus: PairReview;
  qualityNotes: string;
  rejectionReason: string | null;
  topologyLeft: object | null;
  topologyRight: object | null;
  diagnostics: {
    left: GeometryDiagnostic | null;
    right: GeometryDiagnostic | null;
    pair: GeometryDiagnostic | null;
  };
  geometryLeft: GeometryWire | null;
  geometryRight: GeometryWire | null;
  plan: PlanWire | null;
  derivedDigest: string | null;
  payloadBytes: number;
};

export type GeneratedPairRegistry = {
  schemaVersion: number;
  normalizerVersion: string;
  source: {
    package: string;
    version: string;
    manifest: string;
  };
  notice: {
    id: string;
    path: string;
  };
  pairs: Array<GeneratedPairRecord>;
  registryDigest: string;
};

const ICON_GEOMETRY_NOTICE_ID = "lucide-static-isc-feather-mit";
const ICON_GEOMETRY_PAYLOAD_LIMIT = 16 * 1024;

function sha256(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

export function canonicalIconName(name: string, manifest: Manifest): string {
  const seen = new Set<string>();
  let current = name;
  while (true) {
    const alias = manifest.aliases[current];
    if (!alias) {
      break;
    }
    if (seen.has(current)) {
      throw new Error("Icon alias cycle includes " + name + ".");
    }
    seen.add(current);
    current = alias;
  }
  if (!manifest.icons.includes(current)) {
    throw new Error("Icon geometry pair references unknown icon " + name + ".");
  }
  return current;
}

function geometryInput(
  name: string,
  manifest: Manifest,
  catalogue: Record<string, IconNodes>,
): IconGeometryInput {
  return {
    viewBox: [0, 0, 24, 24],
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    nodes: nodesFor(name, manifest, catalogue),
  };
}

function diagnostic(error: IconGeometryError): GeometryDiagnostic {
  return { code: error.code, message: error.message };
}

function pairKey(left: string, right: string): string {
  return [left, right].sort().join("\u0000");
}

export function validatePairManifestShape(
  morphPairManifest: PairManifest,
  manifest: Manifest,
): void {
  if (morphPairManifest.schemaVersion !== ICON_GEOMETRY_SCHEMA_VERSION) {
    throw new Error(
      "Icon geometry pair schema " + morphPairManifest.schemaVersion + " is unsupported.",
    );
  }
  if (morphPairManifest.normalizerVersion !== ICON_GEOMETRY_NORMALIZER_VERSION) {
    throw new Error(
      "Icon geometry normalizer " + morphPairManifest.normalizerVersion + " is unsupported.",
    );
  }
  if (
    !Array.isArray(morphPairManifest.pairs) ||
    morphPairManifest.pairs.length < 8 ||
    morphPairManifest.pairs.length > 12
  ) {
    throw new Error("Icon geometry pair manifest must contain 8–12 entries.");
  }

  const ids = morphPairManifest.pairs.map((pair) => pair.id);
  if (ids.some((id) => typeof id !== "string" || id.length === 0)) {
    throw new Error("Icon geometry pair ids must be non-empty strings.");
  }
  if (ids.join("\n") !== [...ids].sort().join("\n")) {
    throw new Error("Icon geometry pair ids must be sorted.");
  }

  const seenIds = new Set<string>();
  const seenPairs = new Set<string>();
  for (const pair of morphPairManifest.pairs) {
    if (seenIds.has(pair.id)) {
      throw new Error("Duplicate icon geometry pair id " + pair.id + ".");
    }
    seenIds.add(pair.id);
    const left = canonicalIconName(pair.from, manifest);
    const right = canonicalIconName(pair.to, manifest);
    if (left === right) {
      throw new Error("Icon geometry pair " + pair.id + " resolves to a self-pair.");
    }
    const key = pairKey(left, right);
    if (seenPairs.has(key)) {
      throw new Error("Icon geometry pair " + pair.id + " duplicates or reverses another pair.");
    }
    seenPairs.add(key);

    if (!["candidate", "accepted", "rejected"].includes(pair.status)) {
      throw new Error("Icon geometry pair " + pair.id + " has an invalid status.");
    }
    if (!pair.quality || !pair.quality.notes) {
      throw new Error("Icon geometry pair " + pair.id + " has no quality state record.");
    }
    if (pair.quality.review !== pair.status) {
      throw new Error("Icon geometry pair " + pair.id + " has a mismatched quality state.");
    }
    if (pair.status === "rejected" && !pair.rejectionReason) {
      throw new Error("Rejected icon geometry pair " + pair.id + " needs a reason.");
    }
    if (pair.status !== "rejected" && pair.rejectionReason) {
      throw new Error("Only rejected icon geometry pairs may have a rejection reason.");
    }
  }
  if (morphPairManifest.pairs.some((pair) => pair.status === "accepted")) {
    throw new Error("g16.049 cannot contain accepted pairs before the human visual-review gate.");
  }
}

function sourceAssetDigest(
  name: string,
  manifest: Manifest,
  catalogue: Record<string, IconNodes>,
  vendoredCatalogue: Record<string, IconNodes>,
  verifyAsset?: (canonicalName: string, expectedSvg: string) => void,
): string {
  const expected = renderSvg(name, manifest, catalogue, vendoredCatalogue);
  verifyAsset?.(name, expected);
  return sha256(expected);
}

function geometryTopology(value: NormalizedIconGeometry | null) {
  return value
    ? {
        contourCount: value.topology.contourCount,
        closed: value.topology.closed,
        segmentCounts: value.topology.segmentCounts,
        sampleCount: value.topology.sampleCount,
        elementTypes: value.elementTypes,
      }
    : null;
}

function toGeometryWire(geometry: NormalizedIconGeometry): GeometryWire {
  return {
    schemaVersion: geometry.schemaVersion,
    normalizerVersion: geometry.normalizerVersion,
    canonical: {
      contours: geometry.canonical.contours.map((contour) => ({
        closed: contour.closed,
        segments: contour.segments.map(
          (segment): readonly [number, number, number, number, boolean] => [
            segment.start[0],
            segment.start[1],
            segment.end[0],
            segment.end[1],
            segment.closing,
          ],
        ),
      })),
    },
    sampled: {
      contours: geometry.sampled.contours.map((contour) => ({
        closed: contour.closed,
        points: contour.points,
      })),
    },
    topology: geometry.topology,
    elementTypes: geometry.elementTypes,
  };
}

function toPlanWire(plan: PlannedIconGeometryPair["plan"]): PlanWire {
  return {
    contourMappings: plan.contourMappings,
    costMicros: plan.costMicros,
  };
}

type MorphPairBuildContext = {
  manifest: Manifest;
  catalogue: Record<string, IconNodes>;
  vendoredCatalogue?: Record<string, IconNodes>;
  verifyAsset?: (canonicalName: string, expectedSvg: string) => void;
};

function buildMorphPairRecord(
  entry: PairManifestEntry,
  context: MorphPairBuildContext,
): GeneratedPairRecord {
  const { manifest, catalogue, vendoredCatalogue = {}, verifyAsset } = context;
  const canonicalFrom = canonicalIconName(entry.from, manifest);
  const canonicalTo = canonicalIconName(entry.to, manifest);
  const left = tryNormalizeIconGeometry(geometryInput(canonicalFrom, manifest, catalogue));
  const right = tryNormalizeIconGeometry(geometryInput(canonicalTo, manifest, catalogue));
  let planned: PlannedIconGeometryPair | null = null;
  let pairError: GeometryDiagnostic | null = null;

  if (left.ok && right.ok) {
    try {
      planned = planIconGeometryPairWithEndpoints(left.value, right.value);
    } catch (error) {
      if (!(error instanceof IconGeometryError)) {
        throw error;
      }
      pairError = diagnostic(error);
    }
  }

  if (entry.status !== "rejected" && (!planned || !left.ok || !right.ok)) {
    const reason =
      pairError ?? (!left.ok ? diagnostic(left.error) : !right.ok ? diagnostic(right.error) : null);
    throw new Error(
      "Non-rejected icon geometry pair " +
        entry.id +
        " must normalize and plan: " +
        (reason?.code ?? "unknown") +
        ".",
    );
  }

  const geometryPayload =
    planned && entry.status !== "rejected"
      ? {
          schemaVersion: ICON_GEOMETRY_SCHEMA_VERSION,
          normalizerVersion: ICON_GEOMETRY_NORMALIZER_VERSION,
          canonicalFrom,
          canonicalTo,
          left: toGeometryWire(planned.left),
          right: toGeometryWire(planned.right),
          plan: toPlanWire(planned.plan),
        }
      : null;
  const payloadBytes = geometryPayload
    ? Buffer.byteLength(JSON.stringify(geometryPayload), "utf8")
    : 0;
  if (payloadBytes > ICON_GEOMETRY_PAYLOAD_LIMIT) {
    throw new Error(
      "Icon geometry pair " +
        entry.id +
        " exceeds the " +
        ICON_GEOMETRY_PAYLOAD_LIMIT +
        "-byte payload limit.",
    );
  }

  const sourceDigestLeft = sha256(JSON.stringify(nodesFor(canonicalFrom, manifest, catalogue)));
  const sourceDigestRight = sha256(JSON.stringify(nodesFor(canonicalTo, manifest, catalogue)));
  const assetDigestLeft = sourceAssetDigest(
    canonicalFrom,
    manifest,
    catalogue,
    vendoredCatalogue,
    verifyAsset,
  );
  const assetDigestRight = sourceAssetDigest(
    canonicalTo,
    manifest,
    catalogue,
    vendoredCatalogue,
    verifyAsset,
  );
  const derivedDigest = geometryPayload ? sha256(JSON.stringify(geometryPayload)) : null;

  return {
    id: entry.id,
    authoredFrom: entry.from,
    authoredTo: entry.to,
    canonicalFrom,
    canonicalTo,
    semantic: entry.semantic,
    status: entry.status,
    sourceDigestLeft,
    sourceDigestRight,
    assetDigestLeft,
    assetDigestRight,
    normalizerVersion: ICON_GEOMETRY_NORMALIZER_VERSION,
    schemaVersion: ICON_GEOMETRY_SCHEMA_VERSION,
    qualityStatus: entry.quality.review,
    qualityNotes: entry.quality.notes,
    rejectionReason: entry.rejectionReason ?? null,
    topologyLeft: left.ok ? geometryTopology(left.value) : null,
    topologyRight: right.ok ? geometryTopology(right.value) : null,
    diagnostics: {
      left: left.ok ? null : diagnostic(left.error),
      right: right.ok ? null : diagnostic(right.error),
      pair: pairError,
    },
    geometryLeft: geometryPayload ? geometryPayload.left : null,
    geometryRight: geometryPayload ? geometryPayload.right : null,
    plan: geometryPayload ? geometryPayload.plan : null,
    derivedDigest,
    payloadBytes,
  };
}

export function buildMorphPairRegistry(options: {
  manifest: Manifest;
  catalogue: Record<string, IconNodes>;
  vendoredCatalogue?: Record<string, IconNodes>;
  morphPairManifest: PairManifest;
  noticeText: string;
  noticePath?: string;
  verifyAsset?: (canonicalName: string, expectedSvg: string) => void;
}): GeneratedPairRegistry {
  const {
    manifest,
    catalogue,
    vendoredCatalogue = {},
    morphPairManifest,
    noticeText,
    noticePath = "packages/render/assets/icons/LICENSE.txt",
    verifyAsset,
  } = options;
  validatePairManifestShape(morphPairManifest, manifest);
  if (!noticeText.includes("ISC License") || !noticeText.includes("MIT License")) {
    throw new Error("Icon geometry notice is missing or incomplete: " + noticePath + ".");
  }
  const pairs = morphPairManifest.pairs.map((entry) =>
    buildMorphPairRecord(entry, { manifest, catalogue, vendoredCatalogue, verifyAsset }),
  );
  const base = {
    schemaVersion: ICON_GEOMETRY_SCHEMA_VERSION,
    normalizerVersion: ICON_GEOMETRY_NORMALIZER_VERSION,
    source: {
      package: "lucide-static",
      version: manifest.lucideVersion,
      manifest: "packages/core/src/icons/default-icons.json",
    },
    notice: {
      id: ICON_GEOMETRY_NOTICE_ID,
      path: "packages/render/assets/icons/LICENSE.txt",
    },
    pairs,
  };
  return {
    ...base,
    registryDigest: sha256(JSON.stringify(base)),
  };
}

export function renderMorphPairModule(registry: GeneratedPairRegistry): string {
  return [
    "// Generated by scripts/build-default-icons.ts. Do not edit.",
    "export const ICON_GEOMETRY_REGISTRY = " + JSON.stringify(registry, null, 2) + " as const;",
    "",
  ].join("\n");
}

type GeometryWire = {
  schemaVersion: number;
  normalizerVersion: string;
  canonical: {
    contours: ReadonlyArray<{
      closed: boolean;
      segments: ReadonlyArray<readonly [number, number, number, number, boolean]>;
    }>;
  };
  sampled: {
    contours: ReadonlyArray<{
      closed: boolean;
      points: ReadonlyArray<readonly [number, number]>;
    }>;
  };
  topology: NormalizedIconGeometry["topology"];
  elementTypes: ReadonlyArray<string>;
};

type PlanWire = {
  costMicros: number;
  contourMappings: ReadonlyArray<{
    leftIndex: number;
    rightIndex: number;
    reversed: boolean;
    offset: number;
    costMicros: number;
  }>;
};

function rustString(value: string): string {
  return (
    '"' +
    value
      .replaceAll("\\", String.raw`\\`)
      .replaceAll('"', String.raw`\"`)
      .replaceAll("\r", String.raw`\r`)
      .replaceAll("\n", String.raw`\n`) +
    '"'
  );
}

function rustPoint(point: readonly [number, number]): string {
  return `GeometryPoint { x: ${point[0]}, y: ${point[1]} }`;
}

function rustOptionString(value: string | null): string {
  return value === null ? "None" : `Some(${rustString(value)})`;
}

function rustStatus(status: PairStatus): string {
  return `GeneratedPairStatus::${status.charAt(0).toUpperCase()}${status.slice(1)}`;
}

function rustStem(id: string): string {
  return id.replaceAll(/[^a-zA-Z0-9]+/g, "_").toUpperCase();
}

type RenderedRustBlock = { name: string; source: string };

function renderRustGeometry(
  geometry: GeometryWire,
  stem: string,
  side: "LEFT" | "RIGHT",
): RenderedRustBlock {
  const declarations: Array<string> = [];
  const contourNames: Array<string> = [];
  geometry.canonical.contours.forEach((contour, index) => {
    const segmentName = `ICON_GEOMETRY_${stem}_${side}_CONTOUR_${index}_SEGMENTS`;
    const sampleName = `ICON_GEOMETRY_${stem}_${side}_CONTOUR_${index}_SAMPLES`;
    const contourName = `ICON_GEOMETRY_${stem}_${side}_CONTOUR_${index}`;
    declarations.push(
      `static ${segmentName}: &[GeometrySegment] = &[${contour.segments
        .map(
          ([startX, startY, endX, endY, closing]) =>
            `GeometrySegment { start: ${rustPoint([startX, startY])}, end: ${rustPoint([endX, endY])}, closing: ${closing} }`,
        )
        .join(", ")}];`,
    );
    const sampledContour = geometry.sampled.contours[index];
    if (!sampledContour) {
      throw new Error(`Missing sampled contour ${index} for ${stem} ${side}.`);
    }
    declarations.push(
      `static ${sampleName}: &[GeometryPoint] = &[${sampledContour.points
        .map(rustPoint)
        .join(", ")}];`,
      `static ${contourName}: GeneratedGeometryContour = GeneratedGeometryContour { closed: ${contour.closed}, segments: ${segmentName}, samples: ${sampleName} };`,
    );
    contourNames.push(contourName);
  });
  const name = `ICON_GEOMETRY_${stem}_${side}`;
  declarations.push(
    `static ${name}: GeneratedIconGeometry = GeneratedIconGeometry { element_types: &[${geometry.elementTypes
      .map(rustString)
      .join(", ")}], contours: &[${contourNames.join(", ")}] };`,
  );
  return { name, source: declarations.join("\n") };
}

function renderRustPlan(plan: PlanWire, stem: string): RenderedRustBlock {
  const mappingName = `ICON_GEOMETRY_${stem}_MAPPINGS`;
  const name = `ICON_GEOMETRY_${stem}_PLAN`;
  const source = [
    `static ${mappingName}: &[GeneratedContourCorrespondence] = &[${plan.contourMappings
      .map(
        (mapping) =>
          `GeneratedContourCorrespondence { left_index: ${mapping.leftIndex}, right_index: ${mapping.rightIndex}, reversed: ${mapping.reversed}, offset: ${mapping.offset}, cost_micros: ${mapping.costMicros} }`,
      )
      .join(", ")}];`,
    `static ${name}: GeneratedIconGeometryPlan = GeneratedIconGeometryPlan { cost_micros: ${plan.costMicros}, contour_mappings: ${mappingName} };`,
  ].join("\n");
  return { name, source };
}

export function renderRustMorphRegistry(registry: GeneratedPairRegistry): string {
  const declarations: Array<string> = [];
  const entries = registry.pairs.map((pair) => {
    const stem = rustStem(pair.id);
    const left = pair.geometryLeft ? renderRustGeometry(pair.geometryLeft, stem, "LEFT") : null;
    const right = pair.geometryRight ? renderRustGeometry(pair.geometryRight, stem, "RIGHT") : null;
    const plan = pair.plan ? renderRustPlan(pair.plan, stem) : null;
    if (left) {
      declarations.push(left.source);
    }
    if (right) {
      declarations.push(right.source);
    }
    if (plan) {
      declarations.push(plan.source);
    }
    const diagnosticCode =
      pair.diagnostics.pair?.code ??
      pair.diagnostics.left?.code ??
      pair.diagnostics.right?.code ??
      null;
    return [
      "GeneratedIconGeometryPair {",
      `  id: ${rustString(pair.id)},`,
      `  authored_from: ${rustString(pair.authoredFrom)},`,
      `  authored_to: ${rustString(pair.authoredTo)},`,
      `  canonical_from: ${rustString(pair.canonicalFrom)},`,
      `  canonical_to: ${rustString(pair.canonicalTo)},`,
      `  semantic: ${rustString(pair.semantic)},`,
      `  status: ${rustStatus(pair.status)},`,
      `  source_digest_left: ${rustString(pair.sourceDigestLeft)},`,
      `  source_digest_right: ${rustString(pair.sourceDigestRight)},`,
      `  asset_digest_left: ${rustString(pair.assetDigestLeft)},`,
      `  asset_digest_right: ${rustString(pair.assetDigestRight)},`,
      `  normalizer_version: ${rustString(pair.normalizerVersion)},`,
      `  schema_version: ${pair.schemaVersion},`,
      `  quality_status: ${rustString(pair.qualityStatus)},`,
      `  quality_notes: ${rustString(pair.qualityNotes)},`,
      `  rejection_reason: ${rustOptionString(pair.rejectionReason)},`,
      `  diagnostic_code: ${rustOptionString(diagnosticCode)},`,
      `  derived_digest: ${rustOptionString(pair.derivedDigest)},`,
      `  payload_bytes: ${pair.payloadBytes},`,
      `  geometry_left: ${left ? `Some(&${left.name})` : "None"},`,
      `  geometry_right: ${right ? `Some(&${right.name})` : "None"},`,
      `  plan: ${plan ? `Some(&${plan.name})` : "None"},`,
      "}",
    ].join("\n");
  });

  return [
    "// Generated by scripts/build-default-icons.ts. Do not edit.",
    `pub(crate) const ICON_GEOMETRY_REGISTRY_SCHEMA_VERSION: u32 = ${registry.schemaVersion};`,
    `pub(crate) const ICON_GEOMETRY_NORMALIZER_VERSION: &str = ${rustString(registry.normalizerVersion)};`,
    `pub(crate) const ICON_GEOMETRY_SOURCE_PACKAGE: &str = ${rustString(registry.source.package)};`,
    `pub(crate) const ICON_GEOMETRY_SOURCE_VERSION: &str = ${rustString(registry.source.version)};`,
    `pub(crate) const ICON_GEOMETRY_SOURCE_MANIFEST: &str = ${rustString(registry.source.manifest)};`,
    `pub(crate) const ICON_GEOMETRY_NOTICE_ID: &str = ${rustString(registry.notice.id)};`,
    `pub(crate) const ICON_GEOMETRY_NOTICE_PATH: &str = ${rustString(registry.notice.path)};`,
    `pub(crate) const ICON_GEOMETRY_REGISTRY_DIGEST: &str = ${rustString(registry.registryDigest)};`,
    ...declarations,
    "",
    "pub(crate) static ICON_GEOMETRY_REGISTRY: &[GeneratedIconGeometryPair] = &[",
    entries,
    "];",
    "",
  ].join("\n");
}

function generatedFiles(root: string, extension: string): Array<string> {
  if (!existsSync(root)) {
    return [];
  }
  return readdirSync(root)
    .filter((name) => name.endsWith(extension))
    .map((name) => join(root, name));
}

function main(): void {
  const checkOnly = process.argv.includes("--check");
  const repoRoot = resolve(import.meta.dir, "..");
  const manifestPath = join(repoRoot, "packages/core/src/icons/default-icons.json");
  const tsRoot = join(repoRoot, "packages/core/src/icons");
  const moduleRoot = join(tsRoot, "icons");
  const svgRoot = join(repoRoot, "packages/render/assets/icons");
  const legacySvgRoot = join(repoRoot, "packages/gpui/preview/assets/icons");
  const morphPairManifestPath = join(tsRoot, "morph-pairs.json");
  const morphPairTsPath = join(tsRoot, "morph-pairs.generated.ts");
  const morphPairRustPath = join(
    repoRoot,
    "packages/contracts/components/src/icon_geometry.generated.rs",
  );
  const iconNoticePath = join(svgRoot, "LICENSE.txt");
  const requireFromRoot = createRequire(join(repoRoot, "package.json"));
  const cataloguePath = requireFromRoot.resolve("lucide-static/icon-nodes.json");
  const lucidePackagePath = requireFromRoot.resolve("lucide-static/package.json");

  const manifest = parseManifestJson(JSON.parse(readFileSync(manifestPath, "utf8")));
  const lucidePackageVersion = parseLucideVersion(
    JSON.parse(readFileSync(lucidePackagePath, "utf8")),
  );
  const vendoredCatalogue = parseCatalogueJson(
    JSON.parse(readFileSync(join(import.meta.dir, "lucide-1.57.0-vendored.json"), "utf8")),
  );
  const catalogue = {
    ...parseCatalogueJson(JSON.parse(readFileSync(cataloguePath, "utf8"))),
    ...vendoredCatalogue,
  };
  const morphPairManifest = parsePairManifestJson(
    JSON.parse(readFileSync(morphPairManifestPath, "utf8")),
  );

  const { canonicalNames, aliasNames, supportedNames } = validateDefaultIconManifest(
    manifest,
    catalogue,
    lucidePackageVersion,
  );

  if (!existsSync(iconNoticePath)) {
    throw new Error("Icon geometry notice is missing or incomplete: " + iconNoticePath + ".");
  }
  const noticeText = readFileSync(iconNoticePath, "utf8");

  const verifyAsset = checkOnly
    ? (canonicalName: string, expectedSvg: string) => {
        const assetPath = join(svgRoot, canonicalName + ".svg");
        if (!existsSync(assetPath)) {
          throw new Error("Missing generated icon asset " + assetPath + ".");
        }
        const actual = sha256(readFileSync(assetPath));
        const expectedDigest = sha256(expectedSvg);
        if (actual !== expectedDigest) {
          throw new Error("Icon geometry source-byte drift in " + assetPath + ".");
        }
      }
    : undefined;

  const morphPairRegistry = buildMorphPairRegistry({
    manifest,
    catalogue,
    vendoredCatalogue,
    morphPairManifest,
    noticeText,
    noticePath: iconNoticePath,
    verifyAsset,
  });

  const expected = new Map<string, string>();
  for (const name of supportedNames) {
    expected.set(join(moduleRoot, `${name}.ts`), renderModule(name, manifest, catalogue));
    expected.set(
      join(svgRoot, `${name}.svg`),
      renderSvg(name, manifest, catalogue, vendoredCatalogue),
    );
  }
  expected.set(join(tsRoot, "generated.ts"), renderIndex(supportedNames));
  expected.set(join(tsRoot, "aliases.generated.ts"), renderAliases(manifest.aliases));
  expected.set(morphPairTsPath, renderMorphPairModule(morphPairRegistry));
  expected.set(morphPairRustPath, renderRustMorphRegistry(morphPairRegistry));

  const actualModules = generatedFiles(moduleRoot, ".ts");
  const actualSvgs = generatedFiles(svgRoot, ".svg");
  const legacySvgs = generatedFiles(legacySvgRoot, ".svg");
  const stale = [...actualModules, ...actualSvgs, ...legacySvgs].filter(
    (path) => !expected.has(path),
  );
  const drift = [...expected].filter(([path, content]) => {
    try {
      return readFileSync(path, "utf8") !== content;
    } catch {
      return true;
    }
  });

  if (checkOnly) {
    if (stale.length > 0 || drift.length > 0) {
      const paths = [...stale, ...drift.map(([path]) => path)]
        .map((path) => path.replace(`${repoRoot}/`, ""))
        .sort();
      throw new Error(`Default icon artifacts are stale:\n${paths.join("\n")}`);
    }
  } else {
    mkdirSync(moduleRoot, { recursive: true });
    mkdirSync(svgRoot, { recursive: true });
    for (const path of stale) {
      unlinkSync(path);
    }
    for (const [path, content] of expected) {
      writeFileSync(path, content);
    }
  }

  console.log(
    `${checkOnly ? "Verified" : "Generated"} ${supportedNames.length} default icon names (${canonicalNames.length} canonical, ${aliasNames.length} aliases) from lucide-static ${manifest.lucideVersion}.`,
  );
}

if (import.meta.main) {
  main();
}
