import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { SHOP_ITEMS, SHOP_REWARDS, EMPTY_SHOP_WALLET } from "../shop";

test("shop previews and rewards are inactive and cosmetic balance starts at zero", () => {
  assert.equal(SHOP_ITEMS.length, 6);
  assert.equal(new Set(SHOP_ITEMS.map(item => item.id)).size, 6);
  assert.ok(SHOP_ITEMS.every(item => item.state === "coming-soon" && item.price > 0));
  assert.ok(SHOP_REWARDS.every(reward => !reward.enabled));
  assert.deepEqual(EMPTY_SHOP_WALLET, { balance: 0 });
});

test("shop balances persist, isolate accounts, reject client writes, and migration is repeatable", async () => {
  const db = new PGlite();
  const alice = "00000000-0000-4000-8000-000000000001";
  const bob = "00000000-0000-4000-8000-000000000002";
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql as $$select current_setting('request.jwt.claim.sub', true)::uuid$$;
      grant usage on schema auth to authenticated;
      insert into auth.users values ('${alice}'), ('${bob}');`);
    const sql = readFileSync(new URL("../../supabase/shop_credits_migration.sql", import.meta.url), "utf8");
    await db.exec(sql); await db.exec(sql);
    await db.exec(`insert into shop_wallets(user_id) values ('${alice}');
      insert into shop_wallets(user_id,balance) values ('${bob}', 200);
      set role authenticated; select set_config('request.jwt.claim.sub','${alice}',false);`);
    assert.deepEqual((await db.query("select balance from shop_wallets")).rows, [{ balance: 0 }]);
    await assert.rejects(db.exec("update shop_wallets set balance = 999"), /permission denied/);
    await assert.rejects(db.exec(`insert into shop_wallets(user_id) values ('${alice}')`), /permission denied/);
    await db.exec(`select set_config('request.jwt.claim.sub','${bob}',false);`);
    assert.deepEqual((await db.query("select balance from shop_wallets")).rows, [{ balance: 200 }]);
    await db.exec("reset role");
    await assert.rejects(db.exec(`update shop_wallets set balance = -1 where user_id = '${alice}'`), /check constraint/);
    await db.exec(`delete from auth.users where id = '${bob}'`);
    assert.equal((await db.query("select * from shop_wallets")).rows.length, 1);
  } finally { await db.close(); }
});
