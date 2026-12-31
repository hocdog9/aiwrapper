import { MONTHLY_PREMIUM } from "./billing-plans";
import { TOPUP_AMOUNT, TOPUP_MICROS } from "./billing-topup";
import { BUSINESS_DETAILS, POLICY_VERSIONS } from "./legal";

export type Purchase = "month" | "budget_topup";

export function purchaseDetails(kind: Purchase) {
  const oneTime = kind !== "month";
  const name = oneTime ? `Merune usage top-up · US$${(TOPUP_MICROS / 1e6).toFixed(2)} of model usage` : "Merune Premium · monthly";
  const amount = oneTime ? TOPUP_AMOUNT : MONTHLY_PREMIUM.amount;
  const conditions = oneTime
    ? "One-time payment. Use the extra balance above either usage limit. It expires at the end of the billing month in which payment is applied. No rollover."
    : "Premium includes higher usage than Free. Daily and monthly limits apply. Renews every month until cancelled. Cancel in Account → Manage subscription before renewal. Paid access continues through the paid period.";
  const wording = `I agree to the Terms of Service and Refund Policy with ${BUSINESS_DETAILS.legalOperator}. I understand that ` + (oneTime
    ? "this is a one-time purchase and is non-refundable except where required by law."
    : "my subscription automatically renews until cancelled and that purchases are non-refundable except where required by law.");
  return { kind, name, amount, conditions, wording, termsVersion: POLICY_VERSIONS.terms, refundVersion: POLICY_VERSIONS.refunds };
}

export function acceptedPurchase(body: unknown) {
  if (!body || typeof body !== "object" || !("consent" in body)) return null;
  const consent = body.consent as Record<string, unknown> | null;
  const kind = consent?.kind;
  if (kind !== "month" && kind !== "budget_topup") return null;
  const details = purchaseDetails(kind);
  if (consent?.accepted !== true || consent.termsVersion !== details.termsVersion ||
      consent.refundVersion !== details.refundVersion || consent.amount !== details.amount ||
      consent.wording !== details.wording) return null;
  return details;
}
