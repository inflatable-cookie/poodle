import { useState, useEffect, useRef } from "react";
import { Dialog } from "../../packages/react/components/src/Dialog";
import { TextInput } from "../../packages/react/components/src/TextInput";
function Field() {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return <input ref={ref} aria-label="target" />;
}
export function ReactHarness() {
  const [mode, setMode] = useState("");
  return (
    <>
      <button type="button" onClick={() => setMode("text")}>
        text
      </button>
      <button type="button" onClick={() => setMode("plain")}>
        plain
      </button>
      <button type="button" onClick={() => setMode("effect")}>
        effect
      </button>
      <Dialog
        open={!!mode}
        title="Example"
        onOpenChange={(open) => {
          if (!open) {
            setMode("");
          }
        }}
      >
        <button type="button">first</button>
        {mode === "text" ? (
          <TextInput autofocus ariaLabel="target" />
        ) : mode === "plain" ? (
          <input autoFocus aria-label="target" />
        ) : mode === "effect" ? (
          <Field />
        ) : null}
      </Dialog>
    </>
  );
}
