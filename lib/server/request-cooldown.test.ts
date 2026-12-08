import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("chat request cooldown allows only one reservation every five seconds", async () => {
  const db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key);
    create table public.consensus_requests (
      id uuid primary key,
      user_id uuid not null references auth.users(id),
      created_at timestamptz not null default now()
    );
  `);
  const migration = await readFile(new URL("../../supabase/request_cooldown_migration.sql", import.meta.url), "utf8");
  await db.exec(migration);

  const userId = "00000000-0000-4000-8000-000000000001";
  await db.query("insert into auth.users(id) values ($1)", [userId]);
  await db.query("insert into public.consensus_requests(id, user_id) values ($1, $2)", ["00000000-0000-4000-8000-000000000002", userId]);

  await assert.rejects(
    db.query("insert into public.consensus_requests(id, user_id) values ($1, $2)", ["00000000-0000-4000-8000-000000000003", userId]),
    /RATE_LIMITED_5_SECONDS/,
  );

  await db.query("update public.chat_request_cooldowns set last_reserved_at = clock_timestamp() - interval '5 seconds' where user_id = $1", [userId]);
  await db.query("insert into public.consensus_requests(id, user_id) values ($1, $2)", ["00000000-0000-4000-8000-000000000004", userId]);
  const result = await db.query<{ count: number }>("select count(*)::integer as count from public.consensus_requests where user_id = $1", [userId]);
  assert.equal(result.rows[0]?.count, 2);

  await db.close();
});
