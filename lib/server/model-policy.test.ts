import test from "node:test";
import assert from "node:assert/strict";
import { resolveModelChoices, DEFAULT_MODELS } from "./model-policy";
import { selectRecentModels } from "./providers";

test("default fallback catalogs retain only the three most recent choices", () => {
  const previous = process.env.GEMINI_ALLOWED_MODELS;
  delete process.env.GEMINI_ALLOWED_MODELS;
  try {
    const choices = resolveModelChoices({});
    assert.equal(choices.Gemini.length, 3);
    assert.ok(!choices.Gemini.includes(DEFAULT_MODELS.Gemini));
    assert.ok(choices.Gemini.includes("gemini-3.7-flash"));
    assert.ok(choices.Gemini.includes("gemini-3.5-flash-lite"));
  } finally {
    if (previous === undefined) delete process.env.GEMINI_ALLOWED_MODELS;
    else process.env.GEMINI_ALLOWED_MODELS = previous;
  }
});

test("plan allowlists override environment choices without exposing extra models", () => {
  const previous = process.env.GEMINI_ALLOWED_MODELS;
  process.env.GEMINI_ALLOWED_MODELS = "model-a, model-b,model-a";
  try {
    assert.deepEqual(resolveModelChoices({}).Gemini, ["model-a", "model-b"]);
    assert.deepEqual(resolveModelChoices({ Gemini: ["plan-only"] }).Gemini, ["plan-only"]);
    assert.throws(() => resolveModelChoices({ Gemini: "invalid" }), /Invalid plan/);
    assert.throws(() => resolveModelChoices({ Gemini: [null, " "] }), /No valid models/);
  } finally {
    if (previous === undefined) delete process.env.GEMINI_ALLOWED_MODELS;
    else process.env.GEMINI_ALLOWED_MODELS = previous;
  }
});

test("economy defaults pick the low-cost supported choice rather than list order", async () => {
  const { defaultModelChoices } = await import("../model-defaults");
  assert.deepEqual(defaultModelChoices({
    GPT: ["gpt-4.1-mini", "gpt-4o-mini"],
    Gemini: ["gemini-3.8-flash", "gemini-3.5-flash-lite"],
    Claude: ["claude-3-5-sonnet-20241022", "claude-haiku-4-5"],
  }), { GPT: "gpt-4o-mini", Gemini: "gemini-3.5-flash-lite", Claude: "claude-haiku-4-5" });
  assert.equal(defaultModelChoices({ GPT: ["plan-only"] }).GPT, "plan-only");
});

test("model menus keep only three recent general model choices", () => {
  assert.deepEqual(selectRecentModels([
    { id: "gemini-2.5-flash" },
    { id: "gemini-3-flash-preview" },
    { id: "gemini-3.1-flash-lite" },
    { id: "gemini-3.1-pro-preview" },
    { id: "gemini-2.5-flash-lite" },
  ]), ["gemini-3.1-flash-lite", "gemini-3.1-pro-preview", "gemini-3-flash-preview"]);
});

test("provider timestamps win and dated snapshots are hidden when an alias exists", () => {
  assert.deepEqual(selectRecentModels([
    { id: "claude-haiku-5-5", createdAt: 30 },
    { id: "claude-haiku-5-5-20261101", createdAt: 31 },
    { id: "claude-sonnet-5-5", createdAt: 40 },
    { id: "claude-opus-5-5", createdAt: 50 },
    { id: "claude-haiku-4-5", createdAt: 20 },
  ]), ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"]);
});
