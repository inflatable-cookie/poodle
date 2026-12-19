import { useState } from "react";

import { Menu } from "../../packages/react/components/src/Menu";
import { ContextMenu } from "../../packages/react/components/src/ContextMenu";
import { ListCard } from "../../packages/react/components/src/ListCard";
import { SplitButton } from "../../packages/react/components/src/SplitButton";
import { Menubar } from "../../packages/react/components/src/Menubar";
import { NavigationMenu } from "../../packages/react/components/src/NavigationMenu";
import { Popover } from "../../packages/react/components/src/Popover";
import { FilterBuilder } from "../../packages/react/components/src/FilterBuilder";
import { OrderBy } from "../../packages/react/components/src/OrderBy";
import { ModelPicker } from "../../packages/react/components/src/ModelPicker";
import { ThemeSelect } from "../../packages/react/components/src/ThemeSelect";
import { RefSelect } from "../../packages/react/components/src/RefSelect";
import { Select } from "../../packages/react/components/src/Select";
import { ColorPicker } from "../../packages/react/components/src/ColorPicker";
import { DatePicker } from "../../packages/react/components/src/DatePicker";
import { DateRangePicker } from "../../packages/react/components/src/DateRangePicker";
import { DateTimePicker } from "../../packages/react/components/src/DateTimePicker";
import { DateTimeRangePicker } from "../../packages/react/components/src/DateTimeRangePicker";
import { DateTimeZonePicker } from "../../packages/react/components/src/DateTimeZonePicker";
import { AlertDialog } from "../../packages/react/components/src/AlertDialog";
import { AnchoredSurface } from "../../packages/react/components/src/AnchoredSurface";
import { useOverlayBinding } from "../../packages/react/components/src/useOverlayBinding";
import { items, options, refs, themes } from "./data";

export function Harness({ component }: { component: string }) {
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [appFocus, setAppFocus] = useState(false);
  const binding = useOverlayBinding({
    open,
    onDismiss: () => setOpen(false),
    focusSurface: true,
    restoreFocus: true,
  });

  function choose() {
    if (appFocus) {
      document.getElementById("elsewhere")?.focus();
    }
    setOpen(false);
  }

  function openDialog() {
    setDialog(true);
    // A controlled host may remove the surface after the dialog records its opener.
    setTimeout(() => setOpen(false), 100);
  }

  function onAction(value: unknown) {
    if (value === "dialog") {
      openDialog();
    } else {
      choose();
    }
  }

  function renderOverlay() {
    switch (component) {
      case "Menu":
        return <Menu items={items} onAction={onAction} trigger="Open" />;
      case "ContextMenu":
        return (
          <ContextMenu items={items} onAction={onAction}>
            Open
          </ContextMenu>
        );
      case "ListCard":
        return (
          <ListCard
            title="Card"
            leading="Open"
            contextMenuTrigger="leading"
            contextMenuItems={items}
            onContextAction={onAction}
          />
        );
      case "SplitButton":
        return (
          <SplitButton items={items} onAction={onAction}>
            Run
          </SplitButton>
        );
      case "Menubar":
        return <Menubar items={[{ value: "menu", label: "Open", items }]} onAction={onAction} />;
      case "NavigationMenu":
        return (
          <NavigationMenu items={options}>
            {() => <button type="button">Inside</button>}
          </NavigationMenu>
        );
      case "Popover":
        return (
          <Popover open={open} onOpenChange={setOpen} trigger="Open">
            <button type="button" onClick={choose}>
              Choose
            </button>
            <button type="button" onClick={openDialog}>
              Dialog
            </button>
          </Popover>
        );
      case "Binding":
        return (
          <div {...binding.root}>
            <button type="button" {...binding.trigger} onClick={() => setOpen(!open)}>
              Open
            </button>
            {open && (
              <AnchoredSurface {...binding.surface}>
                <button type="button" onClick={choose}>
                  Choose
                </button>
                <button type="button" onClick={openDialog}>
                  Dialog
                </button>
              </AnchoredSurface>
            )}
          </div>
        );
      case "FilterBuilder":
        return <FilterBuilder fields={[{ key: "name", label: "Name", kind: "text" }]} />;
      case "OrderBy":
        return <OrderBy fields={options} />;
      case "ModelPicker":
        return <ModelPicker models={options} />;
      case "ThemeSelect":
        return <ThemeSelect themes={themes} />;
      case "RefSelect":
        return <RefSelect refs={refs} />;
      case "Select":
        return <Select native={false} options={options} />;
      case "ColorPicker":
        return <ColorPicker value="#6366f1" />;
      case "DatePicker":
        return <DatePicker defaultValue="2026-03-14" />;
      case "DateRangePicker":
        return <DateRangePicker defaultValue={{ start: "2026-03-14", end: "2026-03-15" }} />;
      case "DateTimePicker":
        return <DateTimePicker defaultValue={{ date: "2026-03-14", time: "12:00" }} />;
      case "DateTimeRangePicker":
        return (
          <DateTimeRangePicker
            defaultValue={{
              start: { date: "2026-03-14", time: null },
              end: { date: "2026-03-15", time: null },
            }}
          />
        );
      case "DateTimeZonePicker":
        return (
          <DateTimeZonePicker
            defaultValue={{ date: "2026-03-14", time: "12:00", timeZone: "UTC" }}
          />
        );
    }
  }

  return (
    <>
      <AlertDialog open={dialog} title="Confirm action" onOpenChange={setDialog} />
      {renderOverlay()}
      <button id="elsewhere" type="button">
        Elsewhere
      </button>
      <label>
        <input type="checkbox" onChange={(event) => setAppFocus(event.target.checked)} />
        Move focus in callback
      </label>
      <div id="blank" style={{ position: "fixed", bottom: 0, right: 0, width: 40, height: 40 }} />
    </>
  );
}
