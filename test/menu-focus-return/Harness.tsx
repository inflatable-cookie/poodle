import { useState } from "react";

import { AlertDialog } from "../../packages/react/components/src/AlertDialog";
import { IconButton } from "../../packages/react/components/src/IconButton";
import { Menu } from "../../packages/react/components/src/Menu";
import { items } from "./items";

/** `late` is a controlled host that applies each change in a later update. */
export function Harness({ interactive, late }: { interactive: boolean; late: boolean }) {
  const [hostOpen, setHostOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [opens, setOpens] = useState(0);

  const menu = {
    items,
    open: late ? hostOpen : null,
    onAction: (value: string) => {
      if (value === "delete") {
        setConfirming(true);
      }
    },
    onOpenChange: (open: boolean) => {
      if (late) {
        setTimeout(() => setHostOpen(open), open ? 0 : 300);
      }
      if (open) {
        setOpens((count) => count + 1);
      }
    },
  };

  return (
    <>
      <AlertDialog open={confirming} title="Delete?" onOpenChange={setConfirming} />
      {interactive ? (
        <Menu
          {...menu}
          triggerIsInteractive
          trigger={(state) => (
            <IconButton
              icon="ellipsis"
              ariaLabel="Actions"
              expanded={state.expanded}
              hasPopup={state.hasPopup}
            />
          )}
        />
      ) : (
        <Menu {...menu} triggerAriaLabel="Actions" trigger="Actions" />
      )}
      <button type="button" style={{ marginLeft: 320 }}>
        Elsewhere
      </button>
      <output>{opens}</output>
    </>
  );
}
