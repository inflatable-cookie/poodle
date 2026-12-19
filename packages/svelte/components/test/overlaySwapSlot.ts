export interface Slot {
  kind: "Dialog" | "AlertDialog" | "Drawer";
  open?: boolean;
  modal?: boolean;
  initialFocus?: "auto" | "none";
  /** A control inside the overlay focuses itself from its own effect. */
  autofocus?: boolean;
}
