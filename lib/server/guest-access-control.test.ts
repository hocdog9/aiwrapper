import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { NextRequest } from "next/server";
import * as profiles from "../../app/api/settings/profiles/route";
import * as cosmetics from "../../app/api/shop/cosmetics/route";
import * as accent from "../../app/api/shop/cosmetics/accent/route";
import * as background from "../../app/api/shop/cosmetics/background/route";
import * as clean from "../../app/api/shop/cosmetics/clean/route";
import * as mode from "../../app/api/shop/cosmetics/mode/route";
import * as text from "../../app/api/shop/cosmetics/text/route";

test("guest requests cannot reach saved settings or cosmetic storage", async t => {
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: "https://test.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "public-test",
    SUPABASE_SERVICE_ROLE_KEY: "service-test",
  };
  const previous = { ...process.env };
  t.after(() => {
    for (const key of Object.keys(env)) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });
  Object.assign(process.env, env);
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ id: "00000000-0000-4000-8000-000000000001", is_anonymous: true }));
  const handlers = [profiles.GET, profiles.PUT, profiles.DELETE, cosmetics.GET, cosmetics.POST, cosmetics.PUT,
    accent.POST, accent.PUT, background.POST, background.PUT, clean.PUT, mode.POST, text.POST, text.PUT];
  for (const handler of handlers) {
    const response = await handler(new NextRequest("http://localhost", { headers: { authorization: "Bearer test" } }));
    assert.equal(response.status, 401);
  }
  assert.equal(fetch.mock.callCount(), handlers.length);
});

test("guest access stays owner-scoped and saved settings require a permanent account", async () => {
  const db = new PGlite();
  const guest = "00000000-0000-4000-8000-000000000001";
  const other = "00000000-0000-4000-8000-000000000002";
  const sql = (name: string) => readFileSync(`supabase/${name}.sql`, "utf8");
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users(id uuid primary key, is_anonymous boolean);
      insert into auth.users values ('${guest}', true), ('${other}', false);
      create function auth.uid() returns uuid language sql stable as
        $$ select current_setting('request.jwt.claim.sub')::uuid $$;
      grant usage on schema auth to authenticated;
      create table shop_wallets(user_id uuid);
      create table shop_credit_events(user_id uuid);
      alter table shop_wallets enable row level security;
      alter table shop_credit_events enable row level security;
      grant select on shop_wallets, shop_credit_events to authenticated;
      insert into shop_wallets values ('${guest}');
    `);
    await db.exec(sql("schema"));
    await db.exec(sql("projects_migration"));
    await db.exec(`grant select, insert, update, delete on chat_sessions, api_profiles to authenticated;
      insert into projects(id, user_id, name) values ('${other}', '${other}', 'Other');
      create policy broad_read on projects for select using (true);
      create policy broad_read on shop_wallets for select using (true);
      create policy broad_write on api_profiles for insert with check (true);`);
    await db.exec(sql("guest_access_control_migration"));
    await db.exec(sql("guest_access_control_migration"));
    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${guest}';
      insert into projects(id, user_id, name) values ('${guest}', '${guest}', 'Mine');
      insert into chat_sessions(id, user_id, title, project_id) values ('${guest}', '${guest}', 'Mine', '${guest}');`);
    assert.deepEqual((await db.query("select name from projects")).rows, [{ name: "Mine" }]);
    assert.deepEqual((await db.query("select * from shop_wallets")).rows, []);
    await assert.rejects(db.exec(`update chat_sessions set project_id = '${other}'`), /row-level security/);
    const save = `insert into api_profiles(user_id, name) values ('${guest}', 'Settings')`;
    await assert.rejects(db.exec(save), /row-level security/);
    await db.exec(`reset role; update auth.users set is_anonymous = false where id = '${guest}'; set role authenticated;`);
    await db.exec(save);
    assert.deepEqual((await db.query("select name from api_profiles")).rows, [{ name: "Settings" }]);
  } finally {
    await db.close();
  }
});
