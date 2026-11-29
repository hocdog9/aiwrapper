import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { FREE_CHAT_LIMIT, FREE_PROJECT_LIMIT, hasUnlimitedWorkspace } from "../workspace-limits";

test("free workspace limits and Premium exemption are explicit", () => {
  assert.equal(FREE_CHAT_LIMIT, 2);
  assert.equal(FREE_PROJECT_LIMIT, 1);
  assert.equal(hasUnlimitedWorkspace("free", "active"), false);
  assert.equal(hasUnlimitedWorkspace("premium", "inactive"), false);
  assert.equal(hasUnlimitedWorkspace("premium", "active"), true);
  assert.equal(hasUnlimitedWorkspace("premium", "trialing"), true);
});

test("database triggers enforce free limits and exempt active Premium accounts", async () => {
  const db = new PGlite();
  const freeUser = "00000000-0000-4000-8000-000000000001";
  const premiumUser = "00000000-0000-4000-8000-000000000002";
  try {
    await db.exec(`create role anon; create role authenticated;
      create schema auth;
      create table auth.users(id uuid primary key);
      create table user_billing(user_id uuid primary key, plan_id text, subscription_status text, current_period_end timestamptz);
      create table chat_sessions(id uuid primary key, user_id uuid not null references auth.users(id));
      create table projects(id uuid primary key, user_id uuid not null references auth.users(id));
      insert into auth.users values ('${freeUser}'), ('${premiumUser}');
      insert into user_billing values
        ('${freeUser}', 'free', 'active', now() + interval '1 month'),
        ('${premiumUser}', 'premium', 'active', now() + interval '1 month');`);
    const migration = readFileSync(new URL("../../supabase/free_workspace_limits_migration.sql", import.meta.url), "utf8");
    await db.exec(migration);
    await db.exec(`insert into chat_sessions values
      ('10000000-0000-4000-8000-000000000001', '${freeUser}'),
      ('10000000-0000-4000-8000-000000000002', '${freeUser}');
      insert into projects values ('20000000-0000-4000-8000-000000000001', '${freeUser}');`);
    await assert.rejects(db.exec(`insert into chat_sessions values ('10000000-0000-4000-8000-000000000003', '${freeUser}')`), /FREE_CHAT_LIMIT/);
    await assert.rejects(db.exec(`insert into projects values ('20000000-0000-4000-8000-000000000002', '${freeUser}')`), /FREE_PROJECT_LIMIT/);
    await db.exec(`insert into chat_sessions values
      ('30000000-0000-4000-8000-000000000001', '${premiumUser}'),
      ('30000000-0000-4000-8000-000000000002', '${premiumUser}'),
      ('30000000-0000-4000-8000-000000000003', '${premiumUser}');
      insert into projects values
      ('40000000-0000-4000-8000-000000000001', '${premiumUser}'),
      ('40000000-0000-4000-8000-000000000002', '${premiumUser}');`);
    assert.equal((await db.query<{ count: number }>(`select count(*)::int as count from chat_sessions where user_id = '${premiumUser}'`)).rows[0]?.count, 3);
    assert.equal((await db.query<{ count: number }>(`select count(*)::int as count from projects where user_id = '${premiumUser}'`)).rows[0]?.count, 2);
  } finally { await db.close(); }
});
