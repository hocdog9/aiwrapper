import test from "node:test";
import assert from "node:assert/strict";
import { providerErrorDetails } from "./provider-diagnostics";
import { describeClaudeEmptyResponse, describeGeminiEmptyResponse, extractClaudeText, geminiThinkingConfig, safeProviderError } from "./providers";

test("decodes Gemini errors without exposing API keys", () => {
  const details = providerErrorDetails(new Error(JSON.stringify({ error: { code: 400, message: "Invalid key AIzaExampleSecret at https://example.com?key=another-secret" } })));
  assert.equal(details.status, 400);
  assert.ok(details.message.includes("Invalid key"));
  assert.ok(!details.message.includes("AIzaExampleSecret"));
  assert.ok(!details.message.includes("another-secret"));
});

test("redacts configured credentials even when they have an unfamiliar format", () => {
  const previous = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "custom-secret-value";
  try {
    assert.equal(providerErrorDetails(new Error("Rejected custom-secret-value")).message, "Rejected [REDACTED]");
    assert.equal(providerErrorDetails(null).status, null);
  } finally {
    if (previous === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previous;
  }
});

test("Claude text extraction ignores non-text blocks and reports empty stop metadata", () => {
  assert.equal(extractClaudeText([
    { type: "thinking", text: "hidden reasoning" },
    { type: "text", text: "  Visible answer  " },
  ]), "Visible answer");

  const error = describeClaudeEmptyResponse(
    [{ type: "thinking" }, { type: "tool_use" }],
    "end_turn",
  );
  assert.equal(error.message,
    "Claude returned no text (stop_reason=end_turn, content_types=thinking,tool_use)");
});

test("Gemini empty responses retain safe finish diagnostics", () => {
  const error = describeGeminiEmptyResponse({
    candidates: [{ finishReason: "MAX_TOKENS" }],
    usageMetadata: { thoughtsTokenCount: 4096, candidatesTokenCount: 0 },
  });
  assert.equal(error.message,
    "Gemini returned no text (finish_reason=MAX_TOKENS, block_reason=none, thoughts_tokens=4096, candidate_tokens=0)");
  assert.match(safeProviderError(error), /output allowance/i);
});

test("newer Gemini models use low thinking and 2.5 Flash-Lite uses a fixed budget", () => {
  assert.deepEqual(geminiThinkingConfig("gemini-4-hydrogen"), { thinkingLevel: "LOW" });
  assert.deepEqual(geminiThinkingConfig("gemini-3.8-flash"), { thinkingLevel: "LOW" });
  assert.deepEqual(geminiThinkingConfig("gemini-2.5-flash-lite"), { thinkingBudget: 512 });
});
