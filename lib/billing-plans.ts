export type BillingInterval = "month" | "year";
export const MONTHLY_PREMIUM = { amount: 690, label: "C$6.90 / month" } as const;
export function premiumPriceId(): string | undefined {
  return process.env.BILLING_PREMIUM_MONTHLY_PRICE_ID || process.env.BILLING_PREMIUM_PRICE_ID;
}
export function validPremiumPrice(price: { active: boolean; currency: string; unit_amount: number | null; recurring: { interval: string; interval_count: number } | null }): boolean {
  return price.active && price.currency === "cad" && price.unit_amount === MONTHLY_PREMIUM.amount &&
    price.recurring?.interval === "month" && price.recurring.interval_count === 1;
}
