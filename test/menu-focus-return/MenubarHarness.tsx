import { useState } from "react";

import { Menubar } from "../../packages/react/components/src/Menubar";
import { menubarItems } from "./items";

/** `mounted` picks the prop that opens the bar before anything is pressed. */
export function MenubarHarness({ mounted }: { mounted: string | null }) {
  const [value, setValue] = useState<string | null>(mounted === "value" ? "file" : null);

  return (
    <Menubar
      items={menubarItems}
      {...(mounted === "value" ? { value, onValueChange: setValue } : {})}
      defaultValue={mounted === "defaultValue" ? "file" : null}
    />
  );
}
