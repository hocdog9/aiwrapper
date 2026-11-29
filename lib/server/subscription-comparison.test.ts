import test from "node:test";
import assert from "node:assert/strict";
import { PROVIDER_SUBSCRIPTIONS, PROVIDER_SUBSCRIPTIONS_TOTAL_USD } from "../subscription-comparison";

test("provider subscription comparison includes one sourced monthly plan per model provider", () => {
  assert.deepEqual(PROVIDER_SUBSCRIPTIONS.map(plan => plan.name), ["ChatGPT Plus", "Google AI Pro", "Claude Pro"]);
  assert.equal(PROVIDER_SUBSCRIPTIONS_TOTAL_USD, 59.99);
  assert.ok(PROVIDER_SUBSCRIPTIONS.every(plan => plan.monthlyUsd > 0 && plan.url.startsWith("https://")));
});
