import test from "node:test";
import assert from "node:assert/strict";
import { GuestInitializationError, guestFailureCode, guestFailureMessage } from "../guest-session";

test("guest initialization exposes actionable, deployment-safe failures", () => {
  assert.equal(guestFailureCode({ code: "anonymous_provider_disabled" }), "anonymous_disabled");
  assert.equal(guestFailureCode({ status: 429, message: "rate limit" }), "rate_limited");
  assert.equal(guestFailureCode(new Error("database details that should not reach the visitor")), "backend_unavailable");

  assert.match(guestFailureMessage("anonymous_disabled"), /not enabled/i);
  assert.match(guestFailureMessage("rate_limited"), /retry/i);
  assert.doesNotMatch(guestFailureMessage("backend_unavailable"), /database|credential|secret/i);
});

test("guest initialization errors retain their stable recovery code", () => {
  const failure = new GuestInitializationError("network");
  assert.equal(failure.name, "GuestInitializationError");
  assert.equal(failure.code, "network");
  assert.equal(failure.message, guestFailureMessage("network"));
});
