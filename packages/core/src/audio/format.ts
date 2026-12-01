export type AudioValueFormat =
  | { type: "number"; decimals?: number; suffix?: string }
  | { type: "db"; decimals?: number }
  | { type: "hz"; decimals?: number }
  | { type: "khz"; decimals?: number }
  | { type: "percent"; decimals?: number }
  | { type: "ratio"; decimals?: number }
  | { type: "milliseconds"; decimals?: number }
  | { type: "note" }
  | { type: "semitones"; decimals?: number };

export const numberValueFormat: AudioValueFormat = { type: "number", decimals: 2 };

function decimals(format: { decimals?: number }, fallback: number): number {
  return Math.min(Math.max(format.decimals ?? fallback, 0), 12);
}

function fixed(value: number, places: number): string {
  return value.toFixed(places).replace(/(\.\d*?[1-9])0+$|\.0+$/u, "$1");
}

const NOTE_NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"] as const;
const NATURAL_NOTE_OFFSETS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function isNaturalNote(value: string): value is keyof typeof NATURAL_NOTE_OFFSETS {
  return Object.hasOwn(NATURAL_NOTE_OFFSETS, value);
}

export function formatAudioValue(
  value: number,
  format: AudioValueFormat = numberValueFormat,
): string {
  switch (format.type) {
    case "number":
      return `${fixed(value, decimals(format, 2))}${format.suffix ?? ""}`;
    case "db":
      return `${fixed(value, decimals(format, 1))} dB`;
    case "hz":
      return Math.abs(value) >= 1000
        ? `${fixed(value / 1000, decimals(format, 2))} kHz`
        : `${fixed(value, decimals(format, 1))} Hz`;
    case "khz":
      return `${fixed(value, decimals(format, 2))} kHz`;
    case "percent":
      return `${fixed(value * 100, decimals(format, 1))}%`;
    case "ratio":
      return `${fixed(value, decimals(format, 2))}:1`;
    case "milliseconds":
      return Math.abs(value) >= 1000
        ? `${fixed(value / 1000, decimals(format, 2))} s`
        : `${fixed(value, decimals(format, 1))} ms`;
    case "note": {
      const midi = Math.round(value);
      const name = NOTE_NAMES[((midi % 12) + 12) % 12];
      return `${name}${Math.floor(midi / 12) - 1}`;
    }
    case "semitones":
      return `${value > 0 ? "+" : ""}${fixed(value, decimals(format, 1))} st`;
  }
}

function parseNumber(text: string): { value: number; suffix: string } | null {
  const input = text.trim().replace(",", ".");
  const prefix = input.match(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/iu)?.[0];
  if (prefix === undefined) {
    return null;
  }
  const value = Number(prefix);
  return Number.isFinite(value) ? { value, suffix: input.slice(prefix.length).trim() } : null;
}

export function parseAudioValue(
  text: string,
  format: AudioValueFormat = numberValueFormat,
): number | null {
  if (format.type === "note") {
    const match = text.trim().match(/^([A-Ga-g])([#♯b♭]?)(-?\d+)$/u);
    if (!match) {
      return parseNumber(text)?.value ?? null;
    }
    const letter = match[1]?.toUpperCase();
    if (!letter || !isNaturalNote(letter)) {
      return null;
    }
    const accidental =
      match[2] === "#" || match[2] === "♯" ? 1 : match[2] === "b" || match[2] === "♭" ? -1 : 0;
    const note = (Number(match[3]) + 1) * 12 + NATURAL_NOTE_OFFSETS[letter] + accidental;
    return Number.isFinite(note) ? note : null;
  }

  const numeric = parseNumber(text);
  if (numeric === null) {
    return null;
  }
  let { value } = numeric;
  const unit = numeric.suffix.toLowerCase();

  switch (format.type) {
    case "percent":
      return value / 100;
    case "hz":
      value = unit.includes("khz") ? value * 1000 : value;
      break;
    case "khz":
      return unit.includes("hz") && !unit.includes("khz") ? value / 1000 : value;
    case "milliseconds":
      value = unit === "s" ? value * 1000 : value;
      break;
    case "number":
    case "db":
    case "ratio":
    case "semitones":
      return value;
  }
  return Number.isFinite(value) ? value : null;
}
