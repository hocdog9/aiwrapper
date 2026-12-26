import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { premiumPriceId, validPremiumPrice } from "@/lib/billing-plans";
import { TOPUP_AMOUNT, TOPUP_CURRENCY, TOPUP_CREDITS } from "@/lib/billing-topup";
import { authenticateRequest } from "@/lib/server/auth";
import { hasCurrentLegalAcceptance } from "@/lib/server/legal-acceptance";
import { acceptedPurchase } from "@/lib/purchase";
import { BUSINESS_DETAILS } from "@/lib/legal";
import { purchaseAgreement } from "@/lib/server/purchase-agreement";
import { billingConfig } from "@/lib/server/billing-config";

export async function POST(request: NextRequest) {
  const requestId = crypto.randomUUID();
  const { secretKey, mode, baseUrl, valid } = billingConfig();
  const diagnostic = { requestId, mode, userId: "", plan: "" };
  let stage = "authentication";
  function fail(status: number, code: string, error: string, restart = false) {
    console.error("checkout_failed", { ...diagnostic, stage, code, status, message: error });
    return NextResponse.json({ error, restart }, { status });
  }
  console.info("checkout_received", { requestId, mode });
  const context = await authenticateRequest(request);
  if (!context || context.user.is_anonymous) return fail(401, "SIGN_IN", "Sign in before choosing a plan.");
  diagnostic.userId = context.user.id;
  const body = await request.json().catch(() => ({}));
  if (body?.consent?.kind === "year") {
    diagnostic.plan = "year";
    return fail(400, "PLAN_UNAVAILABLE", "Choose monthly Premium to start a new subscription.");
  }
  const purchase = acceptedPurchase(body);
  if (!purchase) return fail(400, "CONSENT", "Reopen Account and accept the current purchase terms.");
  diagnostic.plan = purchase.kind;
  const attemptId = body.attemptId ?? crypto.randomUUID();
  if (typeof attemptId !== "string" || !/^[0-9a-f-]{36}$/i.test(attemptId)) {
    return fail(400, "ATTEMPT", "Choose your plan again to restart checkout.");
  }
  if (!context.adminClient) return fail(503, "BILLING_STORAGE", "Billing is temporarily unavailable. Contact support if this continues.");
  stage = "terms";
  try {
    if (!await hasCurrentLegalAcceptance(context.adminClient, context.user.id)) {
      return fail(403, "TERMS", "Close Settings and accept the current Terms of Service above the message box before checkout.");
    }
  } catch {
    return fail(503, "TERMS_STORAGE", "Terms acceptance is temporarily unavailable. Please try again shortly.");
  }
  const isTopup = purchase.kind === "topup";
  const credits = TOPUP_CREDITS;
  const planId = "premium";
  const interval = "month";
  const priceId = premiumPriceId();
  stage = "configuration";
  if (!valid || !baseUrl || !secretKey) {
    return fail(503, "BILLING_CONFIG", "Checkout is unavailable on this site. Please contact support.");
  }
  const priceError = "This plan’s price is unavailable. Please contact support or choose another plan.";
  if (!isTopup && !/^price_[a-zA-Z0-9_]+$/.test(priceId ?? "")) {
    return fail(503, "PRICE_ID", priceError);
  }

  try {
    const stripe = new Stripe(secretKey);
    if (!isTopup) {
      stage = "price";
      const price = await stripe.prices.retrieve(priceId!);
      if (price.livemode !== (mode === "live") || !validPremiumPrice(price)) {
        return fail(503, "PRICE_MISMATCH", priceError);
      }
      console.info("checkout_price_validated", diagnostic);
    }
    stage = "billing";
    const { error: refreshError } = await context.adminClient.rpc("refresh_billing_allowance", { p_user_id: context.user.id });
    if (refreshError) return fail(503, "ALLOWANCE", "Could not verify your billing allowance. Please try again or contact support.");
    const { data: billing, error: lookupError } = await context.adminClient.from("user_billing")
      .select("stripe_customer_id, stripe_subscription_id, included_credits, credits_used, current_period_end, plan_id, subscription_status").eq("user_id", context.user.id).maybeSingle();
    if (lookupError || !billing) return fail(503, "PROFILE", "Could not load your billing profile. Please contact support.");

    if (isTopup) {
      const { data: extras, error: extraError } = await context.adminClient.from("billing_topups").select("credits").eq("user_id", context.user.id).gt("expires_at", new Date().toISOString());
      if (extraError) return fail(503, "TOPUP_STORAGE", "Additional usage is temporarily unavailable.");
      const available = billing.included_credits + (extras ?? []).reduce((sum, row) => sum + row.credits, 0) - billing.credits_used;
      if (available > 0) return fail(409, "ALLOWANCE_REMAINING", "You can still chat with your current allowance.");
      if (new Date(billing.current_period_end).getTime() <= Date.now() || (billing.plan_id !== "free" && !["active", "trialing"].includes(billing.subscription_status))) {
        return fail(409, "RENEWAL", "Your allowance is renewing or your subscription needs attention. Please refresh or manage your subscription.");
      }
    }
    if (!isTopup && (billing.stripe_subscription_id || billing.plan_id === "premium")) {
      return fail(409, "SUBSCRIBED", "You already have a subscription. Use Manage subscription to change it.");
    }

    stage = "agreement_storage";
    const { error: storageError } = await context.adminClient.from("purchase_acceptances").select("session_id").limit(0);
    if (storageError) return fail(503, "AGREEMENT_STORAGE", "Could not access purchase records. Please try again or contact support.");
    stage = "customer";
    const savedCustomerId = billing.stripe_customer_id;
    let customerId = savedCustomerId;
    if (savedCustomerId) {
      try {
        const customer = await stripe.customers.retrieve(savedCustomerId);
        if (customer.deleted) customerId = null;
        else if (customer.metadata.userId && customer.metadata.userId !== context.user.id) {
          return fail(409, "CUSTOMER_MISMATCH", "Please contact support to verify your billing account.");
        }
      } catch (error) {
        if (!(error instanceof Stripe.errors.StripeInvalidRequestError) || error.code !== "resource_missing") throw error;
        customerId = null;
      }
    }
    if (!customerId) {
      if (billing.stripe_subscription_id || billing.plan_id !== "free") {
        return fail(409, "CUSTOMER_LINK", "Please contact support to restore your subscription’s billing account.");
      }
      if (savedCustomerId) console.info("checkout_customer_missing", diagnostic);
      const customer = await stripe.customers.create({
        email: context.user.email,
        metadata: { userId: context.user.id },
      }, { idempotencyKey: `customer-${context.user.id}-${savedCustomerId ?? "new"}` });
      customerId = customer.id;
      // A subscription webhook or another checkout may have changed the row since the lookup.
      const update = context.adminClient.from("user_billing")
        .update({ stripe_customer_id: customerId, updated_at: new Date().toISOString() })
        .eq("user_id", context.user.id).eq("plan_id", "free").is("stripe_subscription_id", null);
      const { data: saved, error: saveError } = await (savedCustomerId
        ? update.eq("stripe_customer_id", savedCustomerId)
        : update.is("stripe_customer_id", null)).select("stripe_customer_id").maybeSingle();
      if (saveError) return fail(500, "CUSTOMER_SAVE", "Could not save your billing profile. Please try again.");
      if (!saved) return fail(409, "BILLING_CHANGED", "Your billing account changed. Please try again.");
    }

    const acceptedAt = new Date().toISOString();
    stage = "session";
    const session = await stripe.checkout.sessions.create({
      mode: isTopup ? "payment" : "subscription",
      customer: customerId,
      ...(isTopup ? { payment_method_types: ["card" as const] } : {}),
      line_items: isTopup ? [{ price_data: { currency: TOPUP_CURRENCY, unit_amount: TOPUP_AMOUNT,
        product_data: { name: purchase.name, description: purchase.conditions } }, quantity: 1 }] : [{ price: priceId!, quantity: 1 }],
      client_reference_id: context.user.id,
      metadata: { userId: context.user.id, agreement: purchase.termsVersion,
        ...(isTopup ? { purchase: "topup", credits: String(credits) } : { planId, interval }) },
      custom_text: { submit: { message: `Seller: ${BUSINESS_DETAILS.legalOperator}. ${purchase.conditions} All sales are final except where required by law. [Refund policy](${baseUrl}/refunds)` } },
      ...(!isTopup ? { subscription_data: { metadata: { userId: context.user.id, planId, interval } } } : {}),
      success_url: `${baseUrl}/?billing=return&settings=account`,
      cancel_url: `${baseUrl}/?billing=cancelled&settings=account`,
    }, { idempotencyKey: `checkout-${context.user.id}-${purchase.kind}-${attemptId}-${customerId}` });
    stage = "agreement_save";
    const { error } = await context.adminClient.from("purchase_acceptances").upsert({
      session_id: session.id, user_id: context.user.id, customer_id: customerId,
      price_id: isTopup ? null : priceId, purchase_type: purchase.kind,
      amount: purchase.amount, currency: "cad", terms_version: purchase.termsVersion,
      refund_version: purchase.refundVersion, wording: purchase.wording,
      agreement: purchaseAgreement(purchase.kind), accepted_at: acceptedAt,
    }, { onConflict: "session_id", ignoreDuplicates: true });
    if (error || !session.url) {
      await stripe.checkout.sessions.expire(session.id);
      return fail(503, "AGREEMENT_SAVE", "Could not prepare checkout. Please try again.", true);
    }
    console.info("checkout_session_created", diagnostic);
    return NextResponse.json({ url: session.url });
  } catch (error) {
    if (error instanceof Stripe.errors.StripeError) {
      const code = error.code ?? error.type;
      if (stage === "price" && error.type === "StripeInvalidRequestError") return fail(503, code, priceError);
      if (code === "resource_missing") return fail(503, code, "Could not find your Stripe billing account. Please contact support.");
      return fail(502, code, "Stripe could not start checkout. Please try again or contact support.");
    }
    return fail(502, "CHECKOUT_ERROR", "Could not start checkout. Please try again.");
  }
}
