import test from "node:test";
import assert from "node:assert/strict";
import { normalizeCustomMode } from "../custom-mode";

test("custom modes require a bounded name and useful instructions", () => {
  assert.deepEqual(normalizeCustomMode({ name: "  Skeptic  ", instruction: "  Question assumptions and look for counterevidence.  " }), {
    name: "Skeptic",
    instruction: "Question assumptions and look for counterevidence.",
  });
  assert.equal(normalizeCustomMode({ name: "", instruction: "Long enough instructions" }), null);
  assert.equal(normalizeCustomMode({ name: "Skeptic", instruction: "short" }), null);
  assert.equal(normalizeCustomMode({ name: "x".repeat(41), instruction: "Long enough instructions" }), null);
});
