export const items = [
  { value: "disabled-first", label: "Disabled first", disabled: true },
  { value: "choose", label: "Choose" },
  { value: "dialog", label: "Dialog" },
  { value: "disabled-last", label: "Disabled last", disabled: true },
];

export const options = [
  { value: "name", label: "Name" },
  { value: "date", label: "Date" },
];

const swatch = { canvas: "#fff", border: "#ddd", surface: "#fff", accent: "#2563eb", text: "#111" };
export const themes = options.map((option) => ({ ...option, swatch }));
export const refs = options.map((option) => ({ ...option, kind: "branch" as const }));
