import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { GET, PUT, sanitizeProfileSettings } from "../../app/api/settings/profiles/route";

test("existing settings take priority over old profiles and stale IDs cannot create duplicates", async t => {
  const owner = "00000000-0000-4000-8000-000000000001";
  const legacy = { id: "00000000-0000-4000-8000-000000000002", name: "Personal", settings: {} };
  const saved = { id: "00000000-0000-4000-8000-000000000003", name: "Settings", settings: { smartRouting: true } };
  const previous = process.env;
  process.env = { ...previous, NEXT_PUBLIC_SUPABASE_URL: "https://test.supabase.co", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test" };
  t.after(() => { process.env = previous; });
  const fetch = t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL) => {
    const url = new URL(input.toString());
    if (url.pathname === "/auth/v1/user") return Response.json({ id: owner, is_anonymous: false });
    assert.equal(url.searchParams.get("user_id"), `eq.${owner}`);
    return Response.json([legacy, saved]);
  });
  const headers = { authorization: "Bearer test" };
  const url = "http://localhost/api/settings/profiles";
  const loaded = await GET(new NextRequest(url, { headers }));
  assert.equal((await loaded.json()).current.id, saved.id);
  const conflict = await PUT(new NextRequest(url, {
    method: "PUT", headers, body: JSON.stringify({ ...legacy, name: "Settings" }),
  }));
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).current.settings.smartRouting, true);
  assert.equal(fetch.mock.callCount(), 4);
});

test("profile settings retain valid model perspectives and reject unknown modes", () => {
  const settings = sanitizeProfileSettings({
    GPT: { enabled: true, model: "gpt-test", perspective: "pessimist" },
    Gemini: { enabled: true, model: "gemini-test", perspective: "optimist" },
    Claude: { enabled: false, model: "claude-test", perspective: "invented" },
  }) as Record<string, { perspective?: string }>;
  assert.equal(settings.GPT.perspective, "pessimist");
  assert.equal(settings.Gemini.perspective, "optimist");
  assert.equal(settings.Claude.perspective, "standard");
});

test("profile settings retain only an explicit Smart Routing preference", () => {
  assert.equal(sanitizeProfileSettings({ smartRouting: true }).smartRouting, true);
  assert.equal(sanitizeProfileSettings({ smartRouting: "true" }).smartRouting, false);
});
