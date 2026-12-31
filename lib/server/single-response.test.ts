import test from "node:test";
import assert from "node:assert/strict";
import { makeResponse } from "./consensus-request";

test("one successful provider returns its original answer without claiming agreement", () => {
  const responses = [{ provider: "GPT" as const, content: "The answer is **B**." }];
  for (const errors of [[], [{ provider: "Gemini", message: "Unavailable" }]]) {
    const result = makeResponse(responses, errors, "request");
    assert.equal(result.consensus, responses[0].content);
    assert.equal(result.agreementScore, null);
    assert.deepEqual(result.claims, []);
    assert.deepEqual(result.agreements, []);
    assert.deepEqual(result.disagreements, []);
    assert.deepEqual(result.errors, errors);
    assert.equal("usage" in result, false);
  }
});

test("multiple responses still produce a comparison", () => {
  const result = makeResponse([
    { provider: "GPT", content: "The correct answer is B because plants absorb sunlight." },
    { provider: "Gemini", content: "The correct answer is B because plants absorb sunlight." },
  ], [], "request");
  assert.equal(result.agreementScore, null);
  assert.equal(result.summary, "Comparison unavailable");
  assert.deepEqual(result.disagreements, []);
});
