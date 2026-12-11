import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { subscriptionRewardCredits } from "../subscription-rewards";

test("monthly and annual subscription rewards use the same monthly earning rate", () => {
  assert.equal(subscriptionRewardCredits("month"), 65);
  assert.equal(subscriptionRewardCredits("year"), 780);
});

test("reward rebalance preserves historical grants and enforces the new amounts", () => {
  const migration = readFileSync("supabase/reward_credit_rebalance_migration.sql", "utf8");
  assert.match(migration, /credits_awarded in \(25, 65, 300, 780\)/);
  assert.match(migration, /p_interval = 'month' then 65 when p_interval = 'year' then 780/);
  assert.match(migration, /p_price <> 50/);
  assert.match(migration, /v_reward integer := 50/);
});

test("paid subscription rewards are atomic, idempotent, and server-only", async () => {
  const db = new PGlite();
  const user = "00000000-0000-4000-8000-000000000001";
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users(id uuid primary key, created_at timestamptz not null default now());
      create function auth.uid() returns uuid language sql as $$select current_setting('request.jwt.claim.sub', true)::uuid$$;
      grant usage on schema auth to authenticated; insert into auth.users(id) values ('${user}');`);
    await db.exec(readFileSync("supabase/shop_credits_migration.sql", "utf8"));
    await db.exec(`create table api_profiles(user_id uuid not null references auth.users(id), settings jsonb not null);
      insert into api_profiles values ('${user}', '{"GPT":{"perspective":"optimist"},"Gemini":{"perspective":"pessimist"}}');
      create table user_billing(
      user_id uuid primary key references auth.users(id), plan_id text not null, subscription_status text not null,
      stripe_subscription_id text, updated_at timestamptz default now()
    ); insert into user_billing values ('${user}', 'premium', 'active', 'sub_test', now());`);
    const migration = readFileSync("supabase/subscription_rewards_migration.sql", "utf8");
    await db.exec(migration); await db.exec(migration);
    assert.deepEqual((await db.query("select item_id from shop_purchases order by item_id")).rows,
      [{ item_id: "mode-optimist" }, { item_id: "mode-pessimist" }]);
    await db.exec(`insert into shop_preferences(user_id, clean_mode) values ('${user}', false);`);
    const cleanModeMigration = readFileSync("supabase/clean_mode_default_migration.sql", "utf8");
    await db.exec(cleanModeMigration); await db.exec(cleanModeMigration);
    assert.deepEqual((await db.query("select clean_mode from shop_preferences where user_id = $1", [user])).rows, [{ clean_mode: true }]);
    const jpegBackgroundMigration = readFileSync("supabase/jpeg_background_migration.sql", "utf8");
    await db.exec(jpegBackgroundMigration); await db.exec(jpegBackgroundMigration);
    await db.exec(`insert into shop_custom_backgrounds(user_id, kind, value, mime_type)
      values ('${user}', 'image', 'data:image/jpeg;base64,/9j/2Q==', 'image/jpeg');`);

    await db.exec(`select grant_subscription_shop_credits('${user}', 'in_month', 'sub_test', 'month', 65);
      select grant_subscription_shop_credits('${user}', 'in_month', 'sub_test', 'month', 65);
      select grant_subscription_shop_credits('${user}', 'in_year', 'sub_test', 'year', 780);`);
    assert.deepEqual((await db.query("select balance from shop_wallets")).rows, [{ balance: 845 }]);
    assert.equal((await db.query("select * from shop_subscription_rewards")).rows.length, 2);
    assert.deepEqual((await db.query("select source, sum(amount)::int amount from shop_credit_events group by source")).rows,
      [{ source: "subscription", amount: 845 }]);
    await assert.rejects(db.exec(`select grant_subscription_shop_credits('${user}', 'in_bad', 'sub_test', 'month', 780)`), /INVALID_SUBSCRIPTION_REWARD/);
    await assert.rejects(db.exec(`select grant_subscription_shop_credits('${user}', 'in_wrong', 'sub_other', 'month', 65)`), /INELIGIBLE_SUBSCRIPTION_REWARD/);
    await db.exec(`select purchase_shop_item('${user}', 'custom-loader', 50)`);
    assert.deepEqual((await db.query("select balance from shop_wallets")).rows, [{ balance: 795 }]);
    await db.exec(`select purchase_shop_item('${user}', 'custom-background', 50)`);
    assert.deepEqual((await db.query("select balance from shop_wallets")).rows, [{ balance: 745 }]);
    await db.exec(`select purchase_shop_item('${user}', 'custom-mode', 50)`);
    assert.deepEqual((await db.query("select balance from shop_wallets")).rows, [{ balance: 695 }]);
    await db.exec(`update shop_wallets set balance = 125 where user_id = '${user}'; select purchase_shop_item('${user}', 'mode-skeptic', 50)`);
    assert.deepEqual((await db.query("select balance from shop_wallets")).rows, [{ balance: 75 }]);
    await assert.rejects(db.exec(`set role authenticated; select grant_subscription_shop_credits('${user}', 'in_client', 'sub_test', 'month', 65)`), /permission denied/);
  } finally { await db.close(); }
});
