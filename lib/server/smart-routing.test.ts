import test from "node:test";
import assert from "node:assert/strict";
import { classifySmartRoute, selectSmartModel } from "../smart-routing";

test("smart routing classifies common request types without an AI call", () => {
  assert.equal(classifySmartRoute("Explain this idea in plain language"), "everyday");
  assert.equal(classifySmartRoute("Solve this probability equation: x = 3"), "math");
  assert.equal(classifySmartRoute("Debug this TypeScript function"), "code");
  assert.equal(classifySmartRoute("Compare current research and cite the evidence"), "research");
  assert.equal(classifySmartRoute(`Summarize the attached PDF ${"x".repeat(12_100)}`), "document");
});

test("smart routing favors economical models for everyday prompts and capable models for complex prompts", () => {
  const models = ["gpt-6-astra", "gpt-5-mini", "gpt-5-nano"];
  assert.equal(selectSmartModel(models, "everyday"), "gpt-5-mini");
  assert.equal(selectSmartModel(models, "math"), "gpt-6-astra");
});

test("measured reliability influences routing after a minimum sample size", () => {
  const measurements = [
    ...Array.from({ length: 4 }, () => ({ model: "claude-sonnet-5", status: "failed" as const, latencyMs: 20_000 })),
    ...Array.from({ length: 4 }, () => ({ model: "claude-haiku-5", status: "success" as const, latencyMs: 2_000 })),
  ];
  assert.equal(selectSmartModel(["claude-sonnet-5", "claude-haiku-5"], "research", measurements), "claude-haiku-5");
});

test("smart routing never selects a model outside the supplied allowlist", () => {
  assert.equal(selectSmartModel(["allowed-model"], "code", [{ model: "unavailable-coder", status: "success", latencyMs: 1 }]), "allowed-model");
});
