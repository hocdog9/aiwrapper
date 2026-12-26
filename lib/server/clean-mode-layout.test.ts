import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("Clean mode hides decorative dividers without hiding interactive controls", () => {
  const css = readFileSync("app/page.module.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const hidden = [...css.matchAll(/([^{}]+)\{[^{}]*display\s*:\s*none\b[^{}]*\}/g)]
    .flatMap(match => match[1].split(",").map(selector => selector.trim()));
  for (const control of ["composer", "settingsTabsHeader", "providerSetting", "consensusBody", "advancedSettings", "rewardsTabs"]) {
    assert.ok(!hidden.includes(".cleanMode ." + control), control + " must remain visible");
  }
  assert.ok(hidden.includes(".cleanMode .messageContent hr"));
});
