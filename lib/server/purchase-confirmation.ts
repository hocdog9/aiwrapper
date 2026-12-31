import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import { BUSINESS_DETAILS, formatCad } from "../legal";

export async function confirmPurchase(admin: SupabaseClient, session: Stripe.Checkout.Session, eventTime: number, status: "paid" | "failed" | "expired") {
  if (!session.metadata?.agreement) return;
  const { data: record, error } = await admin.from("purchase_acceptances").select("*")
    .eq("session_id", session.id).eq("user_id", session.client_reference_id)
    .eq("customer_id", session.customer).single();
  if (error || !record || record.terms_version !== session.metadata.agreement) throw new Error("Missing purchase agreement");
  if (status !== "paid") {
    const result = await admin.from("purchase_acceptances").update({ payment_status: status })
      .eq("session_id", session.id).eq("payment_status", "pending");
    if (result.error) throw result.error;
    return;
  }
  const paymentId = session.mode === "subscription" ? session.subscription : session.payment_intent;
  if (session.payment_status !== "paid" || session.currency !== record.currency ||
      session.amount_subtotal !== record.amount || session.amount_total === null ||
      typeof paymentId !== "string" || (record.purchase_type === "daily_topup") !== (session.metadata.pack === "daily") ||
      (record.purchase_type === "budget_topup") !== (session.metadata.pack === "budget") ||
      (["topup", "daily_topup", "budget_topup"].includes(record.purchase_type)) !== (session.mode === "payment")) {
    throw new Error("Purchase mismatch");
  }
  const paidAt = new Date(eventTime * 1000).toISOString();
  const result = await admin.from("purchase_acceptances").update({
    payment_status: "paid", paid_at: paidAt, payment_id: paymentId,
    paid_total: session.amount_total, tax: session.total_details?.amount_tax ?? 0,
  }).eq("session_id", session.id).neq("payment_status", "paid").select().maybeSingle();
  if (result.error) throw result.error;
  const paid = result.data ?? record;
  if (paid.confirmation_sent_at || !process.env.RESEND_API_KEY) return;
  const email = session.customer_details?.email;
  if (!email) throw new Error("Missing confirmation address");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json",
      "Idempotency-Key": `purchase/${session.id}` },
    body: JSON.stringify({ from: `${BUSINESS_DETAILS.legalOperator} <${BUSINESS_DETAILS.supportContact}>`, to: email,
      subject: "Your Merune purchase confirmation", text: confirmationText(paid) }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("Confirmation delivery failed");
  const sent = await admin.from("purchase_acceptances").update({ confirmation_sent_at: new Date().toISOString() })
    .eq("session_id", session.id);
  if (sent.error) throw sent.error;
}

export function confirmationText(record: { session_id: string; paid_at: string; paid_total: number; tax: number; accepted_at: string; agreement: string }) {
  return [
    "Merune purchase confirmation", record.session_id, `Paid ${record.paid_at}`,
    `Total ${formatCad(record.paid_total)} including ${formatCad(record.tax)} tax`,
    `Accepted ${record.accepted_at}`, record.agreement,
    "", `Merune — created and operated by ${BUSINESS_DETAILS.legalOperator} · ${BUSINESS_DETAILS.supportContact}`,
  ].join("\n");
}
