export const items = [
  { value: "rename", label: "Rename" },
  { value: "delete", label: "Delete" },
  { value: "move", label: "Move", children: [{ value: "archive", label: "Archive" }] },
];

export const menubarItems = [
  {
    value: "file",
    label: "File",
    items: [
      { value: "new", label: "New" },
      { value: "open", label: "Open" },
    ],
  },
  {
    value: "edit",
    label: "Edit",
    items: [
      { value: "undo", label: "Undo", disabled: true },
      { value: "redo", label: "Redo" },
    ],
  },
];
