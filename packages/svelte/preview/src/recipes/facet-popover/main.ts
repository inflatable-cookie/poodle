import "@inflatable-cookie/poodle-core/tokens/styles.css";
import "@inflatable-cookie/poodle-core/tokens/theme-eclipse.css";
import "@inflatable-cookie/poodle-core/styles/anchored-surface.css";
import { mount } from "svelte";
import FacetPopover from "./FacetPopover.svelte";

const target = document.querySelector("main");
if (target) mount(FacetPopover, { target });
