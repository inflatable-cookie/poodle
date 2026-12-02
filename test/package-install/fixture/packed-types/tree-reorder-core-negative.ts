// Expected-failure half of the packed TreeReorderProps proof (core root).
// The package root no longer exports TreeReorder* types: they live on
// `@inflatable-cookie/poodle-core/internal`, which is not public contract.
import type {
  TreeReorderAuthority,
  TreeReorderProps,
} from "@inflatable-cookie/poodle-core";

const authority: TreeReorderAuthority = {
  projectMovingValues: (source) => [source],
  canDrop: (candidate) => ({ accepted: true, intent: candidate.intent }),
  onDrop: () => ({ status: "committed" }),
};

export const both: TreeReorderProps = {
  reorderAuthority: authority,
  onReorder: (_from: string, _to: string, _position: "before" | "after" | "inside") => {
    void _from;
    void _to;
    void _position;
  },
};
