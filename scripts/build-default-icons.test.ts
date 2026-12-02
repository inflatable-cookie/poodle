import { describe, expect, test } from "bun:test";
import {
  ICON_GEOMETRY_NORMALIZER_VERSION,
  ICON_GEOMETRY_SCHEMA_VERSION,
} from "../packages/core/src/icons/geometry";
import {
  buildMorphPairRegistry,
  canonicalIconName,
  escapeXml,
  exportName,
  nodesFor,
  parseCatalogueJson,
  parseLucideVersion,
  parseManifestJson,
  parsePairManifestJson,
  renderAliases,
  renderIndex,
  renderModule,
  renderMorphPairModule,
  renderRustMorphRegistry,
  renderSvg,
  validateDefaultIconManifest,
  validatePairManifestShape,
} from "./build-default-icons";
import type {
  GeneratedPairRegistry,
  IconNodes,
  Manifest,
  PairManifest,
} from "./build-default-icons";

const sampleCatalogue = {
  "arrow-down": [
    ["path", { d: "M12 5v14" }],
    ["path", { d: "m19 12-7 7-7-7" }],
  ],
  "arrow-up": [
    ["path", { d: "m5 12 7-7 7 7" }],
    ["path", { d: "M12 19V5" }],
  ],
  delete: [["path", { d: "M5 12h14" }]],
  minus: [["path", { d: "M5 12h14" }]],
  plus: [
    ["path", { d: "M5 12h14" }],
    ["path", { d: "M12 5v14" }],
  ],
  x: [
    ["path", { d: "M18 6 6 18" }],
    ["path", { d: "m6 6 12 12" }],
  ],
} satisfies Record<string, IconNodes>;

const sampleManifest: Manifest = {
  lucideVersion: "1.85.0",
  icons: ["arrow-down", "arrow-up", "delete", "minus", "plus", "x"],
  aliases: {
    "close-icon": "x",
    "down-arrow": "arrow-down",
  },
};

const VALID_NOTICE = "Includes ISC License (Lucide) and MIT License (Feather).";

function makeRejectedPair(id: string, from: string, to: string) {
  return {
    id,
    from,
    to,
    semantic: "test-state",
    status: "rejected" as const,
    rejectionReason: "Planted test rejection.",
    quality: {
      review: "rejected" as const,
      notes: "Retained as negative fixture.",
    },
  };
}

function makeValidPairManifest(): PairManifest {
  return {
    schemaVersion: ICON_GEOMETRY_SCHEMA_VERSION,
    normalizerVersion: ICON_GEOMETRY_NORMALIZER_VERSION,
    pairs: [
      {
        id: "pair-01-arrows",
        from: "down-arrow",
        to: "arrow-up",
        semantic: "directional-state",
        status: "candidate",
        quality: {
          review: "candidate",
          notes: "Plannable directional pair.",
        },
      },
      makeRejectedPair("pair-02", "arrow-down", "minus"),
      makeRejectedPair("pair-03", "arrow-down", "plus"),
      makeRejectedPair("pair-04", "arrow-down", "x"),
      makeRejectedPair("pair-05", "arrow-up", "minus"),
      makeRejectedPair("pair-06", "arrow-up", "plus"),
      makeRejectedPair("pair-07", "arrow-up", "x"),
      makeRejectedPair("pair-08", "minus", "plus"),
    ],
  };
}

describe("build-default-icons JSON parsers", () => {
  test("parseManifestJson accepts valid manifests and rejects malformed shapes", () => {
    expect(parseManifestJson(sampleManifest)).toEqual(sampleManifest);
    expect(() => parseManifestJson(null)).toThrow("Invalid default-icons.json manifest.");
    expect(() => parseManifestJson({ lucideVersion: "1.85.0", icons: [] })).toThrow(
      "Invalid default-icons.json manifest.",
    );
    expect(() => parseManifestJson({ lucideVersion: "1.85.0", icons: [], aliases: [] })).toThrow(
      "Invalid default-icons.json manifest.",
    );
  });

  test("parseLucideVersion extracts version string and rejects non-strings", () => {
    expect(parseLucideVersion({ version: "1.85.0" })).toBe("1.85.0");
    expect(() => parseLucideVersion({})).toThrow("Invalid lucide-static package.json.");
    expect(() => parseLucideVersion({ version: 185 })).toThrow(
      "Invalid lucide-static package.json.",
    );
  });

  test("parseCatalogueJson filters non-node entries and rejects non-objects", () => {
    expect(
      parseCatalogueJson({
        minus: [["path", { d: "M5 12h14", strokeWidth: 2 }], "bad", ["path", null]],
        ignored: "not-an-array",
      }),
    ).toEqual({
      minus: [["path", { d: "M5 12h14" }]],
    });
    expect(() => parseCatalogueJson([])).toThrow("Invalid lucide-static icon-nodes.json.");
  });

  test("parsePairManifestJson preserves rejectionReason only when present and rejects bad entries", () => {
    const pairManifest = makeValidPairManifest();
    expect(parsePairManifestJson(pairManifest)).toEqual(pairManifest);
    expect(() => parsePairManifestJson({ schemaVersion: "1" })).toThrow(
      "Invalid morph-pairs.json manifest.",
    );
    expect(() =>
      parsePairManifestJson({
        schemaVersion: 1,
        normalizerVersion: "1.0.0",
        pairs: [{ id: "bad" }],
      }),
    ).toThrow("Invalid morph-pairs.json pair entry.");
  });
});

describe("validateDefaultIconManifest", () => {
  test("returns sorted canonical, alias, and supported names for a valid manifest", () => {
    const result = validateDefaultIconManifest(sampleManifest, sampleCatalogue, "1.85.0");
    expect(result.canonicalNames).toEqual([
      "arrow-down",
      "arrow-up",
      "delete",
      "minus",
      "plus",
      "x",
    ]);
    expect(result.aliasNames).toEqual(["close-icon", "down-arrow"]);
    expect(result.supportedNames).toEqual([
      "arrow-down",
      "arrow-up",
      "close-icon",
      "delete",
      "down-arrow",
      "minus",
      "plus",
      "x",
    ]);
  });

  test("rejects version mismatch, unsorted lists, collisions, missing alias targets, and missing catalogue entries", () => {
    expect(() => validateDefaultIconManifest(sampleManifest, sampleCatalogue, "1.84.0")).toThrow(
      "Default icons require lucide-static 1.85.0; resolved 1.84.0.",
    );

    expect(() =>
      validateDefaultIconManifest(
        { ...sampleManifest, icons: ["x", "arrow-down"] },
        sampleCatalogue,
        "1.85.0",
      ),
    ).toThrow("Canonical default icon names must be sorted.");

    expect(() =>
      validateDefaultIconManifest(
        { ...sampleManifest, aliases: { z: "x", a: "x" } },
        sampleCatalogue,
        "1.85.0",
      ),
    ).toThrow("Default icon aliases must be sorted.");

    expect(() =>
      validateDefaultIconManifest(
        { ...sampleManifest, aliases: { "arrow-down": "arrow-up" } },
        sampleCatalogue,
        "1.85.0",
      ),
    ).toThrow("Default icon names and aliases must be unique.");

    expect(() =>
      validateDefaultIconManifest(
        { ...sampleManifest, aliases: { ghost: "nonexistent" } },
        sampleCatalogue,
        "1.85.0",
      ),
    ).toThrow("Alias ghost targets missing canonical icon nonexistent.");

    expect(() =>
      validateDefaultIconManifest(
        { ...sampleManifest, icons: [...sampleManifest.icons, "zz-missing"] },
        sampleCatalogue,
        "1.85.0",
      ),
    ).toThrow("Lucide has no icon named zz-missing.");
  });
});

describe("icon code and SVG rendering", () => {
  test("exportName converts kebab-case and avoids reserved words", () => {
    expect(exportName("arrow-left")).toBe("arrowLeft");
    expect(exportName("columns-2")).toBe("columns2");
    expect(exportName("delete")).toBe("deleteIcon");
    expect(exportName("export")).toBe("exportIcon");
  });

  test("nodesFor resolves aliases and fails on missing entries", () => {
    expect(nodesFor("close-icon", sampleManifest, sampleCatalogue)).toEqual(
      sampleCatalogue.x ?? [],
    );
    expect(() => nodesFor("missing", sampleManifest, sampleCatalogue)).toThrow(
      "Icon catalogue is missing missing (resolved from missing).",
    );
  });

  test("renderModule, renderIndex, and renderAliases emit deterministic TypeScript", () => {
    const mod = renderModule("delete", sampleManifest, sampleCatalogue);
    expect(mod).toContain('export const deleteIcon: IconNodes = [["path",{"d":"M5 12h14"}]];');

    const index = renderIndex(["arrow-down", "delete"]);
    expect(index).toContain('import { arrowDown } from "./icons/arrow-down";');
    expect(index).toContain('import { deleteIcon } from "./icons/delete";');
    expect(index).toContain('"delete": deleteIcon,');

    const aliases = renderAliases(sampleManifest.aliases);
    expect(aliases).toContain('"close-icon": "x"');
  });

  test("escapeXml and renderSvg escape attributes and stamp vendored version when applicable", () => {
    expect(escapeXml('a & "b" <c>')).toBe("a &amp; &quot;b&quot; &lt;c&gt;");
    const escapedCatalogue = {
      ...sampleCatalogue,
      "arrow-down": [["path", { d: "M0 0", "data-note": 'a & "b"' }]],
    } satisfies Record<string, IconNodes>;
    const regularSvg = renderSvg("arrow-down", sampleManifest, escapedCatalogue, {});
    expect(regularSvg).toContain("lucide-static v1.85.0 - ISC");
    expect(regularSvg).toContain('data-note="a &amp; &quot;b&quot;"');

    const vendoredSvg = renderSvg("down-arrow", sampleManifest, escapedCatalogue, {
      "arrow-down": escapedCatalogue["arrow-down"] ?? [],
    });
    expect(vendoredSvg).toContain("lucide-static v1.57.0 - ISC");
  });
});

describe("morph pair validation and registry rendering", () => {
  test("canonicalIconName resolves aliases and rejects cycles and unknown icons", () => {
    expect(canonicalIconName("down-arrow", sampleManifest)).toBe("arrow-down");
    expect(() =>
      canonicalIconName("a", {
        lucideVersion: "1.85.0",
        icons: [],
        aliases: { a: "b", b: "a" },
      }),
    ).toThrow("Icon alias cycle includes a.");
    expect(() => canonicalIconName("unknown", sampleManifest)).toThrow(
      "Icon geometry pair references unknown icon unknown.",
    );
  });

  test("validatePairManifestShape enforces bounds, sorting, uniqueness, and review state", () => {
    const base = makeValidPairManifest();
    expect(() => validatePairManifestShape(base, sampleManifest)).not.toThrow();

    expect(() => validatePairManifestShape({ ...base, schemaVersion: 99 }, sampleManifest)).toThrow(
      "Icon geometry pair schema 99 is unsupported.",
    );

    expect(() =>
      validatePairManifestShape({ ...base, normalizerVersion: "0.0.1" }, sampleManifest),
    ).toThrow("Icon geometry normalizer 0.0.1 is unsupported.");

    expect(() =>
      validatePairManifestShape({ ...base, pairs: base.pairs.slice(0, 3) }, sampleManifest),
    ).toThrow("Icon geometry pair manifest must contain 8–12 entries.");

    const unsorted = makeValidPairManifest();
    unsorted.pairs.reverse();
    expect(() => validatePairManifestShape(unsorted, sampleManifest)).toThrow(
      "Icon geometry pair ids must be sorted.",
    );

    const selfPair = makeValidPairManifest();
    const first = selfPair.pairs[0];
    if (first !== undefined) {
      first.to = "arrow-down"; // down-arrow aliases to arrow-down
    }
    expect(() => validatePairManifestShape(selfPair, sampleManifest)).toThrow(
      "resolves to a self-pair.",
    );

    const reversedDuplicate = makeValidPairManifest();
    const second = reversedDuplicate.pairs[1];
    if (second !== undefined) {
      second.from = "arrow-up";
      second.to = "arrow-down";
    }
    expect(() => validatePairManifestShape(reversedDuplicate, sampleManifest)).toThrow(
      "duplicates or reverses another pair.",
    );

    const missingReason = makeValidPairManifest();
    const secondRejected = missingReason.pairs[1];
    if (secondRejected !== undefined) {
      delete secondRejected.rejectionReason;
    }
    expect(() => validatePairManifestShape(missingReason, sampleManifest)).toThrow(
      "needs a reason.",
    );

    const acceptedPair = makeValidPairManifest();
    const acceptedFirst = acceptedPair.pairs[0];
    if (acceptedFirst !== undefined) {
      acceptedFirst.status = "accepted";
      acceptedFirst.quality.review = "accepted";
    }
    expect(() => validatePairManifestShape(acceptedPair, sampleManifest)).toThrow(
      "human visual-review gate",
    );
  });

  test("buildMorphPairRegistry, renderMorphPairModule, and renderRustMorphRegistry produce deterministic outputs", () => {
    const morphPairManifest = makeValidPairManifest();
    const registry: GeneratedPairRegistry = buildMorphPairRegistry({
      manifest: sampleManifest,
      catalogue: sampleCatalogue,
      morphPairManifest,
      noticeText: VALID_NOTICE,
    });

    expect(registry.pairs).toHaveLength(8);
    expect(registry.pairs[0]?.canonicalFrom).toBe("arrow-down");
    expect(registry.pairs[0]?.plan).not.toBeNull();
    expect(registry.pairs[1]?.plan).toBeNull();
    expect(registry.registryDigest).toMatch(/^[0-9a-f]{64}$/);

    const tsSource = renderMorphPairModule(registry);
    expect(tsSource).toContain("export const ICON_GEOMETRY_REGISTRY = ");
    expect(tsSource).toContain(registry.registryDigest);

    const rustSource = renderRustMorphRegistry(registry);
    expect(rustSource).toContain("pub(crate) static ICON_GEOMETRY_REGISTRY:");
    expect(rustSource).toContain(`"${registry.registryDigest}"`);
    expect(rustSource).toContain("GeneratedPairStatus::Candidate");
    expect(rustSource).toContain("GeneratedPairStatus::Rejected");

    expect(() =>
      buildMorphPairRegistry({
        manifest: sampleManifest,
        catalogue: sampleCatalogue,
        morphPairManifest,
        noticeText: "Incomplete notice",
        noticePath: "fixture/LICENSE.txt",
      }),
    ).toThrow("Icon geometry notice is missing or incomplete: fixture/LICENSE.txt.");

    const curveCatalogue = {
      ...sampleCatalogue,
      "arrow-up": [["path", { d: "M2 12c0 5 10 5 10 0" }]],
    } satisfies Record<string, IconNodes>;
    expect(() =>
      buildMorphPairRegistry({
        manifest: sampleManifest,
        catalogue: curveCatalogue,
        morphPairManifest,
        noticeText: VALID_NOTICE,
      }),
    ).toThrow("must normalize and plan:");
  });
});
