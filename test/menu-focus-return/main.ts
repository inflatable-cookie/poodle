import "../../packages/tokens/artifacts/css/poodle-tokens.css";
import "../../packages/tokens/artifacts/css/poodle-themes.css";
import "../../packages/tokens/artifacts/css/poodle-density-default.css";
import "../../packages/tokens/artifacts/css/poodle-control-size-md.css";

import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { mount } from "svelte";

import { requireMountElement } from "../browser-probe/mount-element";
import { Harness as ReactHarness } from "./Harness";
import Harness from "./Harness.svelte";

document.documentElement.dataset.theme = "eclipse";
document.documentElement.dataset.density = "default";
document.documentElement.dataset.controlSize = "md";

const query = new URLSearchParams(location.search);
const interactive = query.has("interactive");
const late = query.has("late");
const slow = query.has("slow");
const mounted = query.has("mounted");
const target = requireMountElement("mount");

if (query.get("framework") === "react") {
  createRoot(target).render(createElement(ReactHarness, { interactive, late, slow, mounted }));
} else {
  mount(Harness, { target, props: { interactive, late, slow, mounted } });
}
