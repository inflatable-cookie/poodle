/**
 * Token/chip entry machinery (TokenInput).
 * Contract: docs/contracts/components/token-input.md, "Behavior Machine".
 *
 * Pure token-list math: merge-with-dedupe and separator splitting. Token
 * resolution/rejection callbacks stay adapter-side (app-defined hooks).
 */

export function mergeTokens(
  current: ReadonlyArray<string>,
  next: ReadonlyArray<string>,
  dedupe: boolean,
): Array<string> {
  return dedupe ? Array.from(new Set([...current, ...next])) : [...current, ...next];
}

export interface TokenSplit {
  /** Parts committed as tokens by this input. */
  committed: Array<string>;
  /** Text left in the input field. */
  remainder: string;
}

/** Escapes character-class metacharacters so each separator matches literally. */
function escapeCharacterClass(value: string): string {
  return value.replaceAll(/[\\\]^-]/gu, String.raw`\$&`);
}

/**
 * Separator-driven splitting of raw input. Returns null when the input
 * contains no completed tokens yet (no separator hit).
 *
 * Each non-empty character in `separators` becomes part of the split set.
 */
export function splitTokenInput(
  rawValue: string,
  separators: ReadonlyArray<string>,
): TokenSplit | null {
  const separatorChars = Array.from(
    new Set(separators.filter((separator) => separator.length > 0).join("")),
  );
  if (separatorChars.length === 0) {
    return null;
  }

  // `u` makes the class match whole code points, so astral separators such as
  // emoji are not split into lone surrogates.
  const splitPattern = new RegExp(`[${escapeCharacterClass(separatorChars.join(""))}]+`, "u");
  const rawParts = rawValue.split(splitPattern);
  const endsWithSeparator = separatorChars.some((separator) => rawValue.endsWith(separator));

  if (rawParts.length <= 1 && !endsWithSeparator) {
    return null;
  }

  return {
    committed: endsWithSeparator ? rawParts : rawParts.slice(0, -1),
    remainder: endsWithSeparator ? "" : (rawParts.at(-1) ?? ""),
  };
}

/** Backspace on an empty input removes the last chip. */
export function tokenBackspaceRemoves(inputValue: string, tokenCount: number): boolean {
  return inputValue.length === 0 && tokenCount > 0;
}
