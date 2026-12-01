import { mount } from "svelte";
import { createElement } from "react";
import { createRoot } from "react-dom/client";

import { requireMountElement } from "../browser-probe/mount-element";
import "@inflatable-cookie/poodle-core/tokens/styles.css";

import Harness from "./Harness.svelte";
import { Harness as ReactHarness } from "./Harness";

mount(Harness, { target: requireMountElement("svelte-mount") });
createRoot(requireMountElement("react-mount")).render(createElement(ReactHarness));
