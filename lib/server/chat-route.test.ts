import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { POST } from "../../app/api/chat/route";
import { readGenerationResponse } from "../generation-progress";

test("real chat route streams authentication errors without request cloning", async () => {
  const request = new NextRequest("http://localhost/api/chat", {
    method: "POST", headers: { accept: "application/x-ndjson" }, body: "{}",
  });
  const result = await readGenerationResponse<{ error: string }>(await POST(request), () => {});
  assert.equal(result.ok, false);
  assert.equal(result.payload.error, "Sign in to use Merune.");
});

test("Free and guest requests cannot dispatch three providers or reserve usage", async t => {
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: "https://test.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-public",
    SUPABASE_SERVICE_ROLE_KEY: "test-service",
  };
  const previous = { ...process.env };
  Object.assign(process.env, env);
  t.after(() => {
    for (const key of Object.keys(env)) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });
  let guest = false;
  const unexpected: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const path = new URL(input).pathname;
    if (path.endsWith("/user")) return Response.json({ id: "00000000-0000-4000-8000-000000000001", is_anonymous: guest });
    if (path.endsWith("/legal_acceptances")) return Response.json({ id: "accepted" });
    if (path.endsWith("/founder_settings")) return Response.json({ paused: false, disabled: [] });
    if (path.endsWith("/workspace_status")) return Response.json({ canChat: true, premium: guest });
    unexpected.push(path);
    throw new Error("Unexpected request");
  });
  for (const anonymous of [false, true]) {
    guest = anonymous;
    const request = new NextRequest("http://localhost/api/chat", {
      method: "POST", headers: { authorization: "Bearer test-token", "content-type": "application/json" },
      body: JSON.stringify({
        requestId: "00000000-0000-4000-8000-000000000002",
        conversationId: "00000000-0000-4000-8000-000000000003",
        messages: [{ role: "user", content: "Hello" }],
        settings: { GPT: { enabled: true }, Gemini: { enabled: true }, Claude: { enabled: true } },
      }),
    });
    const response = await POST(request);
    assert.equal(response.status, 403);
    assert.equal((await response.json()).upgradeRequired, true);
  }
  assert.deepEqual(unexpected, []);
});
test("real authenticated streaming route reads the original POST body", async () => {
  const names = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SERVICE_ROLE_KEY"];
  const previous = names.map(name => process.env[name]);
  const originalFetch = globalThis.fetch;
  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://test.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "test-public";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service";
    globalThis.fetch = async () => Response.json({ id: "00000000-0000-4000-8000-000000000001", email: "test@example.com" });
    const request = new NextRequest("http://localhost/api/chat", { method: "POST", headers: {
      accept: "application/x-ndjson", authorization: "Bearer test-token", "content-type": "application/json",
    }, body: JSON.stringify({ requestId: "00000000-0000-4000-8000-000000000002", conversationId: "invalid" }) });
    const result = await readGenerationResponse<{ error: string }>(await POST(request), () => {});
    assert.equal(result.ok, false);
    assert.equal(result.payload.error, "A valid conversation ID is required.");
    assert.equal(request.bodyUsed, true);
  } finally {
    globalThis.fetch = originalFetch;
    names.forEach((name, i) => { if (previous[i] === undefined) delete process.env[name]; else process.env[name] = previous[i]; });
  }
});
