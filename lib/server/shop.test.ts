import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { CUSTOM_ACCENT_ITEM_ID, CUSTOM_BACKGROUND_ITEM_ID, CUSTOM_LOADER_ITEM_ID, CUSTOM_MODE_ITEM_ID, CUSTOM_TEXT_ITEM_ID, SHOP_ITEMS, SHOP_REWARDS, EMPTY_SHOP_WALLET, SMART_ROUTING_ITEM_ID, STANDARD_COSMETIC_ITEM_IDS, UNLIMITED_CHATS_ITEM_ID, UNLIMITED_PROJECTS_ITEM_ID } from "../shop";
import { MODEL_PERSPECTIVE_ITEM_IDS, PURCHASABLE_MODEL_PERSPECTIVES } from "../model-perspective";

test("shop lists performance upgrades while visual customization is standard", () => {
  assert.equal(SHOP_ITEMS.length, PURCHASABLE_MODEL_PERSPECTIVES.length + 4);
  assert.equal(new Set(SHOP_ITEMS.map(item => item.id)).size, SHOP_ITEMS.length);
  assert.ok(SHOP_ITEMS.every(item => item.price === 50));
  assert.deepEqual(STANDARD_COSMETIC_ITEM_IDS, [CUSTOM_LOADER_ITEM_ID, CUSTOM_ACCENT_ITEM_ID, CUSTOM_TEXT_ITEM_ID, CUSTOM_BACKGROUND_ITEM_ID]);
  for (const cosmeticId of STANDARD_COSMETIC_ITEM_IDS) assert.equal(SHOP_ITEMS.some(item => item.id === cosmeticId), false);
  assert.equal(SHOP_ITEMS.some(item => item.id === "clean-mode"), false);
  assert.equal(SHOP_ITEMS.find(item => item.id === CUSTOM_MODE_ITEM_ID)?.state, "available");
  assert.equal(SHOP_ITEMS.find(item => item.id === UNLIMITED_CHATS_ITEM_ID)?.category, "Workspace");
  assert.equal(SHOP_ITEMS.find(item => item.id === UNLIMITED_PROJECTS_ITEM_ID)?.category, "Workspace");
  assert.equal(SHOP_ITEMS.find(item => item.id === SMART_ROUTING_ITEM_ID)?.category, "Routing");
  for (const mode of PURCHASABLE_MODEL_PERSPECTIVES) {
    assert.equal(SHOP_ITEMS.find(item => item.id === MODEL_PERSPECTIVE_ITEM_IDS[mode])?.state, "available");
  }
  assert.equal(SHOP_REWARDS.find(reward => reward.id === "invite")?.enabled, true);
  assert.equal(SHOP_REWARDS.find(reward => reward.id === "feedback")?.enabled, true);
  assert.equal(SHOP_REWARDS.find(reward => reward.id === "weekly")?.enabled, true);
  assert.ok(SHOP_REWARDS.filter(reward => reward.id !== "weekly").every(reward => reward.credits === 50));
  assert.equal(SHOP_REWARDS.find(reward => reward.id === "weekly")?.credits, 10);
  assert.deepEqual(EMPTY_SHOP_WALLET, { balance: 0 });
});

test("standard visual customization does not require a shop purchase", () => {
  for (const route of [
    "app/api/shop/cosmetics/route.ts",
    "app/api/shop/cosmetics/accent/route.ts",
    "app/api/shop/cosmetics/text/route.ts",
    "app/api/shop/cosmetics/background/route.ts",
  ]) {
    const source = readFileSync(route, "utf8");
    assert.doesNotMatch(source, /Purchase .*Rewards first/);
    assert.doesNotMatch(source, /Create an account before .*cosmetic/);
  }
  const purchaseRoute = readFileSync("app/api/shop/purchases/route.ts", "utf8");
  for (const itemId of STANDARD_COSMETIC_ITEM_IDS) assert.doesNotMatch(purchaseRoute, new RegExp(itemId));
});

test("Concise and Detailed mode purchases are enabled by the latest migration", () => {
  const migration = readFileSync("supabase/concise_detailed_modes_migration.sql", "utf8");
  assert.match(migration, /'mode-concise', 'mode-detailed'/);
  assert.match(migration, /create or replace function public\.purchase_shop_item/);
  assert.match(migration, /p_price <> 50/);
  assert.match(migration, /grant execute on function public\.purchase_shop_item\(uuid, text, integer\) to service_role/);
});

test("Smart Routing purchase is enabled by its server-only migration", () => {
  const migration = readFileSync("supabase/smart_routing_migration.sql", "utf8");
  assert.match(migration, /'smart-routing'/);
  assert.match(migration, /p_price <> 50/);
  assert.match(migration, /revoke all on function public\.purchase_shop_item/);
  assert.match(migration, /grant execute on function public\.purchase_shop_item\(uuid, text, integer\) to service_role/);
});

test("weekly activity rewards are repeatable weekly, server-only, and require three successful UTC days", () => {
  const migration = readFileSync("supabase/weekly_activity_reward_migration.sql", "utf8");
  assert.match(migration, /status = 'succeeded'/);
  assert.match(migration, /select distinct \(created_at at time zone 'UTC'\)::date/);
  assert.match(migration, /v_days < 3/);
  assert.match(migration, /unique \(user_id, week_start\)/);
  assert.match(migration, /where user_id = p_user_id and week_start = v_week_start/);
  assert.match(migration, /values \('weekly_activity', v_grant_id, p_user_id, p_reward\)/);
  assert.match(migration, /p_reward <> 10/);
  assert.match(migration, /revoke all on function public\.claim_weekly_activity_reward\(uuid, integer\)/);
  assert.match(migration, /grant execute on function public\.claim_weekly_activity_reward\(uuid, integer\) to service_role/);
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
      select claim_shop_referral('${bob}', 'invite_code_1234', 50);
      select claim_shop_referral('${bob}', 'invite_code_1234', 50);
      select claim_shop_referral('${alice}', 'invite_code_1234', 50);`);
    assert.deepEqual((await db.query(`select balance from shop_wallets where user_id = '${alice}'`)).rows, [{ balance: 50 }]);
    assert.equal((await db.query("select * from shop_referrals")).rows.length, 1);
    assert.deepEqual((await db.query("select source, amount from shop_credit_events")).rows, [{ source: "referral", amount: 50 }]);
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
