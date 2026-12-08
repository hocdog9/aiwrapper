import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { CUSTOM_ACCENT_ITEM_ID, CUSTOM_BACKGROUND_ITEM_ID, CUSTOM_LOADER_ITEM_ID, CUSTOM_MODE_ITEM_ID, CUSTOM_TEXT_ITEM_ID, SHOP_ITEMS, SHOP_REWARDS, EMPTY_SHOP_WALLET, UNLIMITED_CHATS_ITEM_ID, UNLIMITED_PROJECTS_ITEM_ID } from "../shop";
import { MODEL_PERSPECTIVE_ITEM_IDS, PURCHASABLE_MODEL_PERSPECTIVES } from "../model-perspective";

test("shop lists all implemented rewards while invite rewards are enabled", () => {
  assert.equal(SHOP_ITEMS.length, 15);
  assert.equal(new Set(SHOP_ITEMS.map(item => item.id)).size, 15);
  assert.ok(SHOP_ITEMS.every(item => item.price === 100));
  assert.equal(SHOP_ITEMS.find(item => item.id === CUSTOM_LOADER_ITEM_ID)?.state, "available");
  assert.equal(SHOP_ITEMS.find(item => item.id === CUSTOM_ACCENT_ITEM_ID)?.state, "available");
  assert.equal(SHOP_ITEMS.find(item => item.id === CUSTOM_TEXT_ITEM_ID)?.state, "available");
  assert.equal(SHOP_ITEMS.some(item => item.id === "clean-mode"), false);
  assert.equal(SHOP_ITEMS.find(item => item.id === CUSTOM_BACKGROUND_ITEM_ID)?.state, "available");
  assert.equal(SHOP_ITEMS.find(item => item.id === CUSTOM_MODE_ITEM_ID)?.state, "available");
  assert.equal(SHOP_ITEMS.find(item => item.id === UNLIMITED_CHATS_ITEM_ID)?.category, "Workspace");
  assert.equal(SHOP_ITEMS.find(item => item.id === UNLIMITED_PROJECTS_ITEM_ID)?.category, "Workspace");
  for (const mode of PURCHASABLE_MODEL_PERSPECTIVES) {
    assert.equal(SHOP_ITEMS.find(item => item.id === MODEL_PERSPECTIVE_ITEM_IDS[mode])?.state, "available");
  }
  assert.equal(SHOP_REWARDS.find(reward => reward.id === "invite")?.enabled, true);
  assert.equal(SHOP_REWARDS.find(reward => reward.id === "feedback")?.enabled, true);
  assert.equal(SHOP_REWARDS.find(reward => reward.id === "weekly")?.enabled, false);
  assert.ok(SHOP_REWARDS.every(reward => reward.credits === 100));
  assert.deepEqual(EMPTY_SHOP_WALLET, { balance: 0 });
});

test("shop balances persist, isolate accounts, reject client writes, and migration is repeatable", async () => {
  const db = new PGlite();
  const alice = "00000000-0000-4000-8000-000000000001";
  const bob = "00000000-0000-4000-8000-000000000002";
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users(id uuid primary key, created_at timestamptz not null default now());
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

test("referral awards are atomic, single-use, and reject self referrals", async () => {
  const db = new PGlite();
  const alice = "00000000-0000-4000-8000-000000000001";
  const bob = "00000000-0000-4000-8000-000000000002";
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users(id uuid primary key, created_at timestamptz not null default now());
      create function auth.uid() returns uuid language sql as $$select current_setting('request.jwt.claim.sub', true)::uuid$$;
      grant usage on schema auth to authenticated;
      insert into auth.users(id, created_at) values ('${alice}', now() - interval '2 days');`);
    const sql = readFileSync(new URL("../../supabase/shop_credits_migration.sql", import.meta.url), "utf8");
    await db.exec(sql);
    await db.exec(`insert into shop_referral_codes(user_id, code, created_at)
      values ('${alice}', 'invite_code_1234', now() - interval '1 day');
      insert into auth.users(id) values ('${bob}');
      select claim_shop_referral('${bob}', 'invite_code_1234', 100);
      select claim_shop_referral('${bob}', 'invite_code_1234', 100);
      select claim_shop_referral('${alice}', 'invite_code_1234', 100);`);
    assert.deepEqual((await db.query(`select balance from shop_wallets where user_id = '${alice}'`)).rows, [{ balance: 100 }]);
    assert.equal((await db.query("select * from shop_referrals")).rows.length, 1);
    assert.deepEqual((await db.query("select source, amount from shop_credit_events")).rows, [{ source: "referral", amount: 100 }]);
    await db.exec(`update shop_wallets set balance = 800 where user_id = '${alice}';
      select redeem_custom_loader('${alice}', 100, 'data:image/png;base64,AAAA');
      select redeem_custom_loader('${alice}', 100, 'data:image/png;base64,BBBB');
      select redeem_custom_accent('${alice}', 100, '#123abc');
      select redeem_custom_accent('${alice}', 100, '#ABCDEF');`);
    assert.deepEqual((await db.query(`select balance from shop_wallets where user_id = '${alice}'`)).rows, [{ balance: 600 }]);
    assert.deepEqual((await db.query("select item_id, image_data_url from shop_cosmetics")).rows,
      [{ item_id: "custom-loader", image_data_url: "data:image/png;base64,BBBB" }]);
    assert.deepEqual((await db.query("select color from shop_custom_accents")).rows, [{ color: "#ABCDEF" }]);
    assert.deepEqual((await db.query("select loading_item_id, accent_color from shop_preferences")).rows,
      [{ loading_item_id: "custom-loader", accent_color: "#ABCDEF" }]);
  } finally { await db.close(); }
});
