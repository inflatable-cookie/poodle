import { createHash } from "node:crypto";
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { readScenario } from "../../test/nucleus-a11y/contract";
import { GEOMETRY, PIXELS, ROLES } from "../../test/visual/button-comparison/policy";
import {
  assertV1Metrics,
  NUCLEUS_RECEIPT_SCHEMA,
  NUCLEUS_V1_BUNDLE_DIR,
  NUCLEUS_V1_BUNDLE_SCHEMA,
  NUCLEUS_V1_CHANNELS,
  NUCLEUS_V1_DIRECTORY_SHA256,
  NUCLEUS_V1_LAB_CLOSEOUT_COMMIT,
  NUCLEUS_V1_LAB_MERGE_COMMIT,
  NUCLEUS_V1_PAIRS,
  NUCLEUS_V1_POODLE_PIN,
  NUCLEUS_V1_REPORT_FILE,
  NUCLEUS_V1_REPORT_SHA256,
  NUCLEUS_V1_RUN_ID,
  NUCLEUS_V1_RUNTIMES,
  NUCLEUS_V1_STATES,
  NUCLEUS_V1_SUMMARY_FILE,
  NUCLEUS_V1_SUMMARY_SHA256,
  NUCLEUS_V1_VALIDATOR_VERSION,
} from "./nucleus-schema";
import type {
  NucleusEntry,
  NucleusManifest,
  NucleusV1Receipt,
  NucleusVisualBundle,
  NucleusVisualChannelVerdict,
  NucleusVisualFinding,
  NucleusVisualPairVerdict,
} from "./nucleus-schema";
import { ROOT, sha256Hex } from "./repository";
import { assert, assertArray, isJsonObject } from "./schema";

/// g17.001: the live Poodle scenario behind each Lab cohort slug. The mapping
/// is derived, never assumed: a manifest row claims exactly one scenario file
/// whose committed component and scenario id match the row.
export type V1ScenarioMap = Map<string, { component: string; scenario_id: string }>;

export function nucleusV1ScenarioMap(root = ROOT): V1ScenarioMap {
  const map: V1ScenarioMap = new Map();
  const directory = path.join(root, "test/nucleus-a11y/scenarios");
  for (const file of readdirSync(directory)
    .filter((entry) => entry.endsWith(".json"))
    .sort()) {
    const stem = file.slice(0, -".json".length);
    const loaded = readScenario(root, stem);
    map.set(stem, {
      component: loaded.scenario.component,
      scenario_id: loaded.scenario.scenario_id,
    });
  }
  return map;
}

export type ValidatedV1Bundle = {
  slugs: Array<string>;
  fixtures: Array<string>;
  pairs: Array<NucleusVisualPairVerdict>;
  pairByKey: Map<string, NucleusVisualPairVerdict>;
  slugByComponent: Map<string, string>;
  findingCount: number;
  pairsOk: number;
};

function v1SlugOf(fixture: unknown): string | undefined {
  if (typeof fixture !== "string") {
    return undefined;
  }
  const match = fixture.match(/^cohort\/([a-z0-9-]+)\/(initial|after-actions)$/);
  return match?.[1];
}

function assertV1Policy(policy: unknown, errors: Array<string>): void {
  if (!isJsonObject(policy)) {
    errors.push("bundle policy must be an object");
    return;
  }
  for (const [table, expected] of [
    ["GEOMETRY", GEOMETRY],
    ["ROLES", ROLES],
    ["PIXELS", PIXELS],
  ] as const) {
    const actual = policy[table];
    if (!isJsonObject(actual)) {
      errors.push(`bundle policy ${table} must be an object`);
      continue;
    }
    for (const [key, value] of Object.entries(expected)) {
      assert(
        actual[key] === value,
        `bundle policy ${table}.${key} differs from the fixed g15.047 table`,
        errors,
      );
    }
    assert(
      Object.keys(actual).length === Object.keys(expected).length,
      `bundle policy ${table} carries unexpected keys beside the fixed g15.047 table`,
      errors,
    );
  }
  assert(
    Object.keys(policy).length === 3,
    "bundle policy must carry exactly GEOMETRY, ROLES, and PIXELS",
    errors,
  );
}

/// g17.001: fail-closed validation of the imported Lab bundle document. The
/// document is trusted only after: pinned Lab and Poodle identity, the fixed
/// g15.047 tolerance table, 174 captures with two agreeing repeats and proved
/// foreground, a bijective slug/scenario/manifest mapping, 116 verdicts that
/// cover every implied pair with ok agreeing with every channel, and verdict
/// counts that recompute exactly.
export function validateV1BundleDocument(
  document: unknown,
  scenarios: V1ScenarioMap,
  manifest: NucleusManifest,
): ValidatedV1Bundle {
  const errors: Array<string> = [];
  if (!isJsonObject(document)) {
    throw new Error("bundle summary must be an object");
  }
  assert(
    document.schema === NUCLEUS_V1_BUNDLE_SCHEMA,
    `bundle schema is not ${NUCLEUS_V1_BUNDLE_SCHEMA}`,
    errors,
  );
  assert(document.lane === "cohort", "bundle lane is not cohort", errors);
  assert(document.runId === NUCLEUS_V1_RUN_ID, `bundle run id is not ${NUCLEUS_V1_RUN_ID}`, errors);
  assert(document.closedBatch === true, "bundle is not a closed batch", errors);
  const manifestBlock = isJsonObject(document.manifest) ? document.manifest : undefined;
  assert(manifestBlock?.fixtures === 58, "bundle manifest does not cover 58 fixtures", errors);
  const poodle =
    isJsonObject(document.sources) && isJsonObject(document.sources.poodle)
      ? document.sources.poodle
      : undefined;
  assert(
    poodle?.commit === NUCLEUS_V1_POODLE_PIN,
    `bundle Poodle pin is not ${NUCLEUS_V1_POODLE_PIN}`,
    errors,
  );
  assertV1Policy(document.policy, errors);

  const slugToEntry = new Map<string, NucleusEntry>();
  for (const entry of manifest.components) {
    const matches = [...scenarios.entries()].filter(
      ([, identity]) =>
        identity.component === entry.name && identity.scenario_id === entry.scenario_id,
    );
    assert(
      matches.length === 1,
      `${entry.name} maps to ${matches.length} scenario files, expected exactly one`,
      errors,
    );
    if (matches.length === 1 && matches[0] !== undefined) {
      const stem = matches[0][0];
      assert(
        !slugToEntry.has(stem),
        `scenario ${stem} is claimed by more than one manifest row`,
        errors,
      );
      slugToEntry.set(stem, entry);
    }
  }

  const slugs = new Set<string>();
  const seenCaptures = new Set<string>();
  if (assertArray(document.captures, "bundle captures", errors)) {
    assert(
      document.captures.length === 174,
      `bundle carries ${document.captures.length} captures, expected 174`,
      errors,
    );
    document.captures.forEach((capture, index) => {
      const label = `bundle captures[${index}]`;
      if (!isJsonObject(capture)) {
        errors.push(`${label} must be an object`);
        return;
      }
      const slug = v1SlugOf(capture.fixture);
      assert(
        slug !== undefined,
        `${label} fixture is not a cohort initial/after-actions id: ${String(capture.fixture)}`,
        errors,
      );
      if (slug !== undefined) {
        slugs.add(slug);
      }
      assert(
        typeof capture.runtime === "string" &&
          (NUCLEUS_V1_RUNTIMES as ReadonlyArray<string>).includes(capture.runtime),
        `${label} runtime must be svelte, react, or gpui`,
        errors,
      );
      assert(
        typeof capture.pngSha256 === "string" && /^[0-9a-f]{64}$/.test(capture.pngSha256),
        `${label} pngSha256 must be 64 lowercase hex characters`,
        errors,
      );
      const repeats = isJsonObject(capture.repeats) ? capture.repeats : undefined;
      const hashes = Array.isArray(repeats?.sha256)
        ? (repeats?.sha256 as Array<unknown>)
        : undefined;
      assert(repeats?.count === 2, `${label} must carry exactly two repeats`, errors);
      assert(
        hashes !== undefined &&
          hashes.length === 2 &&
          hashes.every((hash) => hash === capture.pngSha256),
        `${label} repeats do not agree exactly with the capture hash`,
        errors,
      );
      assert(repeats?.agreedExactly === true, `${label} repeats did not agree exactly`, errors);
      const foreground = isJsonObject(capture.foreground) ? capture.foreground : undefined;
      assert(foreground?.verdict === "proved", `${label} lacks proved foreground evidence`, errors);
      const key = `${String(capture.fixture)}|${String(capture.runtime)}`;
      assert(!seenCaptures.has(key), `${label} duplicates capture ${key}`, errors);
      seenCaptures.add(key);
    });
  }
  assert(slugs.size === 29, `bundle covers ${slugs.size} cohort slugs, expected 29`, errors);
  for (const slug of slugs) {
    assert(scenarios.has(slug), `bundle slug ${slug} has no Poodle scenario file`, errors);
    assert(slugToEntry.has(slug), `bundle slug ${slug} maps to no manifest row`, errors);
    for (const runtime of NUCLEUS_V1_RUNTIMES) {
      assert(
        seenCaptures.has(`cohort/${slug}/initial|${runtime}`) &&
          seenCaptures.has(`cohort/${slug}/after-actions|${runtime}`),
        `bundle lacks a ${runtime} capture for slug ${slug}`,
        errors,
      );
    }
  }
  for (const [stem] of slugToEntry) {
    assert(slugs.has(stem), `manifest scenario ${stem} has no bundle coverage`, errors);
  }

  const pairs: Array<NucleusVisualPairVerdict> = [];
  const pairByKey = new Map<string, NucleusVisualPairVerdict>();
  let findingCount = 0;
  if (assertArray(document.comparisons, "bundle comparisons", errors)) {
    document.comparisons.forEach((comparison, index) => {
      const label = `bundle comparisons[${index}]`;
      if (!isJsonObject(comparison)) {
        errors.push(`${label} must be an object`);
        return;
      }
      const slug = v1SlugOf(comparison.fixture);
      assert(
        slug !== undefined && slugs.has(slug),
        `${label} names a fixture absent from the bundle captures: ${String(comparison.fixture)}`,
        errors,
      );
      assert(
        comparison.pair === "svelte-react" || comparison.pair === "svelte-gpui",
        `${label} pair must be svelte-react or svelte-gpui`,
        errors,
      );
      assert(typeof comparison.ok === "boolean", `${label} ok must be a boolean`, errors);
      const key = `${String(comparison.fixture)}|${String(comparison.pair)}`;
      assert(!pairByKey.has(key), `${label} duplicates pair verdict ${key}`, errors);
      if (!isJsonObject(comparison.channels)) {
        errors.push(`${label} channels must be an object`);
        return;
      }
      const channels = comparison.channels;
      assert(
        Object.keys(channels).length === NUCLEUS_V1_CHANNELS.length &&
          NUCLEUS_V1_CHANNELS.every((channel) => Object.hasOwn(channels, channel)),
        `${label} channels must be exactly dimensions, geometry, roles, and pixels`,
        errors,
      );
      let pairOk = true;
      const parsedChannels = new Map<
        (typeof NUCLEUS_V1_CHANNELS)[number],
        NucleusVisualChannelVerdict
      >();
      for (const channel of NUCLEUS_V1_CHANNELS) {
        const verdict = channels[channel];
        const channelLabel = `${label} channels ${channel}`;
        if (!isJsonObject(verdict)) {
          errors.push(`${channelLabel} must be an object`);
          pairOk = false;
          continue;
        }
        assertV1Metrics(verdict.metrics, channelLabel, channel === "pixels", errors);
        if (!assertArray(verdict.findings, `${channelLabel} findings`, errors)) {
          pairOk = false;
          continue;
        }
        const parsedFindings: Array<NucleusVisualFinding> = [];
        for (const [findingIndex, finding] of verdict.findings.entries()) {
          if (!isJsonObject(finding)) {
            errors.push(`${channelLabel} findings[${findingIndex}] must be an object`);
            pairOk = false;
            continue;
          }
          assert(
            finding.channel === channel,
            `${channelLabel} findings[${findingIndex}] belongs to a different channel`,
            errors,
          );
          assert(
            typeof finding.subject === "string" && finding.subject.length > 0,
            `${channelLabel} findings[${findingIndex}] subject must be a non-empty string`,
            errors,
          );
          assert(
            typeof finding.detail === "string" && finding.detail.length > 0,
            `${channelLabel} findings[${findingIndex}] detail must be a non-empty string`,
            errors,
          );
          if (typeof finding.subject === "string" && typeof finding.detail === "string") {
            parsedFindings.push({ channel, subject: finding.subject, detail: finding.detail });
          }
          findingCount += 1;
        }
        if (verdict.status === "pass" && verdict.findings.length > 0) {
          errors.push(`${channelLabel} passes but carries findings`);
          pairOk = false;
        }
        if (verdict.status === "fail" && verdict.findings.length === 0) {
          errors.push(`${channelLabel} fails but carries no finding`);
          pairOk = false;
        }
        if (verdict.status !== "pass") {
          pairOk = false;
        }
        const channelVerdict: NucleusVisualChannelVerdict = {
          status: verdict.status === "pass" ? "pass" : "fail",
          findings: parsedFindings,
        };
        if (
          isJsonObject(verdict.metrics) &&
          typeof verdict.metrics.differingPixels === "number" &&
          typeof verdict.metrics.totalPixels === "number" &&
          typeof verdict.metrics.ratio === "number"
        ) {
          channelVerdict.metrics = {
            differingPixels: verdict.metrics.differingPixels,
            totalPixels: verdict.metrics.totalPixels,
            ratio: verdict.metrics.ratio,
          };
        }
        parsedChannels.set(channel, channelVerdict);
      }
      assert(comparison.ok === pairOk, `${label} ok does not agree with its channels`, errors);
      const dimensions = parsedChannels.get("dimensions");
      const geometry = parsedChannels.get("geometry");
      const roles = parsedChannels.get("roles");
      const pixels = parsedChannels.get("pixels");
      if (
        typeof comparison.fixture === "string" &&
        (comparison.pair === "svelte-react" || comparison.pair === "svelte-gpui") &&
        typeof comparison.ok === "boolean" &&
        dimensions &&
        geometry &&
        roles &&
        pixels
      ) {
        const verdict: NucleusVisualPairVerdict = {
          fixture: comparison.fixture,
          pair: comparison.pair,
          ok: comparison.ok,
          channels: { dimensions, geometry, roles, pixels },
        };
        pairs.push(verdict);
        pairByKey.set(key, verdict);
      }
    });
  }
  for (const slug of slugs) {
    for (const state of NUCLEUS_V1_STATES) {
      for (const pair of NUCLEUS_V1_PAIRS) {
        assert(
          pairByKey.has(`cohort/${slug}/${state}|${pair}`),
          `bundle lacks pair verdict cohort/${slug}/${state} ${pair}`,
          errors,
        );
      }
    }
  }
  assert(
    pairs.length === 116,
    `bundle carries ${pairs.length} pair verdicts, expected 116`,
    errors,
  );
  const pairsOk = pairs.filter((pair) => pair.ok).length;
  const verdictBlock = isJsonObject(document.verdict) ? document.verdict : undefined;
  assert(
    verdictBlock?.capturesAdmitted === 174,
    "bundle verdict capturesAdmitted does not recompute to 174",
    errors,
  );
  assert(
    verdictBlock?.pairsCompared === 116,
    "bundle verdict pairsCompared does not recompute to 116",
    errors,
  );
  assert(
    verdictBlock?.pairsOk === pairsOk,
    "bundle verdict pairsOk does not match the verdicts",
    errors,
  );
  assert(
    verdictBlock?.findings === findingCount,
    "bundle verdict findings do not match the retained findings",
    errors,
  );
  const encoded = JSON.stringify(document);
  assert(
    !encoded.includes("/Users/") && !encoded.includes("/private/"),
    "bundle summary names a machine path",
    errors,
  );
  if (errors.length > 0) {
    throw new Error(errors.join("\n"));
  }
  pairs.sort((left, right) =>
    left.fixture < right.fixture
      ? -1
      : left.fixture > right.fixture
        ? 1
        : left.pair < right.pair
          ? -1
          : 1,
  );
  const fixtures = [...slugs]
    .sort()
    .flatMap((slug) => NUCLEUS_V1_STATES.map((state) => `cohort/${slug}/${state}`));
  const slugByComponent = new Map<string, string>();
  for (const [stem, entry] of slugToEntry) {
    slugByComponent.set(entry.name, stem);
  }
  return {
    slugs: [...slugs].sort(),
    fixtures,
    pairs,
    pairByKey,
    slugByComponent,
    findingCount,
    pairsOk,
  };
}

/// g17.001: the Lab directory hash the citing card records. SHA-256 over each
/// file's relative path and content hash in sorted path order, mirroring the
/// Lab validator: any byte changed, added, or removed changes the digest.
export type V1DirectoryHash = { sha256: string; files: Array<{ path: string; sha256: string }> };
export type LoadedV1Bundle = { bundle: ValidatedV1Bundle; summarySha256: string };

export function v1DirectoryHash(root: string, dir = NUCLEUS_V1_BUNDLE_DIR): V1DirectoryHash {
  const absolute = path.join(root, dir);
  const out: Array<string> = [];
  const walk = (current: string): void => {
    for (const entry of readdirSync(current).sort()) {
      const full = path.join(current, entry);
      if (lstatSync(full).isDirectory()) {
        walk(full);
      } else {
        out.push(path.relative(absolute, full).split(path.sep).join("/"));
      }
    }
  };
  walk(absolute);
  out.sort();
  const files = out.map((relativePath) => ({
    path: relativePath,
    sha256: sha256Hex(readFileSync(path.join(absolute, relativePath))),
  }));
  const digest = createHash("sha256");
  for (const file of files) {
    digest.update(`${file.path}\0${file.sha256}\n`);
  }
  return { sha256: digest.digest("hex"), files };
}

function readV1BundleFile(root: string, file: string, expectedSha256: string): string {
  const relativePath = `${NUCLEUS_V1_BUNDLE_DIR}/${file}`;
  const filePath = path.join(root, relativePath);
  if (!existsSync(filePath)) {
    throw new Error(`imported bundle file is missing: ${relativePath}`);
  }
  const content = readFileSync(filePath, "utf8");
  const actual = sha256Hex(content);
  if (actual !== expectedSha256) {
    throw new Error(`imported bundle file does not match the Lab bytes: ${relativePath}`);
  }
  return content;
}

/// g17.001: import validation for the copied Lab bundle. Re-hashes every
/// imported byte and refuses the import unless the directory hash, validator
/// version, and document contents still identify the named Lab run.
export function readValidatedV1Bundle(root: string, manifest: NucleusManifest): LoadedV1Bundle {
  readV1BundleFile(root, NUCLEUS_V1_REPORT_FILE, NUCLEUS_V1_REPORT_SHA256);
  const summary = readV1BundleFile(root, NUCLEUS_V1_SUMMARY_FILE, NUCLEUS_V1_SUMMARY_SHA256);
  const hashed = v1DirectoryHash(root);
  if (hashed.sha256 !== NUCLEUS_V1_DIRECTORY_SHA256) {
    throw new Error(
      `imported bundle directory hash ${hashed.sha256} is not the cited Lab bundle ${NUCLEUS_V1_DIRECTORY_SHA256}`,
    );
  }
  let document: unknown;
  try {
    document = JSON.parse(summary);
  } catch {
    throw new Error(
      `imported bundle summary does not parse: ${NUCLEUS_V1_BUNDLE_DIR}/${NUCLEUS_V1_SUMMARY_FILE}`,
    );
  }
  return {
    bundle: validateV1BundleDocument(document, nucleusV1ScenarioMap(root), manifest),
    summarySha256: NUCLEUS_V1_SUMMARY_SHA256,
  };
}

function expectedV1BundleBlock(summarySha256: string): NucleusVisualBundle {
  return {
    dir: NUCLEUS_V1_BUNDLE_DIR,
    directory_sha256: NUCLEUS_V1_DIRECTORY_SHA256,
    summary_sha256: summarySha256,
    lab_merge_commit: NUCLEUS_V1_LAB_MERGE_COMMIT,
    lab_closeout_commit: NUCLEUS_V1_LAB_CLOSEOUT_COMMIT,
    run_id: NUCLEUS_V1_RUN_ID,
    validator_version: NUCLEUS_V1_VALIDATOR_VERSION,
    poodle_pin: NUCLEUS_V1_POODLE_PIN,
  };
}

/// g17.001: derive one V1 receipt per covered manifest row. Only rows the
/// validated bundle covers are emitted; unknown, duplicate, missing, or
/// mismatched scenario/fixture identities refuse the whole batch.
export function deriveV1Receipts(
  bundle: ValidatedV1Bundle,
  manifest: NucleusManifest,
  summarySha256: string,
): Array<NucleusV1Receipt> {
  const lab_bundle = expectedV1BundleBlock(summarySha256);
  return manifest.components.map((entry) => {
    const slug = bundle.slugByComponent.get(entry.name);
    if (slug === undefined) {
      throw new Error(`${entry.name} has no validated bundle coverage`);
    }
    const fixtures = NUCLEUS_V1_STATES.map((state) => `cohort/${slug}/${state}`);
    const pairs = fixtures.flatMap((fixture) =>
      NUCLEUS_V1_PAIRS.map((pair) => {
        const verdict = bundle.pairByKey.get(`${fixture}|${pair}`);
        if (verdict === undefined) {
          throw new Error(`bundle lacks pair verdict ${fixture} ${pair}`);
        }
        return verdict;
      }),
    );
    const finding_count = pairs.reduce(
      (count, pair) =>
        count +
        NUCLEUS_V1_CHANNELS.reduce(
          (channelCount, channel) => channelCount + pair.channels[channel].findings.length,
          0,
        ),
      0,
    );
    return {
      schema: NUCLEUS_RECEIPT_SCHEMA,
      component: entry.name,
      scenario_id: entry.scenario_id,
      proof_level: "V1",
      outcome: "compared",
      lab_bundle: { ...lab_bundle },
      fixtures,
      pairs,
      finding_count,
    };
  });
}

export function validateV1Receipt(
  receipt: NucleusV1Receipt,
  manifest: NucleusManifest,
  root: string,
  errors: Array<string>,
): void {
  assert(receipt.schema === NUCLEUS_RECEIPT_SCHEMA, "receipt schema is not current", errors);
  assert(receipt.outcome === "compared", "a V1 receipt outcome is compared, never passed", errors);
  assert(
    Object.hasOwn(receipt, "production_path_observation") === false,
    "a V1 receipt carries no mounted production-path observation; V1 proof level requires the Lab visual block",
    errors,
  );
  const expectedBundle = expectedV1BundleBlock(NUCLEUS_V1_SUMMARY_SHA256);
  assert(
    JSON.stringify(receipt.lab_bundle) === JSON.stringify(expectedBundle),
    "receipt Lab bundle identity does not match the cited run",
    errors,
  );
  let expected: Array<NucleusV1Receipt> | undefined;
  try {
    const loaded = readValidatedV1Bundle(root, manifest);
    expected = deriveV1Receipts(loaded.bundle, manifest, loaded.summarySha256);
  } catch (error) {
    errors.push(
      `V1 bundle revalidation failed: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`,
    );
  }
  if (expected !== undefined) {
    const match = expected.find((candidate) => candidate.component === receipt.component);
    assert(
      match !== undefined,
      `receipt component has no validated V1 coverage: ${receipt.component}`,
      errors,
    );
    if (match !== undefined) {
      assert(
        receipt.scenario_id === match.scenario_id,
        `${receipt.component} receipt scenario does not match the manifest`,
        errors,
      );
      assert(
        JSON.stringify(receipt) === JSON.stringify(match),
        `${receipt.component} V1 receipt does not match the validated Lab bundle derivation`,
        errors,
      );
    }
  }
  const encoded = JSON.stringify(receipt);
  assert(
    !encoded.includes("/Users/") &&
      !encoded.includes("/private/") &&
      !encoded.includes("timestamp"),
    "receipt contains a machine path or timestamp",
    errors,
  );
}
