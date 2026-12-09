import assert from "node:assert/strict";
import test from "node:test";
import { buildClaudeRequest } from "./providers";

test("Claude response requests cache a growing conversation with a five-minute automatic breakpoint", () => {
  const request = buildClaudeRequest({
    model: "claude-haiku-5-5",
    prompt: "unused flattened prompt",
    claudeSystemPrompt: "Answer the latest user message.",
    claudeConversation: [
      { role: "user", content: "First question" },
      { role: "assistant", content: "First answer" },
      { role: "user", content: "Follow-up question" },
    ],
  });

  assert.deepEqual(request.cache_control, { type: "ephemeral" });
  assert.equal(request.max_tokens, 16_000);
  assert.deepEqual(request.output_config, { effort: "low" });
  assert.equal(request.system, "Answer the latest user message.");
  assert.equal(request.messages.length, 3);
  assert.equal(request.messages[2]?.role, "user");
});

test("Claude synthesis requests do not create one-use cache entries", () => {
  const request = buildClaudeRequest({ model: "claude-haiku-5-5", prompt: "Compare these answers." });
  assert.equal("cache_control" in request, false);
  assert.equal(request.max_tokens, 16_000);
  assert.equal(request.messages.length, 1);
});

test("Claude models without adaptive thinking retain the requested output budget", () => {
  const request = buildClaudeRequest({ model: "claude-haiku-4-5", prompt: "Answer briefly.", maxOutputTokens: 2048 });
  assert.equal(request.max_tokens, 2048);
  assert.equal("output_config" in request, false);
});
