import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { premiumPriceId, validPremiumPrice } from "@/lib/billing-plans";
import { TOPUP_AMOUNT, TOPUP_CURRENCY, TOPUP_CREDITS } from "@/lib/billing-topup";
import { authenticateRequest } from "@/lib/server/auth";
import { hasCurrentLegalAcceptance } from "@/lib/server/legal-acceptance";
import { acceptedPurchase } from "@/lib/purchase";
import { purchaseAgreement } from "@/lib/server/purchase-agreement";

function appUrl(): string | null {
  const value = process.env.APP_URL;
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.origin;
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context || context.user.is_anonymous) return NextResponse.json({ error: "Sign in before choosing a plan." }, { status: 401 });
  if (!context.adminClient) return NextResponse.json({ error: "Billing storage is not configured on the server." }, { status: 503 });
  const body = await request.json().catch(() => ({}));
  const purchase = acceptedPurchase(body);
  if (!purchase) return NextResponse.json({ error: "Review and accept the current purchase terms." }, { status: 400 });
  try {
    if (!await hasCurrentLegalAcceptance(context.adminClient, context.user.id)) {
      return NextResponse.json({ error: "Accept the current Terms of Service before checkout." }, { status: 403 });
    }
  } catch (error) {
    console.error("legal_acceptance_lookup_failed", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Terms acceptance is temporarily unavailable. Please try again shortly." }, { status: 503 });
  }
  const isTopup = purchase.kind === "topup";
  const credits = TOPUP_CREDITS;
  const planId = "premium";
  const interval = purchase.kind === "year" ? "year" : "month";
  const priceId = premiumPriceId(interval);
  const baseUrl = appUrl();
  const secretKey = process.env.BILLING_SECRET_KEY;
  if ((!isTopup && !priceId) || !baseUrl || !secretKey) {
    return NextResponse.json({ error: "Premium upgrades are not available yet. You can continue using Free." }, { status: 503 });
  }

  try {
    const stripe = new Stripe(secretKey);
    if (!isTopup && !validPremiumPrice(await stripe.prices.retrieve(priceId!), interval)) {
      return NextResponse.json({ error: "This plan's billing price is not configured correctly." }, { status: 503 });
    }
    const { error: refreshError } = await context.adminClient.rpc("refresh_billing_allowance", { p_user_id: context.user.id });
    if (refreshError) return NextResponse.json({ error: "Billing storage needs the annual billing migration." }, { status: 503 });
    const { data: billing, error: lookupError } = await context.adminClient.from("user_billing")
      .select("stripe_customer_id, stripe_subscription_id, included_credits, credits_used, current_period_end, plan_id, subscription_status").eq("user_id", context.user.id).maybeSingle();
    if (lookupError || !billing) return NextResponse.json({ error: "Billing profile not found." }, { status: 503 });

    if (isTopup) {
      const { data: extras, error: extraError } = await context.adminClient.from("billing_topups").select("credits").eq("user_id", context.user.id).gt("expires_at", new Date().toISOString());
      if (extraError) return NextResponse.json({ error: "Top-up storage is not ready." }, { status: 503 });
      const available = billing.included_credits + (extras ?? []).reduce((sum, row) => sum + row.credits, 0) - billing.credits_used;
      if (available > 0) return NextResponse.json({ error: "You can still chat with your current allowance." }, { status: 409 });
      if (new Date(billing.current_period_end).getTime() <= Date.now() || (billing.plan_id !== "free" && !["active", "trialing"].includes(billing.subscription_status))) {
        return NextResponse.json({ error: "Your allowance is renewing or your subscription needs attention. Please refresh or manage your subscription." }, { status: 409 });
      }
    }
    if (!isTopup && billing.stripe_subscription_id) return NextResponse.json({ error: "You already have a subscription. Use Manage subscription to change it." }, { status: 409 });

    let customerId = billing.stripe_customer_id;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: context.user.email,
        metadata: { userId: context.user.id },
      });
      customerId = customer.id;
      const { error: saveError } = await context.adminClient.from("user_billing")
        .update({ stripe_customer_id: customerId, updated_at: new Date().toISOString() })
        .eq("user_id", context.user.id);
      if (saveError) return NextResponse.json({ error: "Could not initialize billing profile." }, { status: 500 });
    }

    const acceptedAt = new Date().toISOString();
    const session = await stripe.checkout.sessions.create({
      mode: isTopup ? "payment" : "subscription",
      customer: customerId,
      ...(isTopup ? { payment_method_types: ["card" as const] } : {}),
      line_items: isTopup ? [{ price_data: { currency: TOPUP_CURRENCY, unit_amount: TOPUP_AMOUNT,
        product_data: { name: purchase.name, description: purchase.conditions } }, quantity: 1 }] : [{ price: priceId!, quantity: 1 }],
      client_reference_id: context.user.id,
      metadata: { userId: context.user.id, agreement: purchase.termsVersion,
        ...(isTopup ? { purchase: "topup", credits: String(credits) } : { planId, interval }) },
      custom_text: { submit: { message: `${purchase.conditions} All sales are final except where required by law. [Refund policy](${baseUrl}/refunds)` } },
      ...(!isTopup ? { subscription_data: { metadata: { userId: context.user.id, planId, interval } } } : {}),
      success_url: `${baseUrl}/?billing=return&settings=account`,
      cancel_url: `${baseUrl}/?billing=cancelled&settings=account`,
    }, { idempotencyKey: `checkout-${context.user.id}-${isTopup ? "topup" : `${planId}-${interval}`}-${Date.now()}` });
    const { error } = await context.adminClient.from("purchase_acceptances").insert({
      session_id: session.id, user_id: context.user.id, customer_id: customerId,
      price_id: isTopup ? null : priceId, purchase_type: purchase.kind,
      amount: purchase.amount, currency: "cad", terms_version: purchase.termsVersion,
      refund_version: purchase.refundVersion, wording: purchase.wording,
      agreement: purchaseAgreement(purchase.kind), accepted_at: acceptedAt,
    });
    if (error || !session.url) {
      await stripe.checkout.sessions.expire(session.id);
      return NextResponse.json({ error: "Could not save your agreement. Please try again." }, { status: 503 });
    }
    return NextResponse.json({ url: session.url });
  } catch {
    return NextResponse.json({ error: "Could not start secure checkout. Try again later." }, { status: 502 });
  }
}
