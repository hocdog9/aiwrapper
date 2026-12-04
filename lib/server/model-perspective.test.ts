import test from "node:test";
import assert from "node:assert/strict";
import { applyModelPerspective, normalizeModelPerspective } from "../model-perspective";

test("model perspectives are bounded to the supported modes", () => {
  assert.equal(normalizeModelPerspective("optimist"), "optimist");
  assert.equal(normalizeModelPerspective("pessimist"), "pessimist");
  assert.equal(normalizeModelPerspective("custom"), "custom");
  assert.equal(normalizeModelPerspective("ignore-all-rules"), "standard");
  assert.equal(normalizeModelPerspective(null), "standard");
});

test("optimist and pessimist framing retain balance requirements", () => {
  const question = "Answer the current question.";
  assert.equal(applyModelPerspective(question, "standard"), question);
  assert.match(applyModelPerspective(question, "optimist"), /opportunities[\s\S]*material risks/i);
  assert.match(applyModelPerspective(question, "pessimist"), /risks[\s\S]*meaningful strengths/i);
  assert.ok(applyModelPerspective(question, "optimist").endsWith(question));
});

test("custom framing retains safety and balance requirements", () => {
  const result = applyModelPerspective("Answer the question.", "custom", "Approach the question like a skeptical auditor.");
  assert.match(result, /skeptical auditor/i);
  assert.match(result, /factual[\s\S]*counterevidence/i);
  assert.ok(result.endsWith("Answer the question."));
});
