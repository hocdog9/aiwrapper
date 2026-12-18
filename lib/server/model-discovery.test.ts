import test from "node:test";
import assert from "node:assert/strict";
import { createModelDiscovery } from "./model-discovery";
import { defaultModelChoices } from "../model-defaults";

test("discovery caches, refreshes, coalesces and isolates credentials", async () => {
  let time = 0, calls = 0;
  const discover = createModelDiscovery(async () => { calls++; return [`model-${calls}`]; }, () => time);
  const results = await Promise.all([discover("GPT", "key"), discover("GPT", "key")]);
  assert.deepEqual(results, [["model-1"], ["model-1"]]);
  await discover("GPT", "key"); assert.equal(calls, 1);
  time += 3_600_001;
  assert.deepEqual(await discover("GPT", "key"), ["model-2"]);
  await discover("GPT", "rotated-key"); assert.equal(calls, 3);
});
test("discovery retains last good catalog on outage and retries after a minute", async () => {
  let time = 0, fail = false;
  const discover = createModelDiscovery(async () => { if (fail) throw Error("secret"); return ["good"]; }, () => time);
  await discover("Gemini", "key"); time += 3_600_001; fail = true;
  assert.deepEqual(await discover("Gemini", "key"), ["good"]);
  await assert.rejects(discover("Claude", "other"), /Claude model discovery is unavailable/);
});
test("forced discovery bypasses an unexpired catalog", async () => {
  let calls = 0;
  const discover = createModelDiscovery(async () => [`model-${++calls}`]);
  assert.deepEqual(await discover("GPT", "force-key"), ["model-1"]);
  assert.deepEqual(await discover("GPT", "force-key"), ["model-1"]);
  assert.deepEqual(await discover("GPT", "force-key", true), ["model-2"]);
});
test("cheapest priced available model wins; unknown prices never count as free", () => {
  const defaults = defaultModelChoices({ GPT: ["gpt-new-unknown", "gpt-4o-mini", "gpt-5-nano"], Gemini: ["gemini-3.5-flash-lite", "gemini-2.5-flash-lite"], Claude: ["claude-haiku-4-5", "claude-haiku-5-5-20261001"] });
  assert.equal(defaults.GPT, "gpt-5-nano");
  assert.equal(defaults.Gemini, "gemini-2.5-flash-lite");
  assert.equal(defaults.Claude, "claude-haiku-5-5-20261001");
});
