import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import Stripe from "stripe";
import { POST as checkout } from "../../app/api/billing/checkout/route";
import { POST as portal } from "../../app/api/billing/portal/route";
import { POST as webhook } from "../../app/api/billing/webhook/route";
import { purchaseDetails, type Purchase } from "../purchase";
import { billingConfig } from "./billing-config";

test("billing routes validate checkout, reuse attempts and activate Premium only on a signed payment", async t => {
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: "https://test.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-public",
    SUPABASE_SERVICE_ROLE_KEY: "test-service",
    BILLING_SECRET_KEY: "sk_test_local",
    BILLING_WEBHOOK_SECRET: "whsec_local",
    BILLING_PREMIUM_MONTHLY_PRICE_ID: "price_month",
    APP_URL: "http://localhost:3000",
    VERCEL_ENV: "preview",
    RESEND_API_KEY: "",
  };
  const previous = { ...process.env };
  Object.assign(process.env, env);
  t.after(() => {
    for (const key of Object.keys(env)) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });
  const user = "00000000-0000-4000-8000-000000000001";
  const customer = "cus_test";
  const sessions = new Map<string, URLSearchParams>();
  const grants: unknown[] = [];
  const receipts = new Map<string, Record<string, unknown>>();
  let subscribed = false;
  let unlimited = true;
  const topups: unknown[] = [];
  let outage = false;
  let missingStorage = false;
  let savedCustomer = "cus_missing";
  let customerCreations = 0;
  let lookupUnavailable = false;
  let wrongPrice = false;
  let portalReturn = "";
  const logs: unknown[] = [];
  t.mock.method(console, "info", (...args: unknown[]) => logs.push(args));
  t.mock.method(console, "error", (...args: unknown[]) => logs.push(args));
  t.mock.method(globalThis, "fetch", async (input: string, init: RequestInit) => {
    const path = new URL(input).pathname;
    const body = init.body ? JSON.parse(String(init.body)) : null;
    if (path.endsWith("/user")) return Response.json({ id: user, email: "customer@example.org" });
    if (path.endsWith("/legal_acceptances")) return Response.json({ id: "accepted" });
    if (path.endsWith("/user_billing")) {
      if (init.method === "PATCH") {
        const query = new URL(input).searchParams;
        assert.equal(query.get("stripe_customer_id"), "eq.cus_missing");
        assert.equal(query.get("stripe_subscription_id"), "is.null");
        savedCustomer = body.stripe_customer_id;
      }
      return Response.json({ plan_id: subscribed ? "premium" : "free", stripe_customer_id: savedCustomer,
        subscription_status: "active", current_period_end: "2099-01-01",
        stripe_subscription_id: subscribed ? "sub_test" : null });
    }
    if (path.endsWith("/account_usage_status")) return Response.json({ unlimited, legacyRemaining: 0 });
    if (path.endsWith("/apply_budget_topup")) topups.push(body);
    if (path.endsWith("/purchase_acceptances")) {
      if (missingStorage) return Response.json({ code: "PGRST205" }, { status: 404 });
      if (init.method === "POST") receipts.set(body.session_id, body);
      const sessionId = new URL(input).searchParams.get("session_id");
      if (init.method === "GET" && sessionId) return Response.json(receipts.get(sessionId.slice(3)));
      return Response.json([]);
    }
    if (path.endsWith("/claim_billing_webhook")) return Response.json("claimed");
    if (path.endsWith("/sync_billing_subscription")) grants.push(body);
    return Response.json(null);
  });
  const stripe = new Stripe(env.BILLING_SECRET_KEY);
  t.mock.method(stripe._platformFunctions, "createDefaultHttpClient", () => Stripe.createFetchHttpClient(async (input, init) => {
    const path = new URL(String(input)).pathname;
    const form = new URLSearchParams(String(init?.body));
    if (path.includes("/prices/")) {
      if (path.endsWith("price_year")) return Response.json({
        active: true, livemode: false, currency: "cad", unit_amount: 6900,
        recurring: { interval: "year", interval_count: 1 },
      });
      assert.ok(path.endsWith("price_month"));
      return Response.json({ active: true, livemode: false, currency: "cad",
        unit_amount: wrongPrice ? 999 : 690,
        recurring: { interval: "month", interval_count: 1 } });
    }
    if (path.endsWith("/customers/cus_missing")) {
      return Response.json({ error: { type: "invalid_request_error", code: lookupUnavailable ? "api_key_expired" : "resource_missing" } }, { status: 400 });
    }
    if (path.endsWith("/customers/" + customer)) return Response.json({ id: customer, metadata: { userId: user } });
    if (path.endsWith("/customers")) {
      customerCreations++;
      assert.equal(form.get("email"), "customer@example.org");
      return Response.json({ id: customer });
    }
    if (path.endsWith("/billing_portal/sessions")) {
      portalReturn = form.get("return_url")!;
      return Response.json({ url: "https://billing.stripe.com/test" });
    }
    if (path.endsWith("/checkout/sessions")) {
      if (outage) return Response.json({ error: { type: "api_error", message: "private Stripe error" } }, { status: 503, headers: { "stripe-should-retry": "false" } });
      const key = new Headers(init?.headers).get("idempotency-key")!;
      assert.ok(key);
      if (!sessions.has(key)) sessions.set(key, form);
      const id = "cs_test_" + [...sessions.keys()].indexOf(key);
      return Response.json({ id, url: "https://checkout.stripe.com/" + id });
    }
    if (path.endsWith("/subscriptions/sub_test")) return Response.json({
      id: "sub_test", status: "active", customer, metadata: { userId: user, planId: "premium" },
      items: { data: [{ price: { recurring: { interval: "month", interval_count: 1 } },
        current_period_start: 1700000000, current_period_end: 1731536000 }] },
    });
    throw new Error("Unexpected Stripe call");
  }));
  const request = (kind: Purchase | "year", authenticated = true) => new NextRequest("http://localhost:3000/api/billing/checkout", {
    method: "POST", headers: authenticated ? { authorization: "Bearer test-token" } : {},
    body: JSON.stringify({ consent: { ...purchaseDetails(kind === "year" ? "month" : kind), kind, accepted: true }, attemptId: user }),
  });
  assert.equal((await checkout(request("month", false))).status, 401);
  process.env.VERCEL_ENV = "production";
  assert.equal((await checkout(request("month"))).status, 503);
  process.env.APP_URL = "https://www.askmerune.com";
  assert.equal(billingConfig().valid, false);
  process.env.BILLING_SECRET_KEY = "sk_live_placeholder";
  assert.equal(billingConfig().valid, true);
  process.env.VERCEL_ENV = "preview";
  assert.equal(billingConfig().valid, false);
  process.env.BILLING_SECRET_KEY = env.BILLING_SECRET_KEY;
  process.env.APP_URL = env.APP_URL;
  process.env.BILLING_PREMIUM_MONTHLY_PRICE_ID = "invalid";
  assert.match((await (await checkout(request("month"))).json()).error, /price/);
  process.env.BILLING_PREMIUM_MONTHLY_PRICE_ID = "price_year";
  assert.equal((await checkout(request("month"))).status, 503);
  assert.equal(sessions.size, 0);
  process.env.BILLING_PREMIUM_MONTHLY_PRICE_ID = env.BILLING_PREMIUM_MONTHLY_PRICE_ID;
  wrongPrice = true;
  assert.match((await (await checkout(request("month"))).json()).error, /price/);
  wrongPrice = false;
  missingStorage = true;
  assert.equal((await checkout(request("month"))).status, 503);
  missingStorage = false;
  assert.equal(sessions.size, 0);
  lookupUnavailable = true;
  assert.equal((await checkout(request("month"))).status, 502);
  assert.equal(customerCreations, 0);
  lookupUnavailable = false;
  outage = true;
  assert.match((await (await checkout(request("month"))).json()).error, /try again/i);
  outage = false;
  assert.equal(customerCreations, 1);
  assert.equal(savedCustomer, customer);
  const results = await Promise.all([checkout(request("month")), checkout(request("month"))]);
  for (const result of results) assert.equal((await result.json()).url, "https://checkout.stripe.com/cs_test_0");
  assert.equal(sessions.size, 1);
  assert.equal((await checkout(request("year"))).status, 400);
  assert.equal(sessions.size, 1);
  assert.equal(customerCreations, 1);
  for (const form of sessions.values()) {
    assert.equal(form.get("line_items[0][price]"), "price_month");
    assert.equal(form.get("customer"), customer);
    assert.match(form.get("custom_text[submit][message]")!, /Sold by Carter Wong/);
    assert.match(form.get("custom_text[submit][message]")!, /Daily and monthly limits apply/);
    assert.doesNotMatch(form.get("custom_text[submit][message]")!, /\d+ requests/);
    assert.equal(form.get("client_reference_id"), user);
    assert.equal(form.get("success_url"), env.APP_URL + "/?billing=return&settings=account");
    assert.equal(form.get("cancel_url"), env.APP_URL + "/?billing=cancelled&settings=account");
  }
  assert.equal(grants.length, 0);
  const body = JSON.stringify({ id: "evt_test", type: "checkout.session.completed", created: 1700000000,
    data: { object: { id: "cs_test_0", mode: "subscription", payment_status: "paid", customer,
      subscription: "sub_test", client_reference_id: user, currency: "cad", amount_subtotal: 690, amount_total: 690,
      metadata: { userId: user, planId: "premium", agreement: purchaseDetails("month").termsVersion } } } });
  const signature = stripe.webhooks.generateTestHeaderString({ payload: body, secret: env.BILLING_WEBHOOK_SECRET });
  assert.equal((await webhook(new NextRequest("http://localhost/api/billing/webhook", {
    method: "POST", headers: { "stripe-signature": signature }, body,
  }))).status, 200);
  assert.equal(grants.length, 1);
  assert.match(JSON.stringify(grants), /"p_plan_id":"premium"/);
  subscribed = true;
  assert.equal((await checkout(request("month"))).status, 409);
  assert.equal((await (await portal(request("month"))).json()).url, "https://billing.stripe.com/test");
  assert.equal(portalReturn, env.APP_URL + "/?settings=account");
  assert.equal((await checkout(request("budget_topup"))).status, 409);
  unlimited = false;
  assert.equal((await checkout(request("budget_topup"))).status, 200);
  const pack = [...sessions.values()][1];
  assert.equal(pack.get("mode"), "payment");
  assert.equal(pack.get("line_items[0][price_data][unit_amount]"), "300");
  assert.equal(pack.get("metadata[micros]"), "1000000");
  assert.equal(pack.get("metadata[pack]"), "budget");
  assert.equal(pack.get("success_url"), env.APP_URL + "/?billing=topup&settings=account");
  assert.equal(receipts.get("cs_test_1")?.purchase_type, "budget_topup");
  assert.equal(topups.length, 0);
  const payment = JSON.stringify({ id: "evt_daily", type: "checkout.session.completed", created: 1700000000,
    data: { object: { id: "cs_test_1", mode: "payment", payment_status: "paid", customer,
      payment_intent: "pi_test", client_reference_id: user, currency: "cad", amount_subtotal: 300, amount_total: 300,
      metadata: { userId: user, purchase: "topup", pack: "budget", micros: "1000000", agreement: purchaseDetails("budget_topup").termsVersion } } } });
  const signed = stripe.webhooks.generateTestHeaderString({ payload: payment, secret: env.BILLING_WEBHOOK_SECRET });
  assert.equal((await webhook(new NextRequest("http://localhost/api/billing/webhook", {
    method: "POST", headers: { "stripe-signature": signed }, body: payment,
  }))).status, 200);
  assert.deepEqual(topups, [{ p_user_id: user, p_session_id: "cs_test_1" }]);
  assert.doesNotMatch(JSON.stringify(logs), /customer@example|sk_test|private Stripe error|test-token/);
});
