import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { envelopeSegmentValueAt, normalizeEnvelopePoints } from "../src/audio/envelope";
import { linearValueLaw } from "../src/audio/laws";
import {
  createModMatrixContext,
  modMatrixTransition,
  modMatrixVisualState,
} from "../src/audio/mod-matrix";
import {
  createDragNumberContext,
  createKnobContext,
  dragNumberTransition,
  knobTransition,
  type AudioValueEvent,
} from "../src/audio/value-controls";
import { validateUploadFile } from "../src/file-upload";
import {
  historyCenterDefaultContext,
  historyCenterTransition,
  historyCenterVisibleRows,
  type HistoryCenterEvent,
  type HistoryCenterState,
  type HistoryPathPage,
} from "../src/history-center";
import { licenceStatusView, type LicenceUsability } from "../src/licence";
import { popoverTransition } from "../src/popover";
import { tabsTransition } from "../src/tabs";
import {
  updateDownloadLabel,
  updateRejectionMessage,
  updateRejectionRetry,
  updateStatusView,
  type UpdateAvailabilityProjection,
  type UpdateRejectionCode,
} from "../src/update";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Read unknown JSON at the fixture boundary, with the case name in every field path. */
class Fixture {
  constructor(
    readonly value: unknown,
    readonly path: string,
  ) {}

  assertEqual(actual: unknown): void {
    expect(actual, this.path).toStrictEqual(this.value);
  }

  fail(message: string): never {
    throw new Error(`${this.path}: ${message}`);
  }

  shape(...fields: string[]): this {
    if (!isObject(this.value)) this.fail("expected an object");
    for (const key of Object.keys(this.value)) {
      if (!fields.includes(key)) this.fail(`unknown field ${key}`);
    }
    return this;
  }

  optional(key: string): Fixture | undefined {
    if (!isObject(this.value)) this.fail("expected an object");
    return Object.hasOwn(this.value, key)
      ? new Fixture(this.value[key], `${this.path}.${key}`)
      : undefined;
  }

  get(key: string): Fixture {
    return this.optional(key) ?? this.fail(`missing field ${key}`);
  }

  array(): Fixture[] {
    if (!Array.isArray(this.value)) this.fail("expected an array");
    return Array.from(
      this.value,
      (item: unknown, index) => new Fixture(item, `${this.path}[${index}]`),
    );
  }

  string(): string {
    if (typeof this.value !== "string") this.fail("expected a string");
    return this.value;
  }

  bool(): boolean {
    if (typeof this.value !== "boolean") this.fail("expected a boolean");
    return this.value;
  }

  number(): number {
    if (typeof this.value !== "number" || !Number.isFinite(this.value)) {
      this.fail("expected a finite number");
    }
    return this.value;
  }

  integer(): number {
    const value = this.number();
    if (!Number.isSafeInteger(value)) this.fail("expected a safe integer");
    return value;
  }

  count(): number {
    const value = this.integer();
    if (value < 0) this.fail("expected a non-negative integer");
    return value;
  }

  oneOf<const T extends string>(...choices: T[]): T {
    return (
      choices.find((choice) => choice === this.value) ??
      this.fail(`expected one of ${choices.join(", ")}`)
    );
  }
}

function vectors(file: string, ...groups: string[]): Fixture {
  const url = new URL(`../../contracts/headless/vectors/${file}.json`, import.meta.url);
  const value: unknown = JSON.parse(readFileSync(url, "utf8"));
  return new Fixture(value, file).shape(...groups);
}

function cases(doc: Fixture, group: string, run: (row: Fixture) => void, nameField = "name") {
  const rows = doc.get(group).array();
  if (rows.length === 0) doc.fail(`${group} has no cases`);
  describe(`shared ${doc.path}/${group}`, () => {
    const names = new Set<string>();
    for (const row of rows) {
      const name = row.get(nameField).string();
      const fixture = new Fixture(row.value, `${doc.path}/${group}/${name}`);
      test(name, () => {
        if (!name || names.has(name)) fixture.fail("expected a unique, non-empty case name");
        names.add(name);
        run(fixture);
      });
    }
  });
}

test("malformed fixture fields name the case", () => {
  const row = new Fixture({ fromIndex: "1" }, "sample/pins/bad-pin");
  expect(() => row.get("fromIndex").count()).toThrow(
    "sample/pins/bad-pin.fromIndex: expected a finite number",
  );
});

const behavior = vectors(
  "behavior",
  "historyCenter",
  "popover",
  "fileUpload",
  "pinnedTabs",
  "licence",
);
const audio = vectors("audio", "typeIn", "envelope", "modMatrix", "dragNumber");
const updates = vectors("update", "views", "rejections", "downloadLabels");

function historyEvent(event: Fixture): HistoryCenterEvent {
  const type = event.get("type").oneOf("OPEN", "CLOSE", "DISCLOSE", "FOCUS_MOVE");
  switch (type) {
    case "OPEN":
    case "CLOSE":
      event.shape("type");
      return { type };
    case "DISCLOSE":
      return { type, entryId: event.shape("type", "entryId").get("entryId").string() };
    case "FOCUS_MOVE":
      return {
        type,
        direction: event
          .shape("type", "direction")
          .get("direction")
          .oneOf("next", "prev", "first", "last"),
      };
  }
}

cases(behavior, "historyCenter", (row) => {
  row.shape("name", "pages", "steps");
  const pages = row
    .get("pages")
    .array()
    .map((page): HistoryPathPage => {
      page.shape("offset", "entries");
      return {
        offset: page.get("offset").count(),
        precedingContinuationCount: 0,
        truncatedBefore: false,
        truncatedAfter: false,
        entries: page
          .get("entries")
          .array()
          .map((entry) => {
            const id = entry.shape("id", "continuationCount").get("id").string();
            return {
              id,
              label: id,
              position: "past",
              continuationCount: entry.get("continuationCount").count(),
            };
          }),
      };
    });
  let state: HistoryCenterState = "closed";
  let context = historyCenterDefaultContext({ pages });
  for (const step of steps(row)) {
    const next = historyCenterTransition(state, context, historyEvent(step.get("event")));
    state = next.state;
    context = next.context;
    const rows = historyCenterVisibleRows(context.pages, context.open).map((visible) => {
      const { kind, depth, parentEntryId } = visible;
      return visible.kind === "entry"
        ? { kind, entryId: visible.entry.id, depth, parentEntryId, forkCount: visible.forkCount }
        : { kind, entryId: visible.anchorEntryId, depth, parentEntryId };
    });
    step.get("expect").assertEqual({ state, focus: context.focusRow, rows, effects: next.effects });
  }
});

cases(behavior, "popover", (row) => {
  row.shape(
    "name",
    "state",
    "disabled",
    "dismissOnOutsideInteract",
    "initialFocus",
    "event",
    "expect",
  );
  const { state, effects } = popoverTransition(
    row.get("state").oneOf("closed", "open"),
    {
      disabled: row.get("disabled").bool(),
      dismissOnOutsideInteract: row.get("dismissOnOutsideInteract").bool(),
      initialFocus: row.get("initialFocus").oneOf("first-focusable", "content", "none"),
    },
    { type: row.get("event").oneOf("TOGGLE", "OPEN", "CLOSE", "ESCAPE", "OUTSIDE_INTERACT") },
  );
  row.get("expect").assertEqual({ state, effects });
});

cases(behavior, "fileUpload", (row) => {
  row.shape("name", "fileName", "mediaType", "bytes", "maxSize", "accept", "expect");
  const file = new File([new Uint8Array(row.get("bytes").count())], row.get("fileName").string(), {
    type: row.get("mediaType").string(),
  });
  row.get("expect").assertEqual(
    validateUploadFile({
      file,
      maxSize: row.get("maxSize").count(),
      accept: row.get("accept").string(),
    }),
  );
});

cases(behavior, "pinnedTabs", (row) => {
  row.shape("name", "items", "fromIndex", "toIndex", "expect");
  const items = row
    .get("items")
    .array()
    .map((item) => {
      const pinned = item.shape("value", "pinned").get("pinned");
      return {
        value: item.get("value").string(),
        pinned: pinned.value === null ? null : pinned.oneOf("start", "end"),
      };
    });
  const fromIndex = row.get("fromIndex").count();
  const { context, effects } = tabsTransition(
    { items, value: "edit", focusIndex: fromIndex, activationMode: "manual", reorderable: true },
    { type: "REORDER", fromIndex, toIndex: row.get("toIndex").count() },
  );
  row.get("expect").assertEqual({
    order: context.items.map((item) => item.value),
    value: context.value,
    focusIndex: context.focusIndex,
    effects,
  });
});

function licenceUsability(input: Fixture): LicenceUsability {
  const state = input
    .get("state")
    .oneOf("active", "inGrace", "clockRefused", "useWindowExpired", "leaseLapsed");
  switch (state) {
    case "active":
    case "clockRefused":
      input.shape("state");
      return { state };
    case "inGrace":
      return { state, until: input.shape("state", "until").get("until").integer() };
    case "useWindowExpired":
    case "leaseLapsed":
      return { state, at: input.shape("state", "at").get("at").integer() };
  }
}

function nullable<T>(field: Fixture, read: (field: Fixture) => T): T | null {
  return field.value === null ? null : read(field);
}

cases(behavior, "licence", (row) => {
  row.shape(
    "name",
    "usability",
    "trustBasis",
    "useUntil",
    "updateUntil",
    "usable",
    "attention",
    "expect",
  );
  const trust = row.get("trustBasis");
  const kind = trust.get("kind").oneOf("offlineSignature", "remoteAssertion");
  trust.shape(...(kind === "offlineSignature" ? ["kind"] : ["kind", "checked"]));
  const view = licenceStatusView({
    usability: licenceUsability(row.get("usability")),
    trustBasis:
      kind === "offlineSignature" ? { kind } : { kind, checked: trust.get("checked").integer() },
    useUntil: nullable(row.get("useUntil"), (value) => value.integer()),
    updateUntil: nullable(row.get("updateUntil"), (value) => value.integer()),
    usable: row.get("usable").bool(),
    attention: row.get("attention").oneOf("none", "informational", "actionable"),
  });
  row.get("expect").assertEqual(view);
});

function steps(row: Fixture): Fixture[] {
  const result = row.get("steps").array();
  if (result.length === 0) row.fail("expected at least one step");
  return result.map((step) => step.shape("event", "expect"));
}

function assertScalarStep(
  step: Fixture,
  { context, effects }: ReturnType<typeof knobTransition | typeof dragNumberTransition>,
) {
  const { value, drag, entryOpen } = context;
  step.get("expect").assertEqual({ value, drag, entryOpen, effects });
}

cases(audio, "typeIn", (row) => {
  row.shape("name", "value", "min", "max", "format", "steps");
  let context = createKnobContext({
    value: row.get("value").number(),
    min: row.get("min").number(),
    max: row.get("max").number(),
    format: { type: row.get("format").oneOf("db", "percent") },
  });
  for (const step of steps(row)) {
    const input = step.get("event");
    const type = input.get("type").oneOf("ENTRY_OPEN", "ENTRY_COMMIT");
    input.shape(...(type === "ENTRY_OPEN" ? ["type"] : ["type", "text"]));
    const next = knobTransition(
      context,
      type === "ENTRY_OPEN" ? { type } : { type, text: input.get("text").string() },
    );
    assertScalarStep(step, next);
    context = next.context;
  }
});

cases(audio, "envelope", (row) => {
  row.shape("name", "points", "at", "expect");
  const input = row.get("points").array();
  if (input.length !== 2) row.fail("expected two envelope points");
  const points = normalizeEnvelopePoints(
    input.map((point) => {
      point.shape("id", "x", "y", "curve");
      return {
        id: point.get("id").string(),
        x: point.get("x").number(),
        y: point.get("y").number(),
        curve: point.get("curve").number(),
      };
    }),
  );
  const [from, to] = points;
  if (!from || !to) return row.fail("normalization lost a point");
  row
    .get("expect")
    .assertEqual({ points, sample: envelopeSegmentValueAt(from, to, row.get("at").number()) });
});

cases(audio, "modMatrix", (row) => {
  row.shape("name", "sources", "destinations", "cell", "step", "focusRow", "focusColumn", "expect");
  const headers = (key: string) =>
    row
      .get(key)
      .array()
      .map((id) => ({ id: id.string(), label: id.string() }));
  const cell = row.get("cell").shape("sourceId", "destinationId", "amount", "enabled");
  let context = createModMatrixContext({
    sources: headers("sources"),
    destinations: headers("destinations"),
    cells: [
      {
        sourceId: cell.get("sourceId").string(),
        destinationId: cell.get("destinationId").string(),
        amount: cell.get("amount").number(),
        enabled: cell.get("enabled").bool(),
        parameters: { min: -1, max: 1, step: row.get("step").number(), law: linearValueLaw },
      },
    ],
  });
  context = modMatrixTransition(context, {
    type: "MOVE_FOCUS",
    rows: row.get("focusRow").count(),
    columns: row.get("focusColumn").count(),
  }).context;
  context = modMatrixTransition(context, { type: "TOGGLE_FOCUSED" }).context;
  context = modMatrixTransition(context, { type: "NUDGE_FOCUSED", direction: 1 }).context;
  const { focus, cells } = modMatrixVisualState(context);
  row.get("expect").assertEqual({
    focus: focus === null ? null : [focus.sourceId, focus.destinationId],
    cells: cells.map(({ sourceId, destinationId, amount, enabled }) => ({
      sourceId,
      destinationId,
      amount,
      enabled,
    })),
  });
});

function dragNumberEvent(event: Fixture): AudioValueEvent {
  const type = event.get("type").oneOf("DRAG_BEGIN", "DRAG_MOVE", "DRAG_END", "DRAG_CANCEL");
  if (type === "DRAG_END" || type === "DRAG_CANCEL") {
    event.shape("type");
    return { type };
  }
  event.shape("type", "position", "fine");
  return { type, position: event.get("position").number(), fine: event.get("fine").bool() };
}

cases(audio, "dragNumber", (row) => {
  row.shape("name", "value", "min", "max", "sensitivity", "steps");
  let context = createDragNumberContext({
    value: row.get("value").number(),
    min: row.get("min").number(),
    max: row.get("max").number(),
    dragSensitivity: row.get("sensitivity").number(),
  });
  for (const step of steps(row)) {
    const next = dragNumberTransition(context, dragNumberEvent(step.get("event")));
    assertScalarStep(step, next);
    context = next.context;
  }
});

const rejectionCodes = {
  staleAuthority: true,
  noOffer: true,
  unavailable: true,
  channelMismatch: true,
  unreachable: true,
  signatureRejected: true,
  notWritable: true,
  malformedArtifact: true,
  installFailed: true,
} satisfies Record<UpdateRejectionCode, true>;

function rejectionCode(value: Fixture): UpdateRejectionCode {
  const code = value.string();
  function isCode(key: string): key is UpdateRejectionCode {
    return Object.hasOwn(rejectionCodes, key);
  }
  return isCode(code) ? code : value.fail("unknown rejection code");
}

function availability(input: Fixture): UpdateAvailabilityProjection {
  const state = input
    .get("state")
    .oneOf("offer", "unavailableForTarget", "aheadOfChannel", "managedElsewhere");
  switch (state) {
    case "offer":
      input.shape("state", "version", "reason", "notes");
      return {
        state,
        version: input.get("version").string(),
        reason: input.get("reason").oneOf("staged", "belowMinimumVersion", "userInitiated"),
        notes: nullable(input.get("notes"), (field) => field.string()),
      };
    case "unavailableForTarget":
      return { state, version: input.shape("state", "version").get("version").string() };
    case "aheadOfChannel":
      input.shape("state", "installed", "channel");
      return {
        state,
        installed: input.get("installed").string(),
        channel: input.get("channel").string(),
      };
    case "managedElsewhere":
      input.shape("state", "version", "manager");
      return {
        state,
        version: input.get("version").string(),
        manager: input.get("manager").oneOf("homebrewFormula"),
      };
  }
}

cases(
  updates,
  "views",
  (row) => {
    const input = row
      .shape("id", "input", "expect")
      .get("input")
      .shape(
        "status",
        "availability",
        "lastRejection",
        "lastRejectionDetail",
        "progress",
        "deferral",
        "aheadOfChannel",
      );
    const offer = input.optional("availability");
    const rejection = input.optional("lastRejection");
    const detail = input.optional("lastRejectionDetail");
    const progress = input.optional("progress");
    const deferral = input.optional("deferral");
    const ahead = input.optional("aheadOfChannel")?.shape("installed", "channel");
    const progressState = progress?.get("state").oneOf("downloading", "verifying");
    const cause = deferral?.shape("version", "cause").get("cause").shape("cause", "detail");
    const view = updateStatusView({
      status: {
        kind: input.get("status").shape("kind").get("kind").oneOf("idle", "ready", "loading"),
      },
      availability: offer === undefined ? undefined : availability(offer),
      lastRejection: rejection === undefined ? undefined : rejectionCode(rejection),
      lastRejectionDetail:
        detail === undefined ? undefined : nullable(detail, (value) => value.string()),
      progress:
        progress === undefined
          ? undefined
          : progressState === "downloading"
            ? {
                state: progressState,
                fraction: nullable(progress.shape("state", "fraction").get("fraction"), (value) =>
                  value.number(),
                ),
              }
            : { state: progress.shape("state").get("state").oneOf("verifying") },
      deferral:
        deferral === undefined || cause === undefined
          ? undefined
          : {
              version: deferral.get("version").string(),
              cause: {
                cause: cause.get("cause").oneOf("workInFlight"),
                detail: cause.get("detail").string(),
              },
            },
      aheadOfChannel:
        ahead === undefined
          ? undefined
          : { installed: ahead.get("installed").string(), channel: ahead.get("channel").string() },
    });
    row.get("expect").assertEqual({
      ...view,
      actions: view.actions.map(({ type }) => type),
      notice:
        view.notice === null ? null : { ...view.notice, retry: view.notice.retry?.type ?? null },
    });
  },
  "id",
);

cases(
  updates,
  "rejections",
  (row) => {
    const code = rejectionCode(row.shape("code", "message", "retry").get("code"));
    row.get("message").assertEqual(updateRejectionMessage(code));
    row.get("retry").assertEqual(updateRejectionRetry(code)?.type ?? null);
  },
  "code",
);

test("shared update rejections cover every code", () => {
  expect(
    updates
      .get("rejections")
      .array()
      .map((row) => row.get("code").string())
      .sort(),
  ).toEqual(Object.keys(rejectionCodes).sort());
});

cases(
  updates,
  "downloadLabels",
  (row) => {
    const fraction = row.shape("id", "fraction", "expect").get("fraction");
    const number =
      fraction.value === null
        ? null
        : typeof fraction.value === "number"
          ? fraction.number()
          : Number(fraction.oneOf("NaN", "Infinity", "-Infinity"));
    row.get("expect").assertEqual(updateDownloadLabel(number));
  },
  "id",
);
