/**
 * Theme colour gate (`effigy tokens:contrast`).
 *
 * Five laws:
 *
 * 1. Every preset holds the minimum-contrast table of the role mapping study
 *    (poodle#228). The table describes the full ramp, `--poodle-contrast: 1`,
 *    and is read from the resolved token literals.
 * 2. In Chromium, Firefox and WebKit, full contrast paints exactly those
 *    literals, and the unthemed root paints Iceberg.
 * 3. In the same engines, the softer settings (the shipped 0.75, and 0.5)
 *    keep WCAG AA: 4.5:1 for text, 3:1 for thin marks.
 * 4. In the same engines, every solid Pill, Callout and RemediationBanner
 *    holds 4.5:1 text at all three settings, in every theme, as do custom
 *    Pill labels and dismiss controls across appearances and accents, and
 *    FileUpload label, browse, hint and size text on its dropzone and file row
 *    (poodle#386).
 * 5. Native controls pick up the scheme of their theme scope, including
 *    nested themes and inline custom themes.
 *
 * One named exception to the 4.5:1 text rule: `RULED_LABELS`, below.
 */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium, firefox, webkit, type BrowserType, type Page } from "playwright";
import { themePresets } from "../../core/src/theme-presets";
import { resolveTheme } from "../../core/src/theme-resolver";
import { themeTokens } from "../../core/src/theme-tokens";
import { presetSettings } from "../../core/test/theme-cases";
import { cssVars } from "../artifacts/ts/index";
import { themes } from "../artifacts/ts/themes";

type TokenPath = keyof typeof cssVars;
type RGB = readonly [number, number, number];
/**
 * A stack entry: a token, or a token at a fraction of its alpha (the
 * highlighted card's 10% accent wash).
 */
type StackEntry = TokenPath | { readonly path: TokenPath; readonly alpha: number };
/** Colours painted in order; each translucent one composites on those before. */
type Stack = readonly StackEntry[];
const stackKey = (stack: Stack): string =>
  stack
    .map((entry) => (typeof entry === "string" ? entry : `${entry.path}@${entry.alpha}`))
    .join(" ");
/** A foreground read against a background. */
type Pair = { fg: Stack; bg: Stack };

const CONTRASTS = [0.5, 0.75, 1] as const;
const TEXT_AA = 4.5;
const MARK_AA = 3;
const layers = ["canvas", "surface", "panel", "elevated"].map(
  (name) => `color.background.${name}` as TokenPath,
);

const onLayers = (...foregrounds: TokenPath[]): Pair[] =>
  layers.flatMap((layer) => foregrounds.map((fg) => ({ fg: [layer, fg], bg: [layer] })));
const onFill = (ink: TokenPath, ...fills: TokenPath[]): Pair[] =>
  fills.map((fill) => ({ fg: [fill, ink], bg: [fill] }));

const syntax = (Object.keys(cssVars) as TokenPath[]).filter((path) =>
  path.startsWith("color.syntax."),
);

// Floors are the study's table, one column per theme in this order.
const COLUMNS = [
  "iceberg",
  "clay",
  "meadow",
  "eclipse",
  "cobalt",
  "graphite",
  "hornet",
  "midnight",
  "forest",
  "rose",
  "nord",
  "solarized",
  "solarized-light",
] as const;

const every = (value: number) => COLUMNS.map(() => value);

type Row = {
  name: string;
  pairs: Pair[];
  floors: readonly number[];
  mark?: true;
  /** Set to `RULED_LABELS` where the ruled label ratios replace the 4.5:1 rule. */
  exempt?: typeof RULED_LABELS;
  /** Hold the floor exactly, with no printed-table rounding tolerance. */
  exact?: true;
};

/**
 * Operator ruling 2026-11-30, chosen by eye: the primary fill is the picked
 * accent and the success and warning fills are fixed colours per scheme, with
 * the ruled label ink. Where such a label is under 4.5:1 it is exempt from the
 * AA rule; each row below holds it at its ruled ratio, so a change still fails.
 * Danger labels pass 4.5:1 and are not exempt.
 */
const RULED_LABELS = "ruled solid button labels (2026-11-30)";

const byScheme = (light: number, dark: number) =>
  COLUMNS.map((id) =>
    themePresets.find(([presetId]) => presetId === id)?.[2] === "light" ? light : dark,
  );

const ROWS: readonly Row[] = [
  {
    name: "primary text",
    pairs: onLayers("color.text.primary"),
    floors: [13.1, 13.3, 13.5, 12.9, 13.2, 12.7, 14.2, 12.9, 12.5, 12.7, 8.1, 9.6, 13.7],
  },
  {
    name: "secondary text",
    pairs: onLayers("color.text.secondary"),
    floors: [5.6, 5.6, 5.6, 6.8, 6.9, 6.8, 7.4, 6.7, 6.7, 6.8, 6.5, 6.6, 5.7],
  },
  { name: "tertiary text", pairs: onLayers("color.text.tertiary"), floors: every(4.6) },
  {
    name: "muted pill",
    pairs: onFill("color.text.secondary", "color.background.panel"),
    floors: [6.5, 6.4, 6.5, 7.5, 7.6, 7.5, 8.2, 7.4, 7.4, 7.5, 7.5, 7.7, 6.6],
  },
  {
    name: "validation text",
    pairs: onLayers("color.status.danger"),
    floors: [5.2, 5.3, 5.2, 7.3, 7.5, 7.3, 8.1, 7.4, 7.2, 7.3, 5.8, 5.7, 5.2],
  },
  {
    name: "success as text",
    pairs: onLayers("color.status.success"),
    floors: [5.2, 5.2, 5.2, 8.1, 8.4, 8.1, 9.0, 8.2, 7.9, 8.1, 5.9, 6.1, 5.2],
  },
  {
    name: "warning as text",
    pairs: onLayers("color.status.warning"),
    floors: [5.2, 5.2, 5.2, 7.6, 7.8, 7.5, 8.4, 7.6, 7.4, 7.5, 5.9, 5.8, 5.2],
  },
  {
    name: "info as text",
    pairs: onLayers("color.status.info"),
    floors: [5.2, 5.2, 5.2, 7.7, 8.0, 7.7, 8.6, 7.8, 7.6, 7.7, 5.9, 6.0, 5.2],
  },
  {
    name: "primary button",
    exempt: RULED_LABELS,
    pairs: onFill("color.accent.on", "color.accent.base"),
    floors: [5.27, 3.9, 4.13, 10.03, 6.93, 10.27, 13.14, 6.15, 8.9, 6.16, 9.35, 5.87, 3.68],
  },
  {
    name: "primary hover and press",
    exempt: RULED_LABELS,
    pairs: onFill("color.accent.on", "color.accent.hover", "color.accent.active"),
    floors: [6.31, 4.6, 4.9, 7.53, 8.08, 7.73, 10.0, 7.21, 7.11, 7.2, 7.1, 6.82, 4.32],
  },
  {
    name: "accent text",
    pairs: onLayers("color.accent.text"),
    floors: [4.6, 4.6, 4.6, 7.9, 5.6, 8.1, 11.5, 4.9, 6.9, 4.8, 4.7, 4.6, 4.6],
  },
  {
    name: "accent line mark",
    mark: true,
    pairs: onLayers("color.accent.line"),
    floors: [4.2, 3.1, 3.4, 7.9, 5.6, 8.1, 11.5, 4.9, 6.9, 4.8, 4.7, 3.5, 3.0],
  },
  {
    name: "focus ring",
    mark: true,
    pairs: onLayers("color.accent.focusRing"),
    floors: [4.2, 3.1, 3.4, 7.9, 5.6, 8.1, 11.5, 4.9, 6.9, 4.8, 4.7, 3.5, 3.0],
  },
  {
    name: "success button",
    exempt: RULED_LABELS,
    floors: byScheme(3.14, 3.34),
    pairs: onFill(
      "color.status.successOn",
      "color.status.successSolid",
      "color.status.successSolidHover",
      "color.status.successSolidActive",
    ),
  },
  {
    name: "warning button",
    exempt: RULED_LABELS,
    floors: byScheme(1.88, 2.05),
    pairs: onFill(
      "color.status.warningOn",
      "color.status.warningSolid",
      "color.status.warningSolidHover",
      "color.status.warningSolidActive",
    ),
  },
  {
    name: "danger button",
    floors: byScheme(4.9, 4.8),
    pairs: onFill(
      "color.status.dangerOn",
      "color.status.dangerSolid",
      "color.status.dangerSolidHover",
      "color.status.dangerSolidActive",
    ),
  },
  {
    name: "syntax",
    pairs: onLayers(...syntax),
    floors: [4.5, 4.5, 4.5, 5.4, 5.5, 5.3, 6.0, 5.4, 5.3, 5.3, 4.6, 4.6, 4.5],
  },
  // Not a study row: the fills and selections that carry primary text keep AA.
  {
    name: "primary text on fills",
    floors: every(TEXT_AA),
    pairs: [
      ...(
        ["fill.rest", "fill.hover", "fill.active", "select.neutral", "select.accentStrong"] as const
      ).flatMap((fill) =>
        layers.map((layer): Pair => ({
          fg: [layer, `color.${fill}`, "color.text.primary"],
          bg: [layer, `color.${fill}`],
        })),
      ),
      {
        fg: ["color.background.elevated", "color.select.accentSubtle", "color.text.primary"],
        bg: ["color.background.elevated", "color.select.accentSubtle"],
      },
      ...onFill(
        "color.text.primary",
        "color.select.accentSurface",
        "color.select.accentSurfaceHover",
      ),
    ],
  },
  // Design sweep group 3 (poodle#391): pressed non-primary buttons and
  // selected tabs/toggle-group items paint primary text on the neutral
  // selection fill over every layer.
  {
    name: "pressed and selected control text on select-neutral",
    exact: true,
    floors: every(TEXT_AA),
    pairs: layers.map((layer): Pair => ({
      fg: [layer, "color.select.neutral", "color.text.primary"],
      bg: [layer, "color.select.neutral"],
    })),
  },
  // Design sweep group 4 (poodle#395): secondary text on control.fill
  // (MediaThumbnail state message, LogList audit icon/count).
  {
    name: "secondary text on control.fill",
    exact: true,
    floors: every(TEXT_AA),
    pairs: layers.map((layer): Pair => ({
      fg: [layer, "color.fill.rest", "color.text.secondary"],
      bg: [layer, "color.fill.rest"],
    })),
  },
  {
    name: "primary text on accent selection",
    pairs: layers.map((layer) => ({
      fg: [layer, "color.select.accent", "color.text.primary"],
      bg: [layer, "color.select.accent"],
    })),
    floors: [10.8, 11.0, 11.2, 8.7, 9.8, 8.6, 9.0, 9.8, 8.7, 9.9, 5.9, 7.4, 11.2],
  },
  // poodle#378: text formerly muted with opacity. Each row checks the token
  // pair on the surfaces the text actually sits on (including hovered and
  // selected fills) at each contrast setting and preset.
  {
    name: "tool call detail on row surfaces",
    exact: true,
    floors: every(TEXT_AA),
    pairs: [
      ...onLayers("color.text.secondary"),
      ...layers.map((layer): Pair => ({
        fg: [layer, "color.fill.hover", "color.text.secondary"],
        bg: [layer, "color.fill.hover"],
      })),
    ],
  },
  {
    name: "list card not-live text on card surfaces",
    exact: true,
    floors: every(TEXT_AA),
    pairs: [
      ...onLayers("color.text.primary", "color.text.secondary", "color.text.tertiary"),
      ...layers.flatMap((layer): Pair[] => [
        { fg: [layer, "color.fill.hover", "color.text.primary"], bg: [layer, "color.fill.hover"] },
        {
          fg: [layer, "color.fill.hover", "color.text.secondary"],
          bg: [layer, "color.fill.hover"],
        },
      ]),
    ],
  },
  {
    name: "pagination loading text on layers",
    exact: true,
    floors: every(TEXT_AA),
    pairs: onLayers("color.text.tertiary"),
  },
  {
    name: "relation picker quiet text on row surfaces",
    exact: true,
    floors: every(TEXT_AA),
    pairs: [
      ...onLayers("color.text.tertiary"),
      ...(["color.fill.hover", "color.fill.active"] as const).flatMap((fill) =>
        layers.map((layer): Pair => ({
          fg: [layer, fill, "color.text.secondary"],
          bg: [layer, fill],
        })),
      ),
    ],
  },
  {
    name: "calendar outside-month text on day surfaces",
    exact: true,
    floors: every(TEXT_AA),
    pairs: [
      ...onLayers("color.text.secondary"),
      ...layers.map((layer): Pair => ({
        fg: [layer, { path: "color.accent.base", alpha: 0.1 }, "color.text.secondary"],
        bg: [layer, { path: "color.accent.base", alpha: 0.1 }],
      })),
      ...layers.map((layer): Pair => ({
        fg: [layer, "color.select.neutral", "color.text.secondary"],
        bg: [layer, "color.select.neutral"],
      })),
    ],
  },
  {
    name: "model picker subdued summary on trigger surfaces",
    exact: true,
    floors: every(TEXT_AA),
    pairs: [
      ...onLayers("color.text.secondary"),
      ...layers.map((layer): Pair => ({
        fg: [layer, "color.fill.rest", "color.text.secondary"],
        bg: [layer, "color.fill.rest"],
      })),
      ...layers.map((layer): Pair => ({
        fg: [layer, "color.fill.hover", "color.text.secondary"],
        bg: [layer, "color.fill.hover"],
      })),
    ],
  },
  {
    name: "tree muted row text on row surfaces",
    exact: true,
    floors: every(TEXT_AA),
    pairs: [
      ...onLayers("color.text.tertiary"),
      ...(["color.fill.hover", "color.fill.active"] as const).flatMap((fill) =>
        layers.flatMap((layer): Pair[] => [
          { fg: [layer, fill, "color.text.primary"], bg: [layer, fill] },
          { fg: [layer, fill, "color.text.secondary"], bg: [layer, fill] },
        ]),
      ),
      ...layers.map((layer): Pair => ({
        fg: [layer, "color.select.neutral", "color.text.primary"],
        bg: [layer, "color.select.neutral"],
      })),
    ],
  },
  // ListCardCounter (poodle#375): the counter sits on the card's rest, hover,
  // selected and highlighted fills, composited over each background layer.
  // Secondary is its rest and icon colour; primary is the linked-hover
  // colour on the same fills. The highlighted fill is the card's 10% accent
  // wash over the rest fill.
  {
    name: "list card counter secondary on card fills",
    exact: true,
    floors: every(TEXT_AA),
    pairs: [
      ...(["color.fill.rest", "color.fill.hover", "color.select.neutral"] as const).flatMap(
        (fill) =>
          layers.map((layer): Pair => ({
            fg: [layer, fill, "color.text.secondary"],
            bg: [layer, fill],
          })),
      ),
      ...layers.map((layer): Pair => ({
        fg: [
          layer,
          "color.fill.rest",
          { path: "color.accent.base", alpha: 0.1 },
          "color.text.secondary",
        ],
        bg: [layer, "color.fill.rest", { path: "color.accent.base", alpha: 0.1 }],
      })),
    ],
  },
  {
    name: "list card counter primary on card fills",
    exact: true,
    floors: every(TEXT_AA),
    pairs: [
      ...(["color.fill.rest", "color.fill.hover", "color.select.neutral"] as const).flatMap(
        (fill) =>
          layers.map((layer): Pair => ({
            fg: [layer, fill, "color.text.primary"],
            bg: [layer, fill],
          })),
      ),
      ...layers.map((layer): Pair => ({
        fg: [
          layer,
          "color.fill.rest",
          { path: "color.accent.base", alpha: 0.1 },
          "color.text.primary",
        ],
        bg: [layer, "color.fill.rest", { path: "color.accent.base", alpha: 0.1 }],
      })),
    ],
  },
  // Design sweep group 1 (poodle#387). The selected ListCard is marked by one
  // neutral edge, text.secondary, with no fill change: it must read 3:1 against
  // the card's rest, hover and active fills.
  {
    name: "list card selected edge on card fills",
    mark: true,
    exact: true,
    floors: every(MARK_AA),
    pairs: (["color.fill.rest", "color.fill.hover", "color.select.neutral"] as const).flatMap(
      (fill) =>
        layers.map((layer): Pair => ({
          fg: [layer, fill, "color.text.secondary"],
          bg: [layer, fill],
        })),
    ),
  },
  // The highlighted card is one soft accent fill (10%) over the rest fill; its
  // title (primary) and eyebrow and subtitle (secondary) sit on it.
  {
    name: "list card text on highlighted fill",
    exact: true,
    floors: every(TEXT_AA),
    pairs: (["color.text.primary", "color.text.secondary"] as const).flatMap((ink) =>
      layers.map((layer): Pair => ({
        fg: [layer, "color.fill.rest", { path: "color.accent.base", alpha: 0.1 }, ink],
        bg: [layer, "color.fill.rest", { path: "color.accent.base", alpha: 0.1 }],
      })),
    ),
  },
  // NavCard icon and count, and a neutral Callout or banner icon, are
  // secondary text on the card's rest and hover fills.
  {
    name: "nav card icon and count on card fills",
    exact: true,
    floors: every(TEXT_AA),
    pairs: (["color.fill.rest", "color.fill.hover"] as const).flatMap((fill) =>
      layers.map((layer): Pair => ({
        fg: [layer, fill, "color.text.secondary"],
        bg: [layer, fill],
      })),
    ),
  },
  // The status icon of a Callout, RemediationBanner or Toast, in the status
  // colour, on the 10% tint of the panel fill the notice paints (no circle).
  {
    name: "status icons on notice tints",
    mark: true,
    exact: true,
    floors: every(MARK_AA),
    pairs: (
      [
        "color.status.info",
        "color.status.success",
        "color.status.warning",
        "color.status.danger",
      ] as const
    ).map((status): Pair => ({
      fg: ["color.background.panel", { path: status, alpha: 0.1 }, status],
      bg: ["color.background.panel", { path: status, alpha: 0.1 }],
    })),
  },
];

/** The table is printed to one decimal place. */
const ROUNDING = 0.051;
/** Ruled label ratios are recorded to two. */
const RULED_ROUNDING = 0.005;

function luminance(rgb: RGB): number {
  const [r, g, b] = rgb.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a: RGB, b: RGB): number {
  const [first, second] = [luminance(a), luminance(b)];
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

const failures: string[] = [];

/**
 * Solid surfaces, measured from the components' own stylesheets so a changed
 * recipe is read, not restated. Pill has no accent tone; its accent case is a
 * caller colour, sampled here with the theme accent. `pending` is the accent
 * tone of the other two.
 */
const STATUS_TONES = ["neutral", "info", "success", "warning", "danger"] as const;
const SOLID_SURFACES = [
  {
    component: "pill",
    tones: [...STATUS_TONES, "accent"],
    markup: (tone: string) =>
      `<span class="poodle-pill" data-appearance="solid" ${
        tone === "accent"
          ? 'data-tone="neutral" data-accent="custom" style="--poodle-pill-accent: var(--poodle-color-accent-base)"'
          : `data-tone="${tone}"`
      }><span data-text>x</span></span>`,
  },
  ...["callout", "remediation-banner"].map((component) => ({
    component,
    tones: [...STATUS_TONES, "pending"],
    markup: (tone: string) =>
      `<div class="poodle-${component}" data-fill="solid" data-tone="${tone}">` +
      `<div class="poodle-${component}__content"><p data-text>x</p></div></div>`,
  })),
];
const solidCases = SOLID_SURFACES.flatMap(({ component, tones, markup }) =>
  tones.map((tone) => ({ component, name: `solid ${component} ${tone}`, markup: markup(tone) })),
);
const customPillCases = ["tint", "subtle", "solid", "badge"].flatMap((appearance) =>
  ["#ffffff", "#6184a8", "#000000"].map((accent) => ({
    component: "custom pill",
    name: `${appearance} custom pill ${accent}`,
    markup:
      `<span class="poodle-pill" data-appearance="${appearance}" data-tone="neutral" ` +
      `data-accent="custom" style="--poodle-pill-accent:${accent}"><span data-text>x</span>` +
      '<button class="poodle-pill__dismiss" type="button" aria-label="Dismiss">×</button></span>',
  })),
);
// Design sweep group 3 (poodle#391): tint, subtle and badge pills keep their
// text readable without a border, and muted pills keep secondary text on the
// page. Read from the real pill stylesheet in every theme and contrast setting.
const pillToneCases = (["tint", "subtle", "badge"] as const).flatMap((appearance) =>
  STATUS_TONES.map((tone) => ({
    component: "pill",
    name: `${appearance} pill ${tone} without border`,
    markup: `<span class="poodle-pill" data-appearance="${appearance}" data-tone="${tone}"><span data-text>x</span></span>`,
  })),
);
const mutedPillCases = STATUS_TONES.map((tone) => ({
  component: "muted pill",
  name: `muted pill ${tone}`,
  markup: `<span class="poodle-pill" data-appearance="tint" data-tone="${tone}" data-muted="true"><span data-text>x</span></span>`,
}));
/**
 * FileUpload text, read where it sits (poodle#386). Label, browse and hint sit
 * on the dropzone's rest, hover and drag-over fills; size sits on a file row.
 * The hover case is hovered before each read, so the real `:hover` fill is
 * sampled rather than restated. Each read holds the 4.5:1 floor exactly.
 */
const dropzone = (modifier: string, hoverTarget: boolean) =>
  `<div class="poodle-file-upload__dropzone${modifier}"${hoverTarget ? " data-hover-target" : ""}>` +
  '<div class="poodle-file-upload__dropzone-content">' +
  '<p class="poodle-file-upload__label" data-ink="label" data-text>Drop files here or ' +
  '<span class="poodle-file-upload__browse" data-ink="browse" data-text>browse</span></p>' +
  '<p class="poodle-file-upload__hint" data-ink="hint" data-text>Max 10 MB</p>' +
  "</div></div>";
const fileUploadCases = [
  { component: "file upload", name: "file upload dropzone rest", markup: dropzone("", false) },
  { component: "file upload", name: "file upload dropzone hover", markup: dropzone("", true) },
  {
    component: "file upload",
    name: "file upload dropzone drag-over",
    markup: dropzone(" poodle-file-upload__dropzone--active", false),
  },
  {
    component: "file upload",
    name: "file upload file row",
    markup:
      '<div class="poodle-file-upload__item"><div class="poodle-file-upload__meta">' +
      '<span class="poodle-file-upload__name">report.pdf</span>' +
      '<span class="poodle-file-upload__size" data-ink="size" data-text>1.2 MB</span>' +
      "</div></div>",
  },
];

// Design sweep group 4 (poodle#395): Warn and Error level words, secondary
// text on MediaThumbnail's control.fill state panel, and primary/secondary
// text on every hovered interactive Card variant.
const logListCases = (["warn", "error"] as const).map((level) => ({
  component: "log list",
  name: `log list ${level} level word`,
  markup:
    `<div class="poodle-log-list poodle-log-list--stream"><div class="poodle-log-list__entry" data-level="${level}">` +
    `<span class="poodle-log-list__level" data-ink="${level}" data-text>${level.toUpperCase()}</span>` +
    `<span class="poodle-log-list__msg" data-ink="message" data-text>msg</span></div></div>`,
}));
const mediaThumbnailStateCases = [
  {
    component: "media thumbnail",
    name: "media thumbnail state message",
    markup:
      `<figure class="poodle-media-thumbnail" data-state="error"><div class="poodle-media-thumbnail__frame">` +
      `<div class="poodle-media-thumbnail__state" data-sample><strong>Title</strong>` +
      `<p data-ink="message" data-text>Msg</p></div></div></figure>`,
  },
];
const cardHoverCases = (["default", "outlined", "elevated"] as const).map((variant) => ({
  component: "card",
  name: `card ${variant} hover`,
  hover: true,
  markup:
    `<article class="poodle-card" data-variant="${variant}" data-interactive="true" data-hover-target>` +
    `<div class="poodle-card__body"><p data-ink="primary" data-text>Title</p>` +
    `<p data-ink="secondary" data-text style="color:var(--poodle-color-text-secondary)">Body</p></div></article>`,
}));

const surfaceCases: Array<{ component: string; name: string; markup: string; hover?: boolean }> = [
  ...solidCases,
  ...customPillCases,
  ...pillToneCases,
  ...mutedPillCases,
  ...fileUploadCases,
  ...logListCases,
  ...mediaThumbnailStateCases,
  ...cardHoverCases,
];
const surfaceGroups = [...new Set(surfaceCases.map(({ component }) => component))];

/** The lowest ratio of each row, checked against the floor `floorOf` names. */
function checkRows(
  label: string,
  paint: (stack: Stack) => RGB,
  floorOf: (row: Row) => number,
): string[] {
  return ROWS.map((row) => {
    const ratio = Math.min(...row.pairs.map(({ fg, bg }) => contrastRatio(paint(fg), paint(bg))));
    const floor = floorOf(row);
    const tolerance = row.exact ? 0 : row.exempt ? RULED_ROUNDING : ROUNDING;
    if (ratio < floor - tolerance) {
      failures.push(`${label}: ${row.name} is ${ratio.toFixed(2)}:1, floor ${floor}:1`);
    }
    return ratio.toFixed(1);
  });
}

function report(title: string, columns: Map<string, string[]>): void {
  console.log(`\n### ${title}\n`);
  console.log(`| Row | ${[...columns.keys()].join(" | ")} |`);
  console.log(`| --- |${" ---: |".repeat(columns.size)}`);
  for (const [index, { name }] of ROWS.entries()) {
    console.log(
      `| ${name} | ${[...columns.values()].map((ratios) => ratios[index]).join(" | ")} |`,
    );
  }
}

const colorTokens = (Object.keys(cssVars) as TokenPath[]).filter((path) =>
  path.startsWith("color."),
);
const stacks: Stack[] = [
  ...new Map(
    ROWS.flatMap(({ pairs }) => pairs.flatMap(({ fg, bg }) => [fg, bg])).map((stack) => [
      stackKey(stack),
      stack,
    ]),
  ).values(),
];

const stylesheet = (name: string) =>
  readFile(new URL(`../artifacts/css/poodle-${name}.css`, import.meta.url), "utf8");
const componentStyles = (name: string) =>
  readFile(new URL(`../../core/src/styles/${name}.css`, import.meta.url), "utf8");
const css = (
  await Promise.all([
    ...["tokens", "themes", "styles"].map(stylesheet),
    ...SOLID_SURFACES.map(({ component }) => componentStyles(component)),
    componentStyles("file-upload"),
    componentStyles("log-list"),
    componentStyles("media-thumbnail"),
    componentStyles("card"),
  ])
).join("\n");

async function checkNestedScheme(page: Page): Promise<void> {
  const { outputs } = await Bun.build({
    entrypoints: [fileURLToPath(new URL("../../core/src/theme-custom.ts", import.meta.url))],
    target: "browser",
  });
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(await outputs[0]!.text()).toString("base64")}`;
  const schemes = await page.evaluate(async (url) => {
    const { applyCustomTheme } = (await import(
      url
    )) as typeof import("../../core/src/theme-custom");
    const root = document.documentElement;
    root.dataset.theme = "iceberg";
    const subtree = document.createElement("section");
    subtree.dataset.theme = "eclipse";
    const input = document.createElement("input");
    input.type = "date";
    subtree.append(input);
    document.body.append(subtree);

    const before = getComputedStyle(input).colorScheme;
    const restore = applyCustomTheme(subtree, { scheme: "light" });
    const custom = getComputedStyle(input).colorScheme;
    restore();
    const restored = getComputedStyle(input).colorScheme;
    subtree.remove();
    return { root: getComputedStyle(root).colorScheme, before, custom, restored };
  }, moduleUrl);
  const expected = { root: "light", before: "dark", custom: "light", restored: "dark" };
  for (const key of Object.keys(expected) as (keyof typeof expected)[]) {
    if (schemes[key] !== expected[key]) {
      failures.push(
        `chromium nested theme (${key}): color-scheme ${schemes[key]}, expected ${expected[key]}`,
      );
    }
  }
  console.log(
    `chromium: light root, nested, custom and restored schemes: ${Object.values(schemes).join(", ")}.`,
  );
}

async function checkEngine(engine: string, browserType: BrowserType): Promise<void> {
  const browser = await browserType.launch();
  try {
    const page = await browser.newPage();
    // Transitions would sample a mid-fade colour on hovered surfaces.
    await page.setContent(
      `<style>${css}</style><style>[data-surface] * { transition: none !important; }</style><div id="probe"></div>` +
        surfaceCases
          .map(
            ({ markup }, index) =>
              `<div data-surface data-surface-index="${index}">${markup}</div>`,
          )
          .join(""),
    );
    if (engine === "chromium") await checkNestedScheme(page);

    for (const contrast of CONTRASTS) {
      const columns = new Map<string, string[]>();
      const surfaces = new Map<string, string[]>();
      for (const theme of ["", ...Object.keys(themes)]) {
        await page.evaluate(
          ({ theme, contrast }) => {
            const root = document.documentElement;
            if (theme) root.dataset.theme = theme;
            else delete root.dataset.theme;
            root.style.setProperty("--poodle-contrast", String(contrast));
          },
          { theme, contrast },
        );

        // Hover cases are sampled one at a time so each `:hover` fill is live.
        const hoverSampled = new Map<
          number,
          Array<{ layer: string; fill: RGB; inks: Array<{ part: string; rgb: RGB }> }>
        >();
        for (const [index, entry] of surfaceCases.entries()) {
          if (!entry.hover && !entry.markup.includes("data-hover-target")) continue;
          const target = `[data-surface-index="${index}"] [data-hover-target]`;
          await page.hover(target);
          const result = await page.evaluate(
            ({ index }) => {
              const host = document.querySelector<HTMLElement>(`[data-surface-index="${index}"]`)!;
              const surface =
                host.querySelector<HTMLElement>("[data-sample]") ??
                (host.firstElementChild as HTMLElement);
              const probe = document.querySelector<HTMLElement>("#probe")!;
              const canvas = document.createElement("canvas");
              canvas.width = canvas.height = 1;
              const context = canvas.getContext("2d", { willReadFrequently: true })!;
              const computed = (name: string) => {
                probe.style.backgroundColor = `var(--poodle-color-background-${name})`;
                return getComputedStyle(probe).backgroundColor;
              };
              const paint = (colors: string[]) => {
                context.clearRect(0, 0, 1, 1);
                for (const color of colors) {
                  context.fillStyle = "#010203";
                  context.fillStyle = color;
                  if (context.fillStyle === "#010203") throw new Error(`Canvas rejects ${color}`);
                  context.fillRect(0, 0, 1, 1);
                }
                return Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3) as [
                  number,
                  number,
                  number,
                ];
              };
              const fill = getComputedStyle(surface).backgroundColor;
              const inks = Array.from(
                surface.querySelectorAll<HTMLElement>("[data-text], .poodle-pill__dismiss"),
                (element) => ({
                  part:
                    element.dataset.ink ??
                    (element.matches(".poodle-pill__dismiss") ? "dismiss" : "text"),
                  color: getComputedStyle(element).color,
                }),
              );
              return ["canvas", "surface", "panel", "elevated"].map((layer) => {
                const under = computed(layer);
                return {
                  layer,
                  fill: paint([under, fill]),
                  inks: inks.map((ink) => ({
                    part: ink.part,
                    rgb: paint([under, fill, ink.color]),
                  })),
                };
              });
            },
            { index },
          );
          hoverSampled.set(index, result);
        }

        const sampled = await page.evaluate(
          ({ cssVars, colorTokens, stacks }) => {
            const probe = document.querySelector<HTMLElement>("#probe")!;
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = 1;
            const context = canvas.getContext("2d", { willReadFrequently: true })!;
            const computed = (path: string) => {
              probe.style.backgroundColor = `var(${cssVars[path as keyof typeof cssVars]})`;
              return getComputedStyle(probe).backgroundColor;
            };
            const computedMixed = (path: string, alpha: number) => {
              probe.style.backgroundColor = `color-mix(in srgb, var(${cssVars[path as keyof typeof cssVars]}) ${alpha * 100}%, transparent)`;
              return getComputedStyle(probe).backgroundColor;
            };
            const paint = (colors: string[]) => {
              context.clearRect(0, 0, 1, 1);
              for (const color of colors) {
                context.fillStyle = "#010203";
                context.fillStyle = color;
                if (context.fillStyle === "#010203") throw new Error(`Canvas rejects ${color}`);
                context.fillRect(0, 0, 1, 1);
              }
              return Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3) as [
                number,
                number,
                number,
              ];
            };
            // Each surface over each layer, then its text and dismiss glyph.
            const surfaces = Array.from(
              document.querySelectorAll<HTMLElement>("[data-surface]"),
              (host) => {
                const surface =
                  host.querySelector<HTMLElement>("[data-sample]") ??
                  (host.firstElementChild as HTMLElement);
                const fill = getComputedStyle(surface).backgroundColor;
                const inks = Array.from(
                  surface.querySelectorAll<HTMLElement>("[data-text], .poodle-pill__dismiss"),
                  (element) => ({
                    part:
                      element.dataset.ink ??
                      (element.matches(".poodle-pill__dismiss") ? "dismiss" : "text"),
                    color: getComputedStyle(element).color,
                  }),
                );
                return ["canvas", "surface", "panel", "elevated"].map((layer) => {
                  const under = computed(`color.background.${layer}`);
                  return {
                    layer,
                    fill: paint([under, fill]),
                    inks: inks.map((ink) => ({
                      part: ink.part,
                      rgb: paint([under, fill, ink.color]),
                    })),
                  };
                });
              },
            );
            return {
              scheme: getComputedStyle(probe).colorScheme,
              surfaces,
              tokens: colorTokens.map((path) => {
                const color = computed(path);
                return {
                  path,
                  color,
                  onBlack: paint(["#000000", color]),
                  onWhite: paint(["#ffffff", color]),
                };
              }),
              stacks: stacks.map((stack) =>
                paint(
                  stack.map((entry) =>
                    typeof entry === "string"
                      ? computed(entry)
                      : computedMixed(entry.path, entry.alpha),
                  ),
                ),
              ),
            };
          },
          { cssVars, colorTokens, stacks },
        );

        for (const [index, result] of hoverSampled) {
          sampled.surfaces[index] = result;
        }

        if (contrast === 1) {
          const expectedScheme = themePresets.find(([id]) => id === (theme || "iceberg"))?.[2];
          if (sampled.scheme !== expectedScheme) {
            failures.push(
              `${engine} ${theme || ":root"}: color-scheme ${sampled.scheme}, expected ${expectedScheme}`,
            );
          }
          const authored: Record<string, string> =
            themes[(theme || "iceberg") as keyof typeof themes].overrides;
          for (const { path, color, onBlack, onWhite } of sampled.tokens) {
            const literal = authored[path]!;
            const [r, g, b, a = 255] = literal
              .slice(1)
              .match(/../g)!
              .map((part) => parseInt(part, 16));
            for (const [backdrop, actual] of [
              [0, onBlack],
              [255, onWhite],
            ] as const) {
              const expected = [r!, g!, b!].map(
                (channel) => (channel * a + backdrop * (255 - a)) / 255,
              );
              if (expected.some((channel, index) => Math.abs(channel - actual[index]!) > 1.5)) {
                failures.push(
                  `${engine} ${theme || ":root"}: ${path} computes ${color}, authored ${literal}`,
                );
                break;
              }
            }
          }
        }

        const worst = new Map<string, number>();
        for (const [index, layers] of sampled.surfaces.entries()) {
          const { component, name } = surfaceCases[index]!;
          for (const { layer, fill, inks } of layers) {
            for (const ink of inks) {
              const ratio = contrastRatio(ink.rgb, fill);
              worst.set(component, Math.min(worst.get(component) ?? Infinity, ratio));
              if (ratio < TEXT_AA) {
                failures.push(
                  `${engine} ${theme || ":root"} at ${contrast}: ${name} ${ink.part} on ${layer} is ${ratio.toFixed(2)}:1, floor ${TEXT_AA}:1`,
                );
              }
            }
          }
        }
        surfaces.set(
          theme || ":root",
          surfaceGroups.map((group) => worst.get(group)!.toFixed(2)),
        );

        // Full contrast paints the literals the table is read from.
        if (!theme || contrast === 1) continue;
        const painted = new Map(
          stacks.map((stack, index) => [stackKey(stack), sampled.stacks[index]!]),
        );
        const column = (COLUMNS as readonly string[]).indexOf(theme);
        columns.set(
          theme,
          checkRows(
            `${engine} ${theme} at ${contrast}`,
            (stack) => painted.get(stackKey(stack))!,
            (row) => {
              if (row.mark) return MARK_AA;
              return row.exempt ? Math.min(row.floors[column]!, TEXT_AA) : TEXT_AA;
            },
          ),
        );
      }
      if (engine === "chromium" && columns.size > 0) {
        report(`Painted in Chromium, --poodle-contrast ${contrast}`, columns);
      }
      if (engine === "chromium") {
        console.log(
          `\n### Component surfaces, lowest foreground ratio in Chromium, --poodle-contrast ${contrast}\n`,
        );
        console.log(`| Theme | ${surfaceGroups.join(" | ")} |`);
        console.log(`| --- |${" ---: |".repeat(surfaceGroups.length)}`);
        for (const [theme, ratios] of surfaces) console.log(`| ${theme} | ${ratios.join(" | ")} |`);
      }
    }
    console.log(`${engine}: checked ${Object.keys(themes).length} themes and the root.`);
  } finally {
    await browser.close();
  }
}

function resolvedPaint(tokens: Record<string, string>): (stack: Stack) => RGB {
  return (stack) =>
    stack.reduce<[number, number, number]>(
      (under, entry) => {
        const path = typeof entry === "string" ? entry : entry.path;
        const scale = typeof entry === "string" ? 1 : entry.alpha;
        const [r, g, b, a = 255] = tokens[path]!.slice(1)
          .match(/../g)!
          .map((part) => parseInt(part, 16));
        const alpha = (a! / 255) * scale;
        return [r!, g!, b!].map((channel, index) =>
          Math.round(channel * alpha + under[index]! * (1 - alpha)),
        ) as [number, number, number];
      },
      [0, 0, 0],
    );
}

const resolved = new Map<string, string[]>();
for (const [column, id] of COLUMNS.entries()) {
  const preset = themePresets.find(([presetId]) => presetId === id);
  if (!preset) throw new Error(`No preset for contrast column "${id}"`);
  const scheme = preset[2];
  const tokens = themeTokens(resolveTheme(presetSettings(preset, scheme, true)).roles, scheme);
  resolved.set(
    id,
    checkRows(id, resolvedPaint(tokens), (row) => row.floors[column]!),
  );
}
report("Study table, --poodle-contrast 1", resolved);
const unchecked = themePresets.filter(([id]) => !(COLUMNS as readonly string[]).includes(id));
if (unchecked.length > 0)
  failures.push(`No contrast floors for: ${unchecked.map(([id]) => id).join(", ")}`);

for (const [engine, browserType] of Object.entries({ chromium, firefox, webkit })) {
  await checkEngine(engine, browserType);
}

if (failures.length > 0) {
  console.error(`\nTheme colour gate failed:\n${failures.join("\n")}`);
  process.exitCode = 1;
} else {
  console.log("\nEvery preset holds its contrast floors and paints its authored colours.");
}
