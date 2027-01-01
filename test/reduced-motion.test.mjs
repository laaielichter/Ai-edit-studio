import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const studio = readFileSync("public/studio.css", "utf8");
const launch = readFileSync("public/launch.css", "utf8");

test("#280: the editor respects prefers-reduced-motion like the start page", () => {
  const media = /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{([^}]*\{[^}]*\}[^}]*)\}/.exec(studio);
  assert.ok(media, "studio.css has a prefers-reduced-motion: reduce block");
  const body = media[1];
  assert.match(body, /\*[^{]*\{[^}]*\}/, "the rule covers all elements");
  assert.match(body, /animation\s*:\s*none\s*!important/, "animations are disabled");
  assert.match(body, /transition\s*:\s*none\s*!important/, "transitions are disabled");
  assert.match(launch, /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/, "launch.css keeps its own rule");
  assert.ok(/animation\s*:/.test(studio.replace(media[0], "")), "studio.css actually declares animations to disable");
  assert.ok(/transition\s*:/.test(studio.replace(media[0], "")), "studio.css actually declares transitions to disable");
  // Video playback is driven by media elements, not CSS animations or transitions.
  assert.doesNotMatch(body, /video\s*\{/, "the reduce-motion rule does not hide or freeze video elements");
});
