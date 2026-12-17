import "@inflatable-cookie/poodle-core/tokens/styles.css";
import { createRoot } from "react-dom/client";
import { mount } from "svelte";

import { ListCard } from "../../packages/react/components/src/ListCard";
import { Pill } from "../../packages/react/components/src/Pill";
import { requireMountElement } from "../browser-probe/mount-element";
import Harness from "./Harness.svelte";

const crowded = [
  "Annual subscription",
  "Requires approval",
  "Available in selected regions",
  "Excludes introductory offers",
  "UnbrokenBadgeLabel".repeat(6),
];

const cards = [
  { title: "Plans", labels: ["Active"] },
  { title: "Annual subscription with team billing and regional availability", labels: crowded },
  { title: "Compact plan", labels: crowded, layout: "compact", href: "#plan" },
  { title: "Stacked plan", labels: crowded, layout: "stacked" },
] as const;

mount(Harness, { target: requireMountElement("svelte-mount"), props: { cards } });
createRoot(requireMountElement("react-mount")).render(
  cards.map(({ title, labels, ...props }) => (
    <ListCard
      key={title}
      title={title}
      leading="PL"
      badges={labels.map((label) => (
        <Pill key={label}>{label}</Pill>
      ))}
      {...props}
    />
  )),
);
