import type { UnparsedObject } from "./json";
import type { Component } from "svelte";

/** Public fixture rosters supply each component's props by its registered name. */
export type SvelteFixture = Component<object>;

export function isSvelteFixture(value: unknown): value is SvelteFixture {
  return typeof value === "function";
}

/** Lookups are keyed by the public component names discovered by the runners. */
export type ComponentFixtures = Record<string, UnparsedObject>;
export type FixtureExclusions = Record<string, string>;
