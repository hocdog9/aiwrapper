import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { acceptedPurchase, purchaseDetails } from "../purchase";
import { purchaseAgreement } from "./purchase-agreement";
import { confirmationText } from "./purchase-confirmation";
import { NextRequest } from "next/server";
import Stripe from "stripe";
import { POST as checkout } from "../../app/api/billing/checkout/route";
import { POST as webhook } from "../../app/api/billing/webhook/route";

test("authenticated API rejects direct checkout bypass and signed webhook ignores unpaid and repeated events", async () => {
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: "https://test.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-public",
    SUPABASE_SERVICE_ROLE_KEY: "test-service",
    BILLING_SECRET_KEY: "sk_test_local",
    BILLING_WEBHOOK_SECRET: "whsec_local",
  };
  const previous = { ...process.env };
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];
  const user = "00000000-0000-4000-8000-000000000001";
  try {
    Object.assign(process.env, env);
    globalThis.fetch = async input => {
      const path = new URL(String(input)).pathname;
      calls.push(path);
      if (path.endsWith("/user")) return Response.json({ id: user });
      if (path.endsWith("/claim_billing_webhook")) return Response.json(calls.filter(p => p === path).length > 2 ? "processed" : "claimed");
      return Response.json(null);
    };
    const denied = await checkout(new NextRequest("http://localhost/api/billing/checkout", {
      method: "POST", headers: { authorization: "Bearer test-token" }, body: JSON.stringify({ purchase: "topup" }),
    }));
    assert.equal(denied.status, 400);
    assert.deepEqual(calls, ["/auth/v1/user"]);
    const stripe = new Stripe(env.BILLING_SECRET_KEY);
    const deliver = async (payment_status: string) => {
      const body = JSON.stringify({ id: "evt_" + payment_status, type: "checkout.session.completed",
        created: 123, data: { object: { id: "cs_test", mode: "payment", payment_status, currency: "cad",
          amount_total: 420, metadata: { userId: user, purchase: "topup", credits: "100" } } } });
      const signature = stripe.webhooks.generateTestHeaderString({ payload: body, secret: env.BILLING_WEBHOOK_SECRET });
      return webhook(new NextRequest("http://localhost/api/billing/webhook", {
        method: "POST", headers: { "stripe-signature": signature }, body,
      }));
    };
    assert.equal((await deliver("unpaid")).status, 200);
    assert.equal(calls.filter(path => path.endsWith("/apply_billing_topup")).length, 0);
    assert.equal((await deliver("paid")).status, 200);
    assert.equal((await deliver("paid")).status, 200);
    assert.equal(calls.filter(path => path.endsWith("/apply_billing_topup")).length, 1);
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of Object.keys(env)) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test("checkout rejects missing, stale, unchecked or mismatched purchase consent", () => {
  const consent = { ...purchaseDetails("month"), accepted: true };
  assert.equal(acceptedPurchase({ planId: "premium" }), null);
  for (const changes of [{ accepted: false }, { accepted: "true" }, { kind: "topup" }, { kind: "year" },
    { termsVersion: "old" }, { refundVersion: "old" }, { amount: 1 }, { wording: "" }]) {
    assert.equal(acceptedPurchase({ consent: { ...consent, ...changes } }), null);
  }
  for (const kind of ["month", "budget_topup"] as const) {
    const details = purchaseDetails(kind);
    assert.deepEqual(acceptedPurchase({ consent: { ...details, accepted: true } }), details);
  }
  assert.match(consent.wording, /automatically renews/);
  assert.doesNotMatch(purchaseDetails("budget_topup").wording, /renew/);
});

test("purchase confirmations include the seller, both policies and the original transaction", () => {
  const text = confirmationText({ session_id: "cs_test", paid_at: "2026-12-26", paid_total: 300,
    tax: 0, accepted_at: "2026-12-26", agreement: purchaseAgreement("budget_topup") });
  assert.match(text, /C\$3.00 CAD/);
  assert.match(text, /Terms of Service · 2026-12-31/);
  assert.match(text, /Refund and Cancellation Policy · 2026-12-31/);
  assert.match(text, /Seller and contracting party: Carter Wong · Ontario, Canada · support@askmerune.com/);
  assert.match(text, /Merune — created and operated by Carter Wong · support@askmerune.com$/);
  assert.match(text, /These Terms are an agreement between you and Carter Wong, who operates Merune\./);
  assert.match(text, /legal requests, contact us in Ontario, Canada at contact@askmerune.com/);
  assert.doesNotMatch(text, /\[OWNER|Mailing address|Telephone:/);
  assert.match(text, /US\$1\.00 of model usage/);
  assert.match(text, /Statutory Consumer Rights/);
});

test("confirmations preserve the policy text saved at purchase", () => {
  const agreement = "Previous agreement · 2026-12-25";
  const text = confirmationText({ session_id: "cs_test", paid_at: "2026-12-25", paid_total: 690,
    tax: 0, accepted_at: "2026-12-25", agreement });
  assert.ok(text.includes(agreement));
  assert.doesNotMatch(text, /Terms of Service · 2026-12-31/);
});

test("purchase records are private, immutable and unique per Checkout Session", async () => {
  const db = new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls");
    const migration = readFileSync("supabase/purchase_acceptance_migration.sql", "utf8");
    await db.exec(migration);
    await db.exec(migration);
    await db.exec("set role service_role");
    const insert = `insert into purchase_acceptances(session_id,user_id,customer_id,purchase_type,amount,currency,terms_version,refund_version,wording,agreement)
      values ('cs_test',gen_random_uuid(),'cus_test','month',690,'cad','v1','v1','accepted','copy')`;
    await db.exec(insert);
    await assert.rejects(db.exec(insert));
    await assert.rejects(db.exec("update purchase_acceptances set wording = 'changed'"));
    await db.exec("update purchase_acceptances set payment_status = 'paid'");
    await db.exec("set role authenticated");
    await assert.rejects(db.exec("select * from purchase_acceptances"));
    await assert.rejects(db.exec("update purchase_acceptances set payment_status = 'paid'"));
  } finally { await db.close(); }
});
