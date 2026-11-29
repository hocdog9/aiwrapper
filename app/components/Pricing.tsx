"use client";

import { PREMIUM_PRICES, type BillingInterval } from "@/lib/billing-plans";
import styles from "../page.module.css";

type PricingProps = {
  plan: "free" | "premium";
  billingInterval?: BillingInterval | null;
  subscriptionActive: boolean;
  billingBusy: boolean;
  hasBillingAccount: boolean;
  onCheckout: (interval: BillingInterval) => void;
  onManageSubscription: () => void;
};

const TIERS = [
  {
    id: "free",
    name: "Free",
    price: "CA$0",
    cadence: "No payment required",
    description: "Try Merune and compare answers with the standard monthly allowance.",
  },
  {
    id: "month",
    name: "Premium monthly",
    price: PREMIUM_PRICES.month.label,
    cadence: "Billed monthly",
    description: "Higher monthly usage, account syncing, and future access to cosmetic redemption.",
  },
  {
    id: "year",
    name: "Premium annual",
    price: PREMIUM_PRICES.year.label,
    cadence: "CA$5.75 per month, billed annually",
    description: "The same Premium features with CA$13.80 saved each year.",
  },
] as const;

export default function Pricing({ plan, billingInterval, subscriptionActive, billingBusy,
  hasBillingAccount, onCheckout, onManageSubscription }: PricingProps) {
  const premium = plan === "premium" && subscriptionActive;
  return <section className={styles.pricing} aria-labelledby="pricing-title">
    <div className={styles.pricingHeading}>
      <h3 id="pricing-title">Pricing</h3>
      <p className={styles.settingsNote}>Choose monthly flexibility or save with annual billing.</p>
    </div>
    <div className={styles.pricingGrid}>
      {TIERS.map(tier => {
        const current = tier.id === "free" ? !premium : premium && billingInterval === tier.id;
        return <article key={tier.id} className={`${styles.pricingCard} ${current ? styles.currentPricingCard : ""}`}>
          <div className={styles.pricingCardHeader}>
            <h4>{tier.name}</h4>
            {current && <span className={styles.currentPlanBadge}>Current plan</span>}
          </div>
          <strong className={styles.pricingPrice}>{tier.price}</strong>
          <p className={styles.settingsNote}>{tier.cadence}</p>
          <p>{tier.description}</p>
          {tier.id === "free" ?
            <button type="button" className={styles.profileButton} disabled>Included</button> :
            current || (premium && hasBillingAccount) ?
              <button type="button" className={styles.profileButton} disabled={billingBusy}
                onClick={onManageSubscription}>{billingBusy ? "Opening…" : "Manage subscription"}</button> :
              <button type="button" className={styles.profileButton} disabled={billingBusy}
                onClick={() => onCheckout(tier.id)}>{billingBusy ? "Opening…" : `Choose ${tier.id === "month" ? "monthly" : "annual"}`}</button>}
        </article>;
      })}
    </div>
  </section>;
}
