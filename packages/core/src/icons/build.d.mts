import type { IconSet } from "./types";

export function selectIconSet(catalogue: Record<string, unknown>, names: Array<string>): IconSet;
export function renderIconSetModule(iconSet: IconSet): string;
