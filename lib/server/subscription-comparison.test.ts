import test from "node:test";
import assert from "node:assert/strict";
import {
  PROVIDER_SUBSCRIPTIONS,
  PROVIDER_SUBSCRIPTIONS_TOTAL_CAD,
  USD_TO_CAD_COMPARISON_RATE,
} from "../subscription-comparison";

test("provider subscription comparison includes one sourced monthly plan per model provider", () => {
  assert.deepEqual(PROVIDER_SUBSCRIPTIONS.map(plan => plan.name), ["ChatGPT Plus", "Google AI Pro", "Claude Pro"]);
  assert.equal(USD_TO_CAD_COMPARISON_RATE, 1.4378);
  assert.equal(PROVIDER_SUBSCRIPTIONS_TOTAL_CAD, 86.25);
  assert.ok(PROVIDER_SUBSCRIPTIONS.every(plan => plan.monthlyCad > plan.monthlyUsd && plan.url.startsWith("https://")));
});
