import { SpecimenGroup } from "../SpecimenGroup";
import { useState, type CSSProperties } from "react";
import { AlertDialog, Button } from "@inflatable-cookie/poodle-react";
import { SpecimenLayout } from "../SpecimenLayout";

const hintStyle: CSSProperties = { margin: 0, fontSize: "0.75rem", color: "var(--poodle-color-text-secondary)" };
const cardStyle: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "0.125rem",
  padding: "0.5rem 0.75rem",
  borderRadius: "0.375rem",
  background: "var(--poodle-color-background-panel)",
};
const cardSpanStyle: CSSProperties = { color: "var(--poodle-color-text-secondary)", fontSize: "0.8125rem" };

export function AlertDialogSpecimen() {
  const [dangerOpen, setDangerOpen] = useState(false);
  const [warningOpen, setWarningOpen] = useState(false);
  const [asyncOpen, setAsyncOpen] = useState(false);
  const [lastAction, setLastAction] = useState("");
  const [axisOpen, setAxisOpen] = useState<Record<string, boolean>>({});

  async function simulateAsync(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    setLastAction("Async confirm completed");
  }

  const setAxis = (key: string, open: boolean) => setAxisOpen((prev) => ({ ...prev, [key]: open }));

  return (
    <SpecimenLayout
      sizes={(size) => (
        <>
          <Button variant="secondary" onClick={() => setAxis(`size-${size}`, true)}>
            Open {size} dialog
          </Button>
          <AlertDialog
            open={axisOpen[`size-${size}`] ?? false}
            onOpenChange={(open) => setAxis(`size-${size}`, open)}
            title="Delete this item?"
            description="This action cannot be undone. The item and all associated data will be permanently removed."
            confirmLabel="Delete"
            cancelLabel="Keep it"
            size={size}
          />
        </>
      )}
      densities={(density) => (
        <>
          <Button variant="secondary" onClick={() => setAxis(`density-${density}`, true)}>
            Open {density} dialog
          </Button>
          <AlertDialog
            open={axisOpen[`density-${density}`] ?? false}
            onOpenChange={(open) => setAxis(`density-${density}`, open)}
            title="Delete this item?"
            description="This action cannot be undone. The item and all associated data will be permanently removed."
            confirmLabel="Delete"
            cancelLabel="Keep it"
            density={density}
          />
        </>
      )}
    >
      <SpecimenGroup label="Danger tone">
        <div className="poodle-specimen__row">
          <Button tone="danger" onClick={() => setDangerOpen(true)}>
            Delete item
          </Button>
        </div>
                  <AlertDialog
                    open={dangerOpen}
                    title="Delete this item?"
                    description="This action cannot be undone. The item and all associated data will be permanently removed."
                    confirmLabel="Delete"
                    cancelLabel="Keep it"
                    onConfirm={() => {
                      setLastAction("Item deleted");
                      setDangerOpen(false);
                    }}
                    onCancel={() => setDangerOpen(false)}
                    onOpenChange={(open) => setDangerOpen(open)}
                  />
      </SpecimenGroup>

              <SpecimenGroup label="Warning tone">
        <div className="poodle-specimen__row">
          <Button variant="secondary" onClick={() => setWarningOpen(true)}>
            Reset settings
          </Button>
        </div>
                  <AlertDialog
                    open={warningOpen}
                    title="Reset all settings?"
                    description="Your customized settings will be restored to their default values."
                    tone="warning"
                    confirmLabel="Reset"
                    cancelLabel="Cancel"
                    onConfirm={() => {
                      setLastAction("Settings reset");
                      setWarningOpen(false);
                    }}
                    onCancel={() => setWarningOpen(false)}
                    onOpenChange={(open) => setWarningOpen(open)}
                  />
      </SpecimenGroup>

              <SpecimenGroup label="Async confirm">
        <div className="poodle-specimen__row">
          <Button tone="danger" onClick={() => setAsyncOpen(true)}>
            Archive project
          </Button>
        </div>
                  <AlertDialog
                    open={asyncOpen}
                    title="Archive this project?"
                    description="The project will be hidden from active lists but can still be restored later."
                    confirmLabel="Archive"
                    workingLabel="Archiving…"
                    onConfirm={async () => {
                      await simulateAsync();
                      setAsyncOpen(false);
                    }}
                    onCancel={() => setAsyncOpen(false)}
                    onOpenChange={(open) => setAsyncOpen(open)}
                  >
                    <div style={cardStyle}>
                      <strong>Roadmap Cleanup</strong>
                      <span style={cardSpanStyle}>14 linked tasks will move to the archived view.</span>
                    </div>
                  </AlertDialog>
      </SpecimenGroup>

      {lastAction ? (
        <p style={hintStyle}>
          Last action: <strong>{lastAction}</strong>
        </p>
      ) : null}
    </SpecimenLayout>
  );
}
