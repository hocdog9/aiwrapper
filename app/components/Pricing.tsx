"use client";

import Link from "next/link";
import { MONTHLY_PREMIUM, type BillingInterval } from "@/lib/billing-plans";
import { SUBSCRIPTION_MONTHLY_REWARD_CREDITS } from "@/lib/shop";
import { BUSINESS_DETAILS } from "@/lib/legal";
import styles from "../page.module.css";

type PricingProps = {
  plan?: "free" | "premium";
  billingInterval?: BillingInterval | null;
  subscriptionActive: boolean;
  billingBusy: boolean;
  hasBillingAccount: boolean;
  hasSubscription?: boolean;
  onCheckout: (interval: "month") => void;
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
    price: MONTHLY_PREMIUM.label,
    cadence: "Billed monthly",
    features: ["Up to 25 chats and 5 projects", "Unlimited workspace upgrades available in Rewards", "Higher monthly access", "Chats sync across browsers"],
  },
] as const;

export default function Pricing({ plan, billingInterval, subscriptionActive, billingBusy,
  hasBillingAccount, hasSubscription, onCheckout, onManageSubscription }: PricingProps) {
  const premium = plan === "premium" && subscriptionActive;
  const existingAnnual = plan === "premium" && billingInterval === "year";
  return <section className={styles.pricing} aria-labelledby="plans-title">
    <div className={styles.pricingHeading}>
      <h3 id="plans-title" className={styles.settingsSectionLabel}>Plans</h3>
      <p className={styles.settingsNote}>Subscriptions are billed by {BUSINESS_DETAILS.legalOperator} through Stripe.</p>
    </div>
    <div className={styles.pricingGrid}>
      {TIERS.map(tier => {
        const current = tier.id === "free" ? plan === "free" : premium;
        return <article key={tier.id} className={`${styles.pricingCard} ${current ? styles.currentPricingCard : ""}`}>
          <div className={styles.pricingCardHeader}>
            <h4>{tier.id === "month" && existingAnnual ? "Premium" : tier.name}</h4>
            {current && <span className={styles.currentPlanBadge}>Current plan</span>}
          </div>
          {tier.id === "month" && existingAnnual ? <p className={styles.settingsNote}>See Manage subscription for your current billing details.</p> : <>
            <strong className={styles.pricingPrice}>{tier.price}</strong>
            <p className={styles.settingsNote}>{tier.cadence}</p>
          </>}
          {tier.id !== "free" && !existingAnnual && <p className={styles.billingDisclosure}>
            C$6.90 CAD billed every month until cancelled. No separate fee. Applicable tax is shown at checkout. Renews automatically. Cancel future renewals through Manage subscription. <Link href="/terms#refunds">Refund policy</Link>.
          </p>}
          <ul className={styles.pricingFeatures}>
            {tier.features.map(feature => <li key={feature}>{feature}</li>)}
            {tier.id === "month" && !existingAnnual && <li>Earn {SUBSCRIPTION_MONTHLY_REWARD_CREDITS} reward credits each month</li>}
          </ul>
          {tier.id === "free" ?
            <button type="button" className={styles.profileButton} disabled>Included</button> :
            current || hasSubscription || (plan === "premium" && hasBillingAccount) ?
              <button type="button" className={styles.profileButton} disabled={billingBusy}
                onClick={onManageSubscription}>{billingBusy ? "Opening…" : "Manage subscription"}</button> :
              <button type="button" className={styles.profileButton} disabled={billingBusy || !plan}
                onClick={() => onCheckout(tier.id)}>{billingBusy ? "Opening…" : "Choose monthly"}</button>}
          {tier.id !== "free" && <p className={styles.billingDisclosure}>Renews automatically until cancelled. All sales are final, except where required by law. <Link href="/terms#refunds">View refund policy</Link>.</p>}
        </article>;
      })}
    </div>
    <p className={styles.billingDisclosure}>Before purchase, review the <Link href="/terms">Terms of Service</Link>, <Link href="/terms#privacy">Privacy Policy</Link>, and <Link href="/terms#refunds">Refund Policy</Link>. Checkout shows the final price, currency, interval, taxes, and renewal terms. If the billing portal fails, contact <a href={`mailto:${BUSINESS_DETAILS.supportContact}`}>{BUSINESS_DETAILS.supportContact}</a>.</p>
  </section>;
}
