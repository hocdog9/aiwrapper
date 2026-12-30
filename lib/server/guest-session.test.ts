import test from "node:test";
import assert from "node:assert/strict";
import { AuthClient } from "@supabase/supabase-js";
import { GuestInitializationError, guestFailureCode, guestFailureMessage, restoreBrowserSession } from "../guest-session";
import { requestCaptchaToken } from "../turnstile";

test("signup confirmation restores the verified session before guest initialization", async t => {
  const location = {
    href: "https://www.askmerune.com/#type=signup&access_token=mock&refresh_token=mock&token_type=bearer&expires_in=3600",
    hash: "#type=signup",
  };
  Object.assign(globalThis, { window: { location }, document: {} });
  t.after(() => {
    Reflect.deleteProperty(globalThis, "window");
    Reflect.deleteProperty(globalThis, "document");
  });
  const client = new AuthClient({
    url: "https://test.supabase.co/auth/v1", storageKey: "signup-link-test",
    autoRefreshToken: false, persistSession: false,
    fetch: async () => Response.json({ id: "verified-user", is_anonymous: false }),
  });
  const session = await restoreBrowserSession(client, true);
  assert.equal(session?.user.id, "verified-user");
  assert.equal(location.hash, "");
  assert.equal((await restoreBrowserSession(client, false))?.user.id, "verified-user");
});

test("an expired verification link cannot silently fall through to guest sign-in", async t => {
  const location = { href: "https://www.askmerune.com/#error_code=otp_expired" };
  Object.assign(globalThis, { window: { location }, document: {} });
  t.after(() => {
    Reflect.deleteProperty(globalThis, "window");
    Reflect.deleteProperty(globalThis, "document");
  });
  const client = new AuthClient({
    url: "https://test.supabase.co/auth/v1", storageKey: "expired-link-test",
    autoRefreshToken: false, persistSession: false,
  });
  await assert.rejects(restoreBrowserSession(client, true), { code: "signup_link" });
  assert.equal(await restoreBrowserSession(client, false), null);
});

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
