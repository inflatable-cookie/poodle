import iconNodes from "lucide-static/icon-nodes.json";
import type { IconNodes, IconSet } from "../../packages/core/src/icons/types";

const icons: IconSet = {};
for (const [name, entries] of Object.entries(iconNodes)) {
  const nodes: IconNodes = [];
  for (const [tag, attributes] of entries) {
    if (typeof tag !== "string" || typeof attributes !== "object" || attributes === null) {
      throw new Error(`Invalid fixture icon ${name}`);
    }
    const props: Record<string, string> = {};
    for (const [key, value] of Object.entries(attributes)) {
      if (typeof value !== "string") {
        throw new Error(`Invalid fixture icon attribute ${name}.${key}`);
      }
      props[key] = value;
    }
    nodes.push([tag, props]);
  }
  icons[name] = nodes;
}

export { icons as parityIcons };
