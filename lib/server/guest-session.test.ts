import test from "node:test";
import assert from "node:assert/strict";
import { GuestInitializationError, guestFailureCode, guestFailureMessage } from "../guest-session";
import { requestCaptchaToken } from "../turnstile";

test("guest initialization exposes actionable, deployment-safe failures", () => {
  assert.equal(guestFailureCode({ code: "anonymous_provider_disabled" }), "anonymous_disabled");
  assert.equal(guestFailureCode({ code: "captcha_failed" }), "verification_failed");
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

test("Turnstile skips unconfigured deployments and retries with a fresh widget", async t => {
  const previous = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const removed: string[] = [];
  let attempts = 0;
  const browser = {
    setTimeout, clearTimeout,
    turnstile: {
      render: (_element: unknown, options: { callback: (token: string) => void; "error-callback": () => void }) => {
        attempts++;
        if (attempts === 1) options["error-callback"]();
        else options.callback("token-" + attempts);
        return String(attempts);
      },
      remove: (id: string) => removed.push(id),
    },
  };
  const documentMock = {
    createElement: () => ({}),
    head: { append: (script: { onload: () => void }) => queueMicrotask(script.onload) },
    getElementById: () => ({}),
  };
  Object.assign(globalThis, { window: browser, document: documentMock });
  t.after(() => {
    Reflect.deleteProperty(globalThis, "window");
    Reflect.deleteProperty(globalThis, "document");
    if (previous === undefined) delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    else process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = previous;
  });
  delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  assert.equal(await requestCaptchaToken("guest-verification"), undefined);
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "test-site-key";
  await assert.rejects(requestCaptchaToken("guest-verification"), { code: "verification_failed" });
  assert.equal(await requestCaptchaToken("guest-verification"), "token-2");
  assert.equal(await requestCaptchaToken("account-verification"), "token-3");
  assert.deepEqual(removed, ["1", "2", "3"]);
});
