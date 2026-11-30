/**
 * Fails when the browser theme colours in src/shared/theme/constants.ts drift
 * from --background in src/styles/theme.css. Next.js metadata cannot read CSS
 * variables, so the two copies are kept in sync by this check.
 *
 *   npm run check:theme
 */
import { readFileSync } from "node:fs";

const css = readFileSync("src/styles/theme.css", "utf8");
const constants = readFileSync("src/shared/theme/constants.ts", "utf8");

/** First `--background` declared inside the block that starts with `selector`. */
function cssBackground(selector) {
  const start = css.indexOf(selector);
  const match = css.slice(start).match(/--background:\s*(#[0-9a-fA-F]{3,8})/);
  return match?.[1].toLowerCase();
}

const expected = {
  light: cssBackground(":root,\n[data-theme=\"light\"]"),
  dark: cssBackground("[data-theme=\"dark\"] {"),
};

let failed = false;
for (const [theme, value] of Object.entries(expected)) {
  const match = constants.match(new RegExp(`${theme}:\\s*"(#[0-9a-fA-F]{3,8})"`));
  const actual = match?.[1].toLowerCase();
  if (!value || actual !== value) {
    failed = true;
    console.error(`THEME_BROWSER_COLOR.${theme} is ${actual ?? "missing"}, theme.css --background is ${value ?? "missing"}`);
  }
}
if (failed) process.exit(1);
console.log("Browser theme colours match theme.css.");
