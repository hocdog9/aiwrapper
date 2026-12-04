import test from "node:test";
import assert from "node:assert/strict";
import { customModelHint, isCustomModelId } from "../custom-model";

test("custom model IDs stay within their selected provider family", () => {
  assert.equal(isCustomModelId("GPT", "gpt-6.2-sol"), true);
  assert.equal(isCustomModelId("GPT", "ft:gpt-5-mini:team:model"), true);
  assert.equal(isCustomModelId("Gemini", "gemini-4-carbon"), true);
  assert.equal(isCustomModelId("Gemini", "tunedModels/my-model"), true);
  assert.equal(isCustomModelId("Claude", "claude-sonnet-5-5"), true);
  assert.equal(isCustomModelId("GPT", "claude-sonnet-5-5"), false);
  assert.equal(isCustomModelId("Gemini", "gemini model; rm -rf"), false);
  assert.match(customModelHint("Claude"), /claude/);
});
