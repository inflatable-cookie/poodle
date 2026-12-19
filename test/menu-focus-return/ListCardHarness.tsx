import { useState } from "react";

import { AlertDialog } from "../../packages/react/components/src/AlertDialog";
import { ListCard } from "../../packages/react/components/src/ListCard";
import type { MenuItem } from "../../packages/react/components/src/types";

const items: Array<MenuItem> = [
  { value: "disabled-first", label: "Disabled first", disabled: true },
  { value: "rename", label: "Rename" },
  { value: "delete", label: "Delete" },
];

export function ListCardHarness() {
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <AlertDialog open={confirming} title="Delete?" onOpenChange={setConfirming} />
      <ListCard
        title="Media clip"
        contextMenuTrigger="leading"
        contextMenuItems={items}
        contextMenuAriaLabel="Clip actions"
        onContextAction={(value) => {
          if (value === "delete") {
            setConfirming(true);
          }
        }}
        leading={<span>M</span>}
      />
      <button type="button" style={{ marginLeft: 320 }}>
        Elsewhere
      </button>
    </>
  );
}
