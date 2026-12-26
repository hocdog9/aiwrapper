"use client";

import Link from "next/link";
import { PREMIUM_PRICES, type BillingInterval } from "@/lib/billing-plans";
import { SUBSCRIPTION_ANNUAL_REWARD_CREDITS, SUBSCRIPTION_MONTHLY_REWARD_CREDITS } from "@/lib/shop";
import { BUSINESS_DETAILS } from "@/lib/legal";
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
    price: "C$0",
    cadence: "No payment required",
    features: ["Compare answers across models", "Up to 3 chats and 1 project", "Standard monthly access", "No credit card required"],
  },
  {
    id: "month",
    name: "Premium monthly",
    price: PREMIUM_PRICES.month.label,
    cadence: "Billed monthly",
    features: ["Up to 25 chats and 5 projects", "Unlimited workspace upgrades available in Rewards", "Higher monthly access", "Chats sync across browsers", `Earn ${SUBSCRIPTION_MONTHLY_REWARD_CREDITS} reward credits each month`],
  },
  {
    id: "year",
    name: "Premium annual",
    price: PREMIUM_PRICES.year.label,
    cadence: "Billed annually",
    features: ["All Premium features", "Up to 25 chats and 5 projects", "Unlimited workspace upgrades available in Rewards", `Earn ${SUBSCRIPTION_ANNUAL_REWARD_CREDITS} reward credits each year`, "C$5.75 per month", "Save C$13.80 each year"],
  },
] as const;

export default function Pricing({ plan, billingInterval, subscriptionActive, billingBusy,
  hasBillingAccount, onCheckout, onManageSubscription }: PricingProps) {
  const premium = plan === "premium" && subscriptionActive;
  return <section className={styles.pricing} aria-labelledby="plans-title">
    <div className={styles.pricingHeading}>
      <h3 id="plans-title" className={styles.settingsSectionLabel}>Plans</h3>
      <p className={styles.settingsNote}>Subscriptions are billed by {BUSINESS_DETAILS.legalOperator} through Stripe.</p>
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
          {tier.id !== "free" && <p className={styles.billingDisclosure}>
            {tier.id === "month"
              ? "C$6.90 CAD billed every month until cancelled."
              : "C$69.00 CAD billed every year until cancelled."}
            {" "}No separate fee. Applicable tax is shown at checkout. Renews automatically. Cancel future renewals through Manage subscription. <Link href="/terms#refunds">Refund policy</Link>.
          </p>}
          <ul className={styles.pricingFeatures}>
            {tier.features.map(feature => <li key={feature}>{feature}</li>)}
          </ul>
          {tier.id === "free" ?
            <button type="button" className={styles.profileButton} disabled>Included</button> :
            current || (premium && hasBillingAccount) ?
              <button type="button" className={styles.profileButton} disabled={billingBusy}
                onClick={onManageSubscription}>{billingBusy ? "Opening…" : "Manage subscription"}</button> :
              <button type="button" className={styles.profileButton} disabled={billingBusy}
                onClick={() => onCheckout(tier.id)}>{billingBusy ? "Opening…" : `Choose ${tier.id === "month" ? "monthly" : "annual"}`}</button>}
          {tier.id !== "free" && <p className={styles.billingDisclosure}>Renews automatically until cancelled. All sales are final, except where required by law. <Link href="/terms#refunds">View refund policy</Link>.</p>}
        </article>;
      })}
    </div>
    <p className={styles.billingDisclosure}>Before purchase, review the <Link href="/terms">Terms of Service</Link>, <Link href="/terms#privacy">Privacy Policy</Link>, and <Link href="/terms#refunds">Refund Policy</Link>. Checkout shows the final price, currency, interval, taxes, and renewal terms. If the billing portal fails, contact <a href={`mailto:${BUSINESS_DETAILS.supportContact}`}>{BUSINESS_DETAILS.supportContact}</a>.</p>
  </section>;
}
