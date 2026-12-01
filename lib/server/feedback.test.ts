import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("feedback storage is private and bounded", () => {
  const sql = readFileSync("supabase/feedback_migration.sql", "utf8");
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /revoke all on public\.product_feedback from public, anon, authenticated/i);
  assert.match(sql, /char_length\(message\) between 10 and 4000/i);
  assert.match(sql, /may_contact boolean not null default false/i);
  assert.match(sql, /grant execute on function public\.submit_product_feedback/i);
});

test("only the first valid feedback atomically awards credits", async () => {
  const db = new PGlite();
  const user = "00000000-0000-4000-8000-000000000001";
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users(id uuid primary key, created_at timestamptz not null default now());
      create function auth.uid() returns uuid language sql as $$select current_setting('request.jwt.claim.sub', true)::uuid$$;
      grant usage on schema auth to authenticated; insert into auth.users(id) values ('${user}');`);
    await db.exec(readFileSync("supabase/shop_credits_migration.sql", "utf8"));
    const migration = readFileSync("supabase/feedback_migration.sql", "utf8");
    await db.exec(migration); await db.exec(migration);
    await db.exec(`select submit_product_feedback('${user}', 'idea', 'Please add a useful feature.', false);
      select submit_product_feedback('${user}', 'problem', 'This part was confusing to use.', true);`);
    assert.deepEqual((await db.query(`select balance from shop_wallets where user_id = '${user}'`)).rows, [{ balance: 100 }]);
    assert.deepEqual((await db.query("select source, amount from shop_credit_events where source='feedback'")).rows, [{ source: "feedback", amount: 100 }]);
    assert.equal((await db.query("select * from product_feedback")).rows.length, 2);
  } finally { await db.close(); }
});
