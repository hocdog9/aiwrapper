import test from "node:test";
import assert from "node:assert/strict";
import { COMPOSER_EXAMPLE_PROMPTS, nextComposerPromptIndex } from "../composer-prompts";

test("composer examples showcase questions that benefit from multiple perspectives", () => {
  assert.ok(COMPOSER_EXAMPLE_PROMPTS.length >= 6);
  assert.equal(new Set(COMPOSER_EXAMPLE_PROMPTS).size, COMPOSER_EXAMPLE_PROMPTS.length);
  assert.ok(COMPOSER_EXAMPLE_PROMPTS.every(prompt => prompt.endsWith(".") || prompt.endsWith("?")));
});

test("rotating composer examples never immediately repeat", () => {
  for (let current = 0; current < COMPOSER_EXAMPLE_PROMPTS.length; current += 1) {
    assert.notEqual(nextComposerPromptIndex(current, () => 0), current);
    assert.notEqual(nextComposerPromptIndex(current, () => 0.999999), current);
  }
});
