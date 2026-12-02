// Installed package-export assignability proof for g16.036 Tree reorder types.
import type {
  TreeReorderAuthority as TypesAuthority,
  TreeReorderCandidate as TypesCandidate,
  TreeReorderProps as TypesProps,
  TreeReorderSubject as TypesSubject,
} from "@inflatable-cookie/poodle-react/types";
import type {
  TreeProps,
  TreeReorderAuthority as ReactAuthority,
  TreeReorderCandidate as ReactCandidate,
  TreeReorderProps as ReactProps,
  TreeReorderSubject as ReactSubject,
} from "@inflatable-cookie/poodle-react";

const authority: TypesAuthority = {
  projectMovingValues: (source) => [source],
  canDrop: (candidate) => ({ accepted: true, intent: candidate.intent }),
  onDrop: () => ({ status: "committed" }),
};

const subject: TypesSubject = {
  sourceValue: "a.ts",
  movingValues: ["a.ts", "b.ts"],
};

const candidate: TypesCandidate = {
  subject,
  intent: { targetId: "c.ts", position: "after", operation: "move" },
};

const reactAuthority: ReactAuthority = authority;
const reactSubject: ReactSubject = subject;
const reactCandidate: ReactCandidate = candidate;

const convenience: TypesProps = {
  onReorder: (_from, _to, _position) => {
    void _from;
    void _to;
    void _position;
  },
};
const exclusive: TypesProps = { reorderAuthority: authority };
const reactConvenience: ReactProps = convenience;
const reactExclusive: ReactProps = exclusive;
const reactTreeConvenience: TreeProps = convenience;
const reactTreeExclusive: TreeProps = exclusive;

export const movingCounts: number[] = [
  reactAuthority.projectMovingValues("a.ts", []).length,
  reactSubject.movingValues.length,
  reactCandidate.subject.movingValues.length,
  reactConvenience.onReorder ? 1 : 0,
  reactExclusive.reorderAuthority ? 1 : 0,
  reactTreeConvenience.onReorder ? 1 : 0,
  reactTreeExclusive.reorderAuthority ? 1 : 0,
];
