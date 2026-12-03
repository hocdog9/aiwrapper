import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeProfileSettings } from "../../app/api/settings/profiles/route";

test("profile settings retain valid model perspectives and reject unknown modes", () => {
  const settings = sanitizeProfileSettings({
    GPT: { enabled: true, model: "gpt-test", perspective: "pessimist" },
    Gemini: { enabled: true, model: "gemini-test", perspective: "optimist" },
    Claude: { enabled: false, model: "claude-test", perspective: "invented" },
  }) as Record<string, { perspective?: string }>;
  assert.equal(settings.GPT.perspective, "pessimist");
  assert.equal(settings.Gemini.perspective, "optimist");
  assert.equal(settings.Claude.perspective, "standard");
});
