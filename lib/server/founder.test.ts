import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { GET, POST } from "../../app/api/admin/route";
import { POST as session } from "../../app/api/admin/session/route";
import { ProviderResponseError } from "./providers";
import { budgetedInput, guardedProvider, quote } from "./spending";
import { modelPricing } from "./model-pricing";
import { ECONOMY_MODELS } from "../model-defaults";
import { paymentRecord } from "./founder-payments";
import { validateControls } from "./founder";
import type Stripe from "stripe";

const user = "00000000-0000-4000-8000-000000000001";
const requestId = "00000000-0000-4000-8000-000000000002";
const price = {
  inputMicrosPerMillion: 1000000, outputMicrosPerMillion: 2000000,
  cachedInputMicrosPerMillion: 100000, cacheWriteInputMicrosPerMillion: 1500000,
  maxExtraMicros: 0, source: "fixture", verifiedAt: "2025-01-01",
};
const input = { provider: "GPT" as const, model: "fixture", apiKey: "test", prompt: "sensitive input" };

test("daily caps require independent booleans and positive integer allowances", () => {
  assert.equal(validateControls({ free_daily_enabled: true, free_daily_micros: 30000, premium_daily_enabled: false, premium_monthly_micros: 2000000 }), true);
  for (const cap of [0, -1, 1.5, "30", null, 1000000001]) {
    assert.equal(validateControls({ free_daily_micros: cap }), false);
  }
  assert.equal(validateControls({ premium_daily_enabled: "false" }), false);
});

test("Stripe reporting counts a paid subscription invoice once and ignores subscription checkout", () => {
  const event = { id: "evt_test", created: 123, livemode: false, type: "invoice.paid",
    data: { object: { id: "in_test", amount_paid: 690, currency: "cad", customer: "cus_test" } } };
  const record = paymentRecord(event as unknown as Stripe.Event);
  assert.equal(record?.amount, 690);
  assert.equal(record?.live, false);
  assert.equal(record?.reference, "in_test");
  assert.equal(paymentRecord({ ...event, type: "checkout.session.completed" } as unknown as Stripe.Event), null);
});

test("business reports isolate live payments and expenses are idempotent", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid,is_anonymous boolean,created_at timestamptz);
      create table user_billing(user_id uuid,plan_id text,subscription_status text,subscription_period_end timestamptz,included_credits int,credits_used int,updated_at timestamptz);
      create table shop_wallets(user_id uuid primary key,balance int default 0,updated_at timestamptz);
      create table shop_credit_events(user_id uuid,source text,amount int,source_id uuid);
      create table shop_purchases(user_id uuid,price_paid int,item_id text);
      create table billing_topups(user_id uuid,credits int,expires_at timestamptz);
      create table consensus_requests(id uuid,user_id uuid,status text,created_at timestamptz);`);
    for (const name of ["founder_controls","founder_business","founder_credit"]) await db.exec(readFileSync("supabase/"+name+"_migration.sql","utf8"));
    const grant = () => db.query("select founder_adjust($1,$1,$2,'reward',50,'support')",[user,requestId]);
    await grant();
    await assert.rejects(grant());
    assert.equal((await db.query<{ balance: number }>("select balance from shop_wallets")).rows[0].balance,50);
    await db.exec(`insert into founder_payments(event_id,live,reference,kind,amount,currency,created_at)
      values('test',false,'test','topup',420,'cad',now()),('live',true,'live','topup',690,'cad',now());`);
    const result = await db.query<{ amount: number }>("select (founder_business(now()-interval '1 day',now()+interval '1 second',true)->'payments'->0->>'amount')::int amount");
    assert.equal(result.rows[0].amount, 690);
    const expense = { id: requestId, description: "Hosting", category: "Hosting", amount: 100, currency: "USD", frequency: "once", incurred: "2025-01-01" };
    const save = () => db.query("select founder_expense($1,$2,'monthly bill')",[user,JSON.stringify(expense)]);
    await save();
    await assert.rejects(save());
    await db.exec("insert into founder_expenses(id,actor,description,category,amount,currency,incurred,frequency) values(gen_random_uuid(),gen_random_uuid(),'Domain','Domain',100,'CAD','2025-01-01','annual')");
    const annual = await db.query<{ total: number }>("select sum(cents)::int total from generate_series('2025-01-01'::date,'2025-12-01'::date,interval '1 month') d cross join lateral founder_allocations(d::date) where category='Domain'");
    assert.equal(annual.rows[0].total,100);
    await db.exec(`insert into consensus_requests values(gen_random_uuid(),'${user}','succeeded',now()-interval '35 days'),
      (gen_random_uuid(),'${user}','succeeded',now()-interval '28 days')`);
    const cohort = await db.query<{ d7: number }>("select d7::int from founder_retention(now()-interval '40 days',now())");
    assert.equal(cohort.rows[0].d7,100);
    await db.query("select * from founder_performance(now()-interval '1 day',now())");
  } finally { await db.close(); }
});

test("admin routes deny missing credentials, non-admin accounts and guests", async () => {
  const previous = { ...process.env };
  const originalFetch = globalThis.fetch;
  const env = { FOUNDER_USER_IDS: user, NEXT_PUBLIC_SUPABASE_URL: "https://test.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "public-test", SUPABASE_SERVICE_ROLE_KEY: "service-test" };
  try {
    Object.assign(process.env, env);
    globalThis.fetch = async () => Response.json({ id: user, is_anonymous: false });
    const allowed = await session(new NextRequest("http://localhost/api/admin/session", {
      method: "POST", headers: { authorization: "Bearer token" },
    }));
    assert.equal(allowed.status, 200);
    assert.match(allowed.headers.get("set-cookie") ?? "", /Path=\/admin;.*HttpOnly/i);
    for (const identity of [null, { id: requestId }, { id: user, is_anonymous: true }]) {
      globalThis.fetch = async () => Response.json(identity);
      for (const handler of [GET, POST, session]) {
        const response = await handler(new NextRequest("http://localhost/api/admin", {
          headers: identity ? { authorization: "Bearer token" } : {},
        }));
        assert.equal(response.status, 403);
      }
    }
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of Object.keys(env)) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test("economy text calls have verified rates and fit the initial comparison budget", () => {
  const prices = modelPricing();
  let total = 0;
  for (const provider of ["GPT", "Gemini", "Claude"] as const) {
    const model = ECONOMY_MODELS[provider];
    const amount = quote(budgetedInput({ ...input, provider, model, prompt: "hello" }), prices[provider]?.[model]);
    total += Math.ceil(Number(amount.max) * 1.15);
  }
  assert.ok(total < 50000);
  const model = ECONOMY_MODELS.Claude;
  const batch = budgetedInput({ ...input, provider: "Claude", model, maxOutputTokens: 12000 });
  assert.equal(quote(batch, prices.Claude?.[model]).pricing.outputBound, 16000);
});

test("logo follow-up fits three reservations and GPT comparison under the five-cent limit", () => {
  const prices = modelPricing();
  const prompt = "generate a logo for an ai startup\none more try";
  for (const gemini of ["gemini-2.5-flash-lite", "gemini-3.5-flash-lite"]) {
    const answers = [
      quote({ ...input, prompt, model: "gpt-5-nano" }, prices.GPT?.["gpt-5-nano"]),
      quote({ ...input, prompt, provider: "Gemini", model: gemini }, prices.Gemini?.[gemini]),
      quote(budgetedInput({ ...input, prompt, provider: "Claude", model: "claude-haiku-5-5" }), prices.Claude?.["claude-haiku-5-5"]),
    ];
    const synthesis = quote({ ...input, model: "gpt-5-nano", prompt: prompt + "x".repeat(10000), maxOutputTokens: 4096 }, prices.GPT?.["gpt-5-nano"]);
    const reserved = [...answers, synthesis].reduce((sum, call) => sum + Math.ceil(Number(call.max) * 1.15), 0);
    assert.ok(reserved <= 50000);
    assert.equal(answers[1].pricing.outputBound, gemini === "gemini-2.5-flash-lite" ? 4608 : 4096);
  }
});

test("Haiku reserves at the appropriate tier and settles empty replies with reported cache tokens", async () => {
  const model = ECONOMY_MODELS.Claude;
  const price = modelPricing().Claude![model];
  const request = { ...input, provider: "Claude" as const, model };
  assert.equal(quote(request, price).pricing.inputMicrosPerMillion, 100000);
  assert.equal(quote({ ...request, prompt: "x".repeat(100000) }, price).pricing.inputMicrosPerMillion, 500000);
  const outcomes: Record<string, unknown>[] = [];
  const db = {
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (name === "founder_finish") outcomes.push(args);
      return { data: requestId };
    },
    from: () => ({ select: () => ({ single: async () => ({ data: { paused: false, disabled: [], rates: {} } }) }) }),
  } as unknown as SupabaseClient;
  const call = guardedProvider(db, user, requestId, new AbortController().signal, [], async () => {
    throw new ProviderResponseError("Claude returned no text", {
      provider: "Claude", model, text: "", latencyMs: 10, providerRequestId: null,
      usage: { inputTokens: 4000, outputTokens: 100, cachedInputTokens: 1000, cacheCreationInputTokens: 2000 },
    });
  });
  await assert.rejects(call(request, "answer"), /no text/);
  assert.equal(outcomes[0].p_status, "failed");
  assert.equal(outcomes[0].p_category, "empty_response");
  assert.equal(outcomes[0].p_cache_write, 2000);
  assert.equal(outcomes[0].p_cost, "410");
});

test("quote accounts for model-specific reasoning, image and cache bounds", () => {
  assert.throws(() => quote(input, undefined));
  assert.throws(() => quote({ ...input, provider: "Gemini" }, price));
  assert.throws(() => quote({ ...input, images: [{ dataUrl: "test", mimeType: "image/png" }] }, price));
  assert.equal(quote({ ...input, provider: "Claude", model: "claude-sonnet-5-5" }, price).pricing.outputBound, 16000);
  assert.equal(quote({ ...input, provider: "Gemini" }, { ...price, maxReasoningTokens: 8192 }).pricing.outputBound, 12288);
});

test("provider dispatch fails closed and timeouts stay reserved without recording content", async () => {
  const previous = process.env.MODEL_PRICING_JSON;
  process.env.MODEL_PRICING_JSON = JSON.stringify({ GPT: { fixture: price } });
  let blocked = true;
  let sent = 0;
  const events: unknown[] = [];
  const db = {
    rpc: async (name: string, payload: unknown) => {
      events.push(payload);
      if (name === "founder_reserve" && blocked) return { error: { message: "SPENDING_LIMIT" } };
      return { data: requestId };
    },
    from: () => ({ select: () => ({ single: async () => ({ data: { paused: false, disabled: [] } }) }) }),
  } as unknown as SupabaseClient;
  try {
    const call = guardedProvider(db, user, requestId, new AbortController().signal, ["consensus"], async () => {
      sent++;
      throw new Error("timeout");
    });
    for (const attempt of ["answer", "comparison", "fallback", "review"]) await assert.rejects(call(input, attempt));
    assert.equal(sent, 0);
    blocked = false;
    await assert.rejects(call(input, "answer"));
    assert.equal(sent, 1);
    assert.match(JSON.stringify(events), /"p_cost":null/);
    assert.doesNotMatch(JSON.stringify(events), /sensitive input|apiKey/);
  } finally {
    if (previous === undefined) delete process.env.MODEL_PRICING_JSON;
    else process.env.MODEL_PRICING_JSON = previous;
  }
});

test("atomic reservations, scoped budgets, duplicate prevention, recovery, resets and shutdown", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid, is_anonymous boolean);
      create table user_billing(user_id uuid, plan_id text);
      create table consensus_requests(id uuid, user_id uuid, status text);
      insert into auth.users values ('${user}',false);
      insert into user_billing values ('${user}','free');
      insert into consensus_requests values ('${requestId}','${user}','processing');`);
    const migration = readFileSync("supabase/founder_controls_migration.sql", "utf8");
    await db.exec(migration);
    await db.exec(migration);
    const reserve = (attempt: string) => db.query<{ id: string }>(
      "select founder_reserve($1,$2,'GPT','fixture',$3,array['consensus'],30000,'{}') id", [requestId,user,attempt]);
    const results = await Promise.allSettled([reserve("answer"), reserve("fallback")]);
    assert.equal(results.filter(item => item.status === "fulfilled").length, 1);
    const call = (await db.query<{ id: string; attempt: string }>("select id,attempt from founder_calls")).rows[0];
    await db.query("select founder_finish($1,'failed',null,null,null,null,null,100,'timeout')", [call.id]);
    await assert.rejects(reserve("review"), /SPENDING_LIMIT/);
    await db.query("select founder_reconcile($1,$2,1000,'provider statement')", [user,call.id]);
    await assert.rejects(reserve(call.attempt), /duplicate/);
    await db.query("select founder_change($1,0,'{\"paused\":true}','emergency')", [user]);
    await assert.rejects(reserve("review"), /SERVICE_DISABLED/);
    await assert.rejects(db.query("select founder_change($1,0,'{}','stale')", [user]), /STALE_SETTINGS/);
    await db.query("select founder_change($1,1,'{\"paused\":false,\"budgets\":{\"free\":[10000,50000,100000,50000]}}','resume')", [user]);
    await assert.rejects(reserve("review"), /SPENDING_LIMIT/);
    await db.exec("update founder_calls set created_at=now()-interval '1 month'");
    const totals = await db.query<{ total: number }>("select (founder_totals(date_trunc('month',now()),now())->>'exposure')::int total");
    assert.equal(totals.rows[0].total, 0);
    const metricsMigration = readFileSync("supabase/founder_usage_metrics_migration.sql", "utf8");
    await db.exec(metricsMigration);
    await db.exec(metricsMigration);
    await db.exec("update consensus_requests set status='succeeded'; update founder_calls set provider='Claude', created_at=now()-interval '1 hour'");
    await db.query("select founder_finish($1,'failed',100,500,0,100,null,50,'empty_response',400)", [call.id]);
    const report = await db.query<{ metrics: Record<string, number | null> }>(
      "select founder_usage_metrics(now()-interval '1 day',now()) metrics");
    assert.equal(report.rows[0].metrics["Completed questions"], 1);
    assert.equal(report.rows[0].metrics["Claude calls with unknown writes"], 1);
    assert.equal(report.rows[0].metrics["Claude cache writes (tokens)"], null);
    await db.exec(`insert into consensus_requests values ('00000000-0000-4000-8000-000000000003','${user}','processing')`);
    const next = await db.query<{ id: string }>(
      "select founder_reserve($1,$2,'Claude','fixture','answer',array['response'],1000,'{}') id",
      ["00000000-0000-4000-8000-000000000003",user]);
    await db.query("select founder_finish($1,'failed',100,500,0,100,null,50,'empty_response',400)", [next.rows[0].id]);
    await db.exec("update consensus_requests set status='succeeded'");
    const updated = await db.query<{ metrics: Record<string, number> }>(
      "select founder_usage_metrics(now()-interval '1 day',now()) metrics");
    assert.equal(updated.rows[0].metrics["Claude cache writes (tokens)"], 400);
    assert.equal(updated.rows[0].metrics["Claude cache reads (tokens)"], 100);
    assert.equal(updated.rows[0].metrics["Exposure per completed question"], 550);
    assert.equal(updated.rows[0].metrics["Empty responses"], 1);
    await db.exec("set role authenticated");
    await assert.rejects(db.exec("select founder_usage_metrics(now(),now())"));
    await assert.rejects(db.exec("select * from founder_calls"));
    await assert.rejects(reserve("review"));
  } finally { await db.close(); }
});
