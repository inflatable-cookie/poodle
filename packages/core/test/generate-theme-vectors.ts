// Write the TypeScript oracles with `effigy theme-resolver:vectors`.
import { writeFileSync } from "node:fs";
import { hex } from "../src/theme-color";
import { resolveTheme } from "../src/theme-resolver";
import { customThemeTokenCases, themeCases, themeTokenCases } from "./theme-cases";

const cases = themeCases();
const roles = Object.keys(resolveTheme({ scheme: "dark" }).roles).sort();
const vectors = cases.map(({ id, settings }) => {
  const actual = resolveTheme(settings);
  return JSON.stringify({ id, settings, colors: Object.entries(actual.roles).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([, color]) => hex(color)), report: actual.report });
});
const output = [
  "{",
  `  "roles": ${JSON.stringify(roles)},`,
  '  "vectors": [',
  vectors.map((caseJson) => "    " + caseJson).join(",\n"),
  "  ]",
  "}",
  "",
].join("\n");
writeFileSync(new URL("../../contracts/headless/vectors/theme-resolver.json", import.meta.url), output);
console.log(`Wrote ${vectors.length} theme vectors with ${roles.length} roles each.`);

const tokenCases = themeTokenCases().map(({ id, tokens }) => `  ${JSON.stringify(id)}: ${JSON.stringify(tokens)}`);
writeFileSync(new URL("./theme-tokens.vectors.json", import.meta.url), `{\n${tokenCases.join(",\n")}\n}\n`);
console.log(`Wrote theme token vectors for ${tokenCases.length} presets.`);

const customTokenCases = customThemeTokenCases();
writeFileSync(
  new URL("./theme-tokens.custom.vectors.json", import.meta.url),
  `${JSON.stringify(customTokenCases, null, 2)}\n`,
);
console.log(`Wrote ${customTokenCases.length} custom theme token vectors.`);
