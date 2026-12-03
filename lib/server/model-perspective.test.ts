import test from "node:test";
import assert from "node:assert/strict";
import { applyModelPerspective, normalizeModelPerspective } from "../model-perspective";

test("model perspectives are bounded to the three supported modes", () => {
  assert.equal(normalizeModelPerspective("optimist"), "optimist");
  assert.equal(normalizeModelPerspective("pessimist"), "pessimist");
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
