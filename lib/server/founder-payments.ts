import type Stripe from "stripe";

function customerId(customer: string | { id: string } | null) {
  return typeof customer === "string" ? customer : customer?.id ?? null;
}

export function paymentRecord(event: Stripe.Event): Record<string, string | number | boolean | null | undefined> | null {
  const base = { event_id: event.id, live: event.livemode, created_at: new Date(event.created * 1000).toISOString() };
  if (event.type === "invoice.paid" || event.type === "invoice.payment_failed") {
    const invoice = event.data.object;
    const paid = event.type === "invoice.paid";
    return { ...base, kind: paid ? "subscription" : "payment_failed",
      reference: paid ? invoice.id : event.id, currency: invoice.currency, customer: customerId(invoice.customer),
      user_id: invoice.parent?.subscription_details?.metadata?.userId ?? null,
      amount: paid ? invoice.amount_paid : null, tax: invoice.total_taxes?.reduce((sum, t) => sum + t.amount, 0),
      discount: invoice.total_discount_amounts?.reduce((sum, d) => sum + d.amount, 0) };
  }
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const session = event.data.object;
    if (session.mode !== "payment" || session.payment_status !== "paid" || session.metadata?.purchase !== "topup") return null;
    return { ...base, kind: "topup", reference: session.id, amount: session.amount_total, currency: session.currency,
      tax: session.total_details?.amount_tax, discount: session.total_details?.amount_discount,
      customer: customerId(session.customer), user_id: session.client_reference_id };
  }
  if (event.type === "customer.subscription.created" || event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
    const subscription = event.data.object;
    return { ...base, kind: subscription.cancel_at_period_end ? "scheduled_cancellation" : subscription.status,
      reference: event.id, customer: customerId(subscription.customer), user_id: subscription.metadata.userId };
  }
  if (event.type === "refund.created" || event.type === "refund.updated") {
    const refund = event.data.object;
    if (refund.status !== "succeeded") return null;
    return { ...base, kind: "refund", reference: refund.id, currency: refund.currency, amount: refund.amount };
  }
  if (event.type === "charge.dispute.created" || event.type === "charge.dispute.closed") {
    const dispute = event.data.object;
    return { ...base, kind: "dispute_" + dispute.status, reference: dispute.id, currency: dispute.currency, amount: dispute.amount };
  }
  return null;
}
