import { PREMIUM_PRICES } from "./billing-plans";
import { TOPUP_AMOUNT, TOPUP_CREDITS } from "./billing-topup";
import { BUSINESS_DETAILS, POLICY_VERSIONS } from "./legal";

export type Purchase = "month" | "year" | "topup";

export function purchaseDetails(kind: Purchase) {
  const oneTime = kind === "topup";
  const name = oneTime ? `Merune usage top-up · ${TOPUP_CREDITS} extra requests` : `Merune Premium · ${kind === "month" ? "monthly" : "annual"}`;
  const amount = oneTime ? TOPUP_AMOUNT : PREMIUM_PRICES[kind].amount;
  const conditions = oneTime
    ? "One-time payment. Extra requests expire at the end of the usage month in which payment is applied. No rollover."
    : `500 requests per usage month. Renews every ${kind} until cancelled. Cancel in Account → Manage subscription before renewal. Paid access continues through the paid period.`;
  const wording = `I agree to the Terms of Service and Refund Policy with ${BUSINESS_DETAILS.legalOperator}. I understand that ` + (oneTime
    ? "this is a one-time purchase and is non-refundable except where required by law."
    : "my subscription automatically renews until cancelled and that purchases are non-refundable except where required by law.");
  return { kind, name, amount, conditions, wording, termsVersion: POLICY_VERSIONS.terms, refundVersion: POLICY_VERSIONS.refunds };
}

export function acceptedPurchase(body: unknown) {
  if (!body || typeof body !== "object" || !("consent" in body)) return null;
  const consent = body.consent as Record<string, unknown> | null;
  const kind = consent?.kind;
  if (kind !== "month" && kind !== "year" && kind !== "topup") return null;
  const details = purchaseDetails(kind);
  if (consent?.accepted !== true || consent.termsVersion !== details.termsVersion ||
      consent.refundVersion !== details.refundVersion || consent.amount !== details.amount ||
      consent.wording !== details.wording) return null;
  return details;
}
