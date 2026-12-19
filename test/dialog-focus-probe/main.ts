import { mount } from "svelte";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import Harness from "./Harness.svelte";
import { ReactHarness } from "./ReactHarness";
if (location.hash === "#react")
  createRoot(document.getElementById("app")!).render(createElement(ReactHarness));
else mount(Harness, { target: document.getElementById("app")! });
