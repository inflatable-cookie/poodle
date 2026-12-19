import { useState } from "react";

import { AlertDialog } from "../../packages/react/components/src/AlertDialog";
import { IconButton } from "../../packages/react/components/src/IconButton";
import { Menu } from "../../packages/react/components/src/Menu";
import { items } from "./items";

export function Harness({ interactive }: { interactive: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const [opens, setOpens] = useState(0);

  const menu = {
    items,
    onAction: (value: string) => {
      if (value === "delete") {
        setConfirming(true);
      }
    },
    onOpenChange: (open: boolean) => {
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
