import "../../packages/tokens/artifacts/css/poodle-tokens.css";
import "../../packages/tokens/artifacts/css/poodle-themes.css";
import "../../packages/tokens/artifacts/css/poodle-styles.css";
import "../../packages/tokens/artifacts/css/poodle-density-default.css";
import "../../packages/tokens/artifacts/css/poodle-control-size-md.css";
import "../../packages/core/src/styles/text-input.css";

import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { requireMountElement } from "../browser-probe/mount-element";
import { mount } from "svelte";

import Harness from "./Harness.svelte";
import { Harness as ReactHarness } from "./Harness";

// The theme comes from the URL so the probe can prove both a light and a dark one.
const theme = new URLSearchParams(location.search).get("theme") ?? "eclipse";
document.documentElement.dataset.theme = theme;
document.documentElement.dataset.density = "default";
document.documentElement.dataset.controlSize = "md";

mount(Harness, { target: requireMountElement("svelte-mount") });
createRoot(requireMountElement("react-mount")).render(createElement(ReactHarness));
