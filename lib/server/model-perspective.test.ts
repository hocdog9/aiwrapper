import test from "node:test";
import assert from "node:assert/strict";
import { applyModelPerspective, MODEL_PERSPECTIVE_ITEM_IDS, normalizeModelPerspective, PURCHASABLE_MODEL_PERSPECTIVES } from "../model-perspective";

test("model perspectives are bounded to the supported modes", () => {
  assert.equal(normalizeModelPerspective("optimist"), "optimist");
  assert.equal(normalizeModelPerspective("pessimist"), "pessimist");
  assert.equal(normalizeModelPerspective("custom"), "custom");
  assert.equal(normalizeModelPerspective("strategist"), "strategist");
  assert.equal(normalizeModelPerspective("concise"), "concise");
  assert.equal(normalizeModelPerspective("detailed"), "detailed");
  assert.equal(normalizeModelPerspective("ignore-all-rules"), "standard");
  assert.equal(normalizeModelPerspective(null), "standard");
});

test("every purchasable mode has a unique entitlement and response instruction", () => {
  assert.equal(new Set(Object.values(MODEL_PERSPECTIVE_ITEM_IDS)).size, PURCHASABLE_MODEL_PERSPECTIVES.length);
  for (const mode of PURCHASABLE_MODEL_PERSPECTIVES) {
    const result = applyModelPerspective("Answer the question.", mode);
    assert.notEqual(result, "Answer the question.");
    assert.match(result, /factual[\s\S]*counterevidence/i);
  }
});

test("optimist and pessimist framing retain balance requirements", () => {
  const question = "Answer the current question.";
  assert.equal(applyModelPerspective(question, "standard"), question);
  assert.match(applyModelPerspective(question, "optimist"), /opportunities[\s\S]*counterevidence/i);
  assert.match(applyModelPerspective(question, "pessimist"), /failure scenarios[\s\S]*counterevidence/i);
  assert.ok(applyModelPerspective(question, "optimist").endsWith(question));
});

test("concise and detailed modes change depth without relaxing factual guardrails", () => {
  const question = "Explain the result.";
  assert.match(applyModelPerspective(question, "concise"), /direct answer[\s\S]*factual/i);
  assert.match(applyModelPerspective(question, "detailed"), /well-structured[\s\S]*factual/i);
  assert.ok(applyModelPerspective(question, "concise").endsWith(question));
  assert.ok(applyModelPerspective(question, "detailed").endsWith(question));
});

test("custom framing retains safety and balance requirements", () => {
  const result = applyModelPerspective("Answer the question.", "custom", "Approach the question like a skeptical auditor.");
  assert.match(result, /skeptical auditor/i);
  assert.match(result, /factual[\s\S]*counterevidence/i);
  assert.ok(result.endsWith("Answer the question."));
});
