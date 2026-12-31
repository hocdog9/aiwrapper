"use client";

import Link from "next/link";
import { MONTHLY_PREMIUM, type BillingInterval } from "@/lib/billing-plans";
import { subscriptionRewardCredits } from "@/lib/subscription-rewards";
import { FREE_CHAT_LIMIT, FREE_MODEL_LIMIT, FREE_PROJECT_LIMIT, PREMIUM_CHAT_LIMIT, PREMIUM_PROJECT_LIMIT } from "@/lib/workspace-limits";
import { BUSINESS_DETAILS } from "@/lib/legal";
import styles from "../page.module.css";

type PricingProps = {
  plan?: "free" | "premium";
  billingInterval?: BillingInterval | null;
  subscriptionActive: boolean;
  billingBusy: boolean;
  hasBillingAccount: boolean;
  hasSubscription?: boolean;
  founderPremium?: boolean;
  onCheckout: (interval: "month") => void;
  onManageSubscription: () => void;
};

function planFeatures(interval: BillingInterval) {
  return [
    { label: "Compare answers", free: `Up to ${FREE_MODEL_LIMIT} models`, premium: "All models" },
    {
      label: "Workspace limits",
      free: <>{FREE_CHAT_LIMIT} chats<br />{FREE_PROJECT_LIMIT} project</>,
      premium: <>{PREMIUM_CHAT_LIMIT} chats<br />{PREMIUM_PROJECT_LIMIT} projects</>,
    },
    { label: "Upload files", free: false, premium: true },
    { label: "Save custom settings", free: true, premium: true },
    { label: "Custom perspectives via Rewards", free: false, premium: true },
    { label: "Higher usage budgets", free: false, premium: true },
    { label: "Subscription rewards", free: false, premium: <>{subscriptionRewardCredits(interval)} credits<br />per {interval}</> },
    { label: "Sync chats across browsers", free: true, premium: true },
  ];
}

function availability(included: boolean) {
  return <span role="img" aria-label={included ? "Included" : "Unavailable"}
    className={included ? styles.planIncluded : styles.planExcluded}>{included ? "✓" : "×"}</span>;
}

export default function Pricing({ plan, billingInterval, subscriptionActive, billingBusy,
  hasBillingAccount, hasSubscription, founderPremium, onCheckout, onManageSubscription }: PricingProps) {
  const premium = plan === "premium" && subscriptionActive;
  const existingAnnual = plan === "premium" && billingInterval === "year";
  return <section className={styles.pricing} aria-labelledby="plans-title">
    <div className={styles.pricingHeading}>
      <h3 id="plans-title" tabIndex={-1} className={styles.settingsSectionLabel}>Plans</h3>
      <p className={styles.settingsNote}>Subscriptions are billed by {BUSINESS_DETAILS.legalOperator} through Stripe.</p>
    </div>
    <table className={styles.planComparison} aria-labelledby="plans-title">
      <thead>
        <tr>
          <th scope="col">Features</th>
          <th scope="col" className={plan === "free" ? styles.currentPlanColumn : ""}>
            Free <span>C$0</span>
            {plan === "free" && <span className={styles.currentPlanBadge}>Current plan</span>}
          </th>
          <th scope="col" className={premium ? styles.currentPlanColumn : ""}>
            Premium <span>{existingAnnual ? "Annual" : MONTHLY_PREMIUM.label}</span>
            {premium && <span className={styles.currentPlanBadge}>Current plan</span>}
            {premium && founderPremium ? <span>Complimentary founder access</span> :
              premium || hasSubscription || (plan === "premium" && hasBillingAccount) ?
              <button type="button" className={styles.profileButton} disabled={billingBusy}
                onClick={onManageSubscription}>{billingBusy ? "Opening…" : "Manage subscription"}</button> :
              <button type="button" className={`${styles.profileButton} ${styles.purchaseButton}`} disabled={billingBusy || !plan}
                onClick={() => onCheckout("month")}>{billingBusy ? "Opening…" : "Upgrade plan"}</button>}
          </th>
        </tr>
      </thead>
      <tbody>
        {planFeatures(existingAnnual ? "year" : "month").map(feature => <tr key={feature.label}>
          <th scope="row">{feature.label}</th>
          <td>{typeof feature.free === "boolean" ? availability(feature.free) : feature.free}</td>
          <td>{typeof feature.premium === "boolean" ? availability(feature.premium) : feature.premium}</td>
        </tr>)}
      </tbody>
    </table>
    <p className={styles.settingsNote}>Usage depends on the models, prompt length, and answer length. Daily and monthly budgets apply.</p>
    <p className={styles.settingsNote}>Settings and chat sync require a free account or Premium. Performance upgrades require active Premium. When Premium ends, extra chats and projects stay saved and locked until your plan allows access again.</p>
    {premium && founderPremium ? <p className={styles.settingsNote}>Your founder access renews monthly at no charge.</p> :
      existingAnnual ? <p className={styles.settingsNote}>See Manage subscription for your annual billing details.</p> :
      <p className={styles.billingDisclosure}>Premium renews automatically at C$6.90 CAD per month until cancelled. No separate fee. Applicable tax is shown at checkout. Cancel future renewals through Manage subscription.</p>}
    <p className={styles.billingDisclosure}>All sales are final, except where required by law. <Link href="/terms#refunds">View refund policy</Link>.</p>
    <p className={styles.billingDisclosure}>Before purchase, review the <Link href="/terms">Terms of Service</Link>, <Link href="/terms#privacy">Privacy Policy</Link>, and <Link href="/terms#refunds">Refund Policy</Link>. Checkout shows the final price, currency, interval, taxes, and renewal terms. If the billing portal fails, contact <a href={`mailto:${BUSINESS_DETAILS.supportContact}`}>{BUSINESS_DETAILS.supportContact}</a>.</p>
  </section>;
}
