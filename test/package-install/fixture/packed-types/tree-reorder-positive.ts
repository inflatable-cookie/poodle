// Positive packed proof for g16.036 Tree reorder authority types.
//
// Verify that Tree reorder types agree across both Svelte public import paths.
import type {
  TreeReorderAuthority as SvelteRootAuthority,
  TreeReorderCandidate as SvelteRootCandidate,
  TreeReorderProps as SvelteRootProps,
  TreeReorderSubject as SvelteRootSubject,
} from "@inflatable-cookie/poodle-svelte";
import type {
  TreeReorderAuthority as SvelteTypesAuthority,
  TreeReorderCandidate as SvelteTypesCandidate,
  TreeReorderProps as SvelteTypesProps,
  TreeReorderSubject as SvelteTypesSubject,
} from "@inflatable-cookie/poodle-svelte/types";

const authority: SvelteRootAuthority = {
  projectMovingValues: (source) => [source],
  canDrop: (candidate) => ({ accepted: true, intent: candidate.intent }),
  onDrop: () => ({ status: "committed" }),
};

const subject: SvelteRootSubject = {
  sourceValue: "a.ts",
  movingValues: ["a.ts", "b.ts"],
};

const candidate: SvelteRootCandidate = {
  subject,
  intent: { targetId: "c.ts", position: "after", operation: "move" },
};

const svelteTypesAuthority: SvelteTypesAuthority = authority;
const svelteTypesSubject: SvelteTypesSubject = subject;
const svelteTypesCandidate: SvelteTypesCandidate = candidate;

const convenience: SvelteRootProps = {
  onReorder: (_from, _to, _position) => {
    void _from;
    void _to;
    void _position;
  },
};
const exclusive: SvelteRootProps = { reorderAuthority: authority };
const svelteTypesConvenience: SvelteTypesProps = convenience;
const svelteTypesExclusive: SvelteTypesProps = exclusive;

export const movingCounts: number[] = [
  authority.projectMovingValues("a.ts", []).length,
  svelteTypesAuthority.projectMovingValues("a.ts", []).length,
  subject.movingValues.length,
  svelteTypesSubject.movingValues.length,
  candidate.subject.movingValues.length,
  svelteTypesCandidate.subject.movingValues.length,
  convenience.onReorder ? 1 : 0,
  svelteTypesConvenience.onReorder ? 1 : 0,
  exclusive.reorderAuthority ? 1 : 0,
  svelteTypesExclusive.reorderAuthority ? 1 : 0,
];
