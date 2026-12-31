import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { validPremiumPrice, premiumPriceId } from "../billing-plans";

test("checkout validates CAD amount and recurring interval", () => {
  const price = { active: true, currency: "cad", unit_amount: 690, recurring: { interval: "month", interval_count: 1 } };
  assert.equal(validPremiumPrice(price), true);
  assert.equal(validPremiumPrice({ ...price, recurring: { interval: "year", interval_count: 1 } }), false);
  assert.equal(validPremiumPrice({ ...price, unit_amount: 6900, recurring: { interval: "year", interval_count: 1 } }), false);
  assert.equal(validPremiumPrice({ ...price, unit_amount: 999 }), false);
  assert.equal(validPremiumPrice({ ...price, currency: "usd" }), false);
  assert.equal(validPremiumPrice({ ...price, active: false }), false);
  const before = process.env.BILLING_PREMIUM_MONTHLY_PRICE_ID;
  process.env.BILLING_PREMIUM_MONTHLY_PRICE_ID = "price_month";
  assert.equal(premiumPriceId(), "price_month");
  if (before === undefined) delete process.env.BILLING_PREMIUM_MONTHLY_PRICE_ID; else process.env.BILLING_PREMIUM_MONTHLY_PRICE_ID = before;
});

test("annual billing SQL renews monthly, preserves retries/top-ups, and limits access", async () => {
  const db = new PGlite();
  const user = "00000000-0000-4000-8000-000000000001";
  const request = "00000000-0000-4000-8000-000000000002";
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql as 'select null::uuid';
      create table public.plan_catalog(plan_id text primary key, monthly_credits integer, active boolean default true,
        requests_per_minute integer default 60, max_concurrent_requests integer default 4);
      insert into plan_catalog(plan_id,monthly_credits) values ('free',10),('premium',500);
    `);
    const original = readFileSync("supabase/managed_billing_byok_migration.sql", "utf8");
    await db.exec(original.slice(original.indexOf("create table if not exists public.user_billing"), original.indexOf("create table if not exists public.consensus_requests")));
    await db.exec(`
      create table consensus_requests(id uuid primary key, user_id uuid, billing_mode text, credit_cost integer,
        status text, response jsonb, created_at timestamptz default now(), updated_at timestamptz default now(),
        request_fingerprint text, retry_of uuid unique, retryable boolean default false);
      create table user_rate_windows(user_id uuid primary key, window_started_at timestamptz, request_count integer);
      insert into auth.users values ('${user}'); insert into user_billing(user_id) values ('${user}');
    `);
    await db.exec(readFileSync("supabase/billing_topups_migration.sql", "utf8"));
    await db.exec(readFileSync("supabase/annual_billing_migration.sql", "utf8"));
    await db.exec("create schema private; alter table auth.users add column is_anonymous boolean default false, add column email_confirmed_at timestamptz default now(), add column created_at timestamptz default now()");
    const founder = readFileSync("supabase/founder_premium_migration.sql", "utf8");
    await db.exec(founder);
    const row = async () => (await db.query<{ credits_used: number; included_credits: number; plan_id: string; current_period_start: Date; current_period_end: Date; subscription_period_end: Date }>("select * from user_billing where user_id=$1", [user])).rows[0];
    await db.query(`select sync_billing_subscription($1,'premium','cus_test','sub_test','active','year',date_trunc('month',now()),date_trunc('month',now())+interval '1 year',100)`, [user]);
    assert.equal((await row()).included_credits, 500);
    assert.ok(new Date((await row()).current_period_end) < new Date((await row()).subscription_period_end));
    await db.query(`select reserve_chat_request($1,$2,$3,null)`, [user, request, "a".repeat(64)]);
    assert.equal((await row()).credits_used, 1);
    // Re-delivery, including a different event for the same subscription period, must not refill usage.
    await db.query(`select sync_billing_subscription($1,'premium','cus_test','sub_test','active','year',date_trunc('month',now()),date_trunc('month',now())+interval '1 year',101)`, [user]);
    // A scheduled cancellation remains active until Stripe ends the subscription.
    assert.equal((await row()).plan_id, "premium");
    assert.equal((await row()).included_credits, 500);
    assert.equal((await row()).credits_used, 1);
    await db.query(`select finish_chat_request($1,$2,'{}'::jsonb,true)`, [user, request]);
    assert.equal((await row()).credits_used, 0);
    await db.query(`select apply_billing_topup($1,'cs_paid',100);`, [user]);
    await db.query(`select apply_billing_topup($1,'cs_paid',100);`, [user]);
    assert.equal((await db.query<{ total: number }>("select sum(credits)::int total from billing_topups")).rows[0].total, 100);
    // Simulate an elapsed allowance month within an active paid year.
    await db.query(`update user_billing set subscription_period_start=date_trunc('month',now())-interval '2 months',
      current_period_start=date_trunc('month',now())-interval '2 months',current_period_end=date_trunc('month',now())-interval '1 month',credits_used=500 where user_id=$1`, [user]);
    await db.exec("update billing_topups set expires_at=now()-interval '1 second'");
    await db.query("select refresh_billing_allowance($1)", [user]);
    assert.equal((await row()).credits_used, 0);
    assert.ok(new Date((await row()).current_period_end).getTime() > Date.now());
    await db.query("update user_billing set credits_used=500 where user_id=$1", [user]);
    await assert.rejects(db.query("select reserve_chat_request($1,$2,$3,null)", [user, "00000000-0000-4000-8000-000000000003", "b".repeat(64)]), /NO_CREDITS/);
    // Old events may not downgrade current paid access.
    await db.query(`select sync_billing_subscription($1,'free','cus_test','sub_test','active','month',null,null,90)`, [user]);
    assert.equal((await row()).plan_id, "premium");
    await db.query("update user_billing set subscription_period_end=now()-interval '1 second' where user_id=$1", [user]);
    await assert.rejects(db.query("select reserve_chat_request($1,$2,$3,null)", [user, "00000000-0000-4000-8000-000000000004", "c".repeat(64)]), /PLAN_LIMIT/);
    const windows = await db.query<{ window_start: Date; window_end: Date }>("select * from billing_month_window('2028-01-31T12:00:00Z','2029-01-31T12:00:00Z','2028-03-01T12:00:00Z')");
    assert.equal(new Date(windows.rows[0].window_start).toISOString(), "2028-02-29T12:00:00.000Z");
    assert.equal(new Date(windows.rows[0].window_end).toISOString(), "2028-03-31T12:00:00.000Z");
    const privilege = await db.query<{ allowed: boolean }>("select has_function_privilege('authenticated','refresh_billing_allowance(uuid)','execute') allowed");
    assert.equal(privilege.rows[0].allowed, false);
    // Migration can be safely re-run without changing usage or dates.
    await db.exec(readFileSync("supabase/annual_billing_migration.sql", "utf8"));
    assert.equal((await row()).credits_used, 500);
    await db.exec(founder);
    const grant = () => db.query("select private.grant_founder_premium($1)", [user]);
    await db.exec("update auth.users set is_anonymous=true");
    await assert.rejects(grant(), /VERIFIED_ACCOUNT_REQUIRED/);
    await db.exec("update auth.users set is_anonymous=false; update consensus_requests set status='succeeded'");
    await db.query("select sync_billing_subscription($1,'premium','cus_test','sub_test','active','month',now(),now()+interval '1 month',102)", [user]);
    await db.exec("update user_billing set credits_used=5");
    const paid = await row();
    await grant();
    assert.deepEqual(await row(), paid);
    await db.query("select sync_billing_subscription($1,'premium','cus_test','sub_test','active','month',now(),now()+interval '2 months',103)", [user]);
    assert.ok((await row()).subscription_period_end > paid.subscription_period_end);
    await db.exec("update user_billing set subscription_period_end=now()-interval '1 second'");
    const cancel = (event: number) => db.query("select sync_billing_subscription($1,'free','cus_test','sub_test','active','month',null,null,$2)", [user,event]);
    await cancel(104);
    assert.equal((await row()).plan_id, "premium");
    assert.equal((await row()).included_credits, 500);
    assert.equal((await row()).credits_used, 0);
    await db.exec("update user_billing set credits_used=5");
    await grant();
    await cancel(105);
    assert.equal((await row()).credits_used, 5);
    await db.exec("update user_billing set subscription_period_start=now()-interval '15 years', current_period_end=now()-interval '1 day'");
    await db.query("select refresh_billing_allowance($1)", [user]);
    assert.equal((await row()).credits_used, 0);
    assert.ok(new Date((await row()).current_period_end).getTime() > Date.now());
    await db.exec(readFileSync("supabase/founder_controls_migration.sql", "utf8"));
    await db.exec(readFileSync("supabase/purchase_acceptance_migration.sql", "utf8"));
    const budget = readFileSync("supabase/usage_budget_migration.sql", "utf8");
    await db.exec(budget);
    await db.exec(budget);
    const reserve = async () => (await db.query<{ id: string }>(
      "select id, reserve_chat_request($1,id,repeat('a',64),null) from (select gen_random_uuid() id) r", [user])).rows[0].id;
    const change = (revision: number, settings: object) =>
      db.query("select founder_change($1,$2,$3,'test limits')", [user, revision, JSON.stringify(settings)]);
    const call = async (id: string, cost: number, provider = "GPT") => (await db.query<{ id: string }>(
      "select founder_reserve($1,$2,$3,'fixture','answer',array['response'],$4,'{}') id", [id,user,provider,cost])).rows[0].id;
    const settle = (id: string, cost: number) =>
      db.query("select founder_finish($1,'success',$2,100,10,0,0,10,null)", [id,cost]);
    const status = async () => (await db.query<{ info: Record<string, number | boolean> }>(
      "select account_usage_status($1) info", [user])).rows[0].info;
    await change(0, { buffer_pct: 0, premium_daily_micros: 1000, premium_monthly_micros: 2000 });
    const first = await reserve();
    const concurrent = await Promise.allSettled([call(first, 700), call(first, 700, "Claude")]);
    assert.equal(concurrent.filter(result => result.status === "fulfilled").length, 1);
    const admitted = concurrent.find(result => result.status === "fulfilled");
    assert.ok(admitted?.status === "fulfilled");
    await assert.rejects(call(first, 400, "Gemini"), /DAILY_USAGE_BUDGET/);
    await settle(admitted.value, 200);
    assert.equal((await status()).planLeft, 800);
    await settle(await call(first, 800, "Gemini"), 800);
    assert.equal((await status()).dailyBlocked, true);
    await db.query("select finish_chat_request($1,$2,null,true)", [user, first]);
    assert.equal((await status()).planLeft, 1000);
    await change(1, { premium_daily_enabled: false });
    const second = await reserve();
    await settle(await call(second, 2000), 2000);
    await assert.rejects(call(second, 1, "Claude"), /MONTHLY_USAGE_BUDGET/);
    await db.query("select finish_chat_request($1,$2,'{}',false)", [user, second]);
    assert.equal((await status()).monthlyBlocked, true);
    await change(2, { premium_monthly_enabled: false });
    assert.equal((await status()).unlimited, true);
    await db.exec("delete from private.founder_premium");
    await cancel(106);
    await change(3, { free_daily_micros: 500, free_monthly_micros: 3000 });
    await db.exec("update founder_calls set created_at=now()-interval '1 day'; update user_billing set credits_used=10");
    const free = await reserve();
    await assert.rejects(call(free, 501), /DAILY_USAGE_BUDGET/);
    await db.exec(`
      insert into purchase_acceptances(session_id,user_id,customer_id,purchase_type,amount,currency,terms_version,refund_version,wording,agreement)
        values('cs_budget','${user}','cus_test','budget_topup',300,'cad','test','test','test','test');
      select apply_budget_topup('${user}','cs_budget');
      select apply_budget_topup('${user}','cs_budget');
    `);
    assert.equal((await status()).packLeft, 1000000);
    await settle(await call(free, 1000), 800);
    assert.equal((await status()).packLeft, 999700);
    assert.equal((await status()).planLeft, 0);
    await db.exec("update private.usage_packs set created_at=now()-interval '2 days'; update founder_calls set created_at=now()-interval '1 day'");
    assert.equal((await status()).planLeft, 500);
    assert.equal((await status()).packLeft, 999700);
    await db.exec("update private.usage_packs set expires_at=now()-interval '1 second'");
    assert.equal((await status()).packLeft, 0);
    await assert.rejects(call(free, 501, "Claude"), /DAILY_USAGE_BUDGET/);
    await db.exec("grant usage on schema private to authenticated; set role authenticated");
    await assert.rejects(db.query("select account_usage_status($1)", [user]), /permission denied/);
    await assert.rejects(db.query("select apply_budget_topup($1,'cs_budget')", [user]), /permission denied/);
    await assert.rejects(grant(), /permission denied/);
  } finally { await db.close(); }
});
