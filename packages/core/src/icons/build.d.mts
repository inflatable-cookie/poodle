import type { IconSet } from "./types";

// oxlint-disable-next-line quality/no-unsafe-dictionary-type -- The CLI selects names from a loaded catalogue.
export function selectIconSet(catalogue: Record<string, unknown>, names: Array<string>): IconSet;
export function renderIconSetModule(iconSet: IconSet): string;
