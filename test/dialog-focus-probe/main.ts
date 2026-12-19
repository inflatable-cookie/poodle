import { mount } from "svelte";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import Harness from "./Harness.svelte";
import { ReactHarness } from "./ReactHarness";
const target = document.getElementById("app");
if (!target) {
  throw new Error("Missing app mount");
}
if (location.hash === "#react") {
  createRoot(target).render(createElement(ReactHarness));
} else {
  mount(Harness, { target });
}
