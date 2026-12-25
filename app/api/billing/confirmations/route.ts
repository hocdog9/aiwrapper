import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/server/auth";
import { confirmationText } from "@/lib/server/purchase-confirmation";
import Stripe from "stripe";

export async function GET(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context?.adminClient || context.user.is_anonymous) return new Response(null, { status: 401 });
  const { data, error } = await context.adminClient.from("purchase_acceptances")
    .select("session_id, paid_at, paid_total, tax, accepted_at, agreement, purchase_type")
    .eq("user_id", context.user.id).eq("payment_status", "paid").order("paid_at", { ascending: false });
  if (error) return new Response(null, { status: 503 });
  const { data: billing } = await context.adminClient.from("user_billing")
    .select("stripe_subscription_id, stripe_customer_id").eq("user_id", context.user.id).maybeSingle();
  let subscription = null;
  if (billing?.stripe_subscription_id && process.env.BILLING_SECRET_KEY) {
    try {
      const stripe = new Stripe(process.env.BILLING_SECRET_KEY);
      const current = await stripe.subscriptions.retrieve(billing.stripe_subscription_id);
      const item = current.items.data[0];
      if (current.customer === billing.stripe_customer_id && item && ["active", "trialing"].includes(current.status)) {
        subscription = {
          amount: item.price.unit_amount, currency: item.price.currency, interval: item.price.recurring?.interval,
          end: new Date((current.cancel_at ?? item.current_period_end) * 1000).toISOString(),
          cancelled: current.cancel_at_period_end || Boolean(current.cancel_at),
        };
      }
    } catch { /* Keep confirmations available during a Stripe outage. */ }
  }
  const receipts = data.map(row => ({ id: row.session_id, date: row.paid_at,
    kind: row.purchase_type, text: confirmationText(row) }));
  return NextResponse.json({ receipts, subscription }, { headers: { "Cache-Control": "private, no-store" } });
}
