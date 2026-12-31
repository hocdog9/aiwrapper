import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BUSINESS_DETAILS, formatCad } from "@/lib/legal";
import { purchaseDetails, type Purchase } from "@/lib/purchase";
import styles from "../page.module.css";

export function PurchaseReview({ kind, busy, submit, cancel }: {
  kind: Purchase; busy: boolean; submit: () => void; cancel: () => void;
}) {
  const [checked, setChecked] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: "start" });
  }, []);
  const details = purchaseDetails(kind);
  return <section className={styles.usageCard} aria-label="Review purchase">
    <h3 tabIndex={-1} ref={heading}>{details.name}</h3>
    <p>{formatCad(details.amount)} plus applicable tax. We add no fees. Stripe shows the final total before payment.</p>
    <p>{details.conditions} Access begins after payment confirmation. A browser and internet connection are required.</p>
    <p>Sold by {BUSINESS_DETAILS.legalOperator} · {BUSINESS_DETAILS.jurisdiction}</p>
    <p>Billing help <a href={`mailto:${BUSINESS_DETAILS.supportContact}`}>{BUSINESS_DETAILS.supportContact}</a></p>
    <label className={styles.legalConsent}>
      <input type="checkbox" checked={checked} disabled={busy} onChange={event => setChecked(event.target.checked)} />
      <span>I agree to the <Link target="_blank" href="/terms">Terms of Service</Link> and <Link target="_blank" href="/terms#refunds">Refund Policy</Link> with {BUSINESS_DETAILS.legalOperator}. {details.wording.split(". ")[1]}</span>
    </label>
    <p>Terms version {details.termsVersion} · Refund policy version {details.refundVersion}</p>
    <p>To decline, choose Change selection. You can review the final amount before paying.</p>
    <button className={styles.profileButton} type="button" disabled={busy} onClick={cancel}>Change selection</button>
    <button className={`${styles.profileButton} ${styles.stripeButton}`} type="button" disabled={!checked || busy} onClick={submit}>{busy ? "Opening Stripe…" : "Continue to Stripe"}</button>
  </section>;
}

type Records = {
  subscription: { amount: number | null; currency: string; interval: string; end: string; cancelled: boolean } | null;
  receipts: { id: string; date: string; kind: Purchase | "year" | "daily_topup" | "topup"; text: string }[];
};

export function BillingRecords({ request, premium }: { request: (url: string) => Promise<Response>; premium?: boolean }) {
  const [records, setRecords] = useState<Records>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void request("/api/billing/confirmations").then(response => {
      if (!response.ok) throw new Error();
      return response.json();
    }).then(value => { if (active) setRecords(value); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [request]);
  const sub = records?.subscription;
  const date = sub && new Date(sub.end).toLocaleDateString();
  return <>
    {failed && <p role="alert">Billing records are temporarily unavailable. Reopen Account to retry.</p>}
    {sub && <section className={styles.usageCard}>
      <strong>{premium ? "Premium" : "Stripe subscription"} {sub.amount !== null && `· ${(sub.amount / 100).toFixed(2)} ${sub.currency.toUpperCase()} / ${sub.interval}`}</strong>
      {premium === false && <p role="alert">Stripe shows an active subscription, but Merune hasn’t confirmed Premium access. Contact support before subscribing again.</p>}
      <p>{sub.cancelled
        ? `Your subscription has been cancelled. You will retain access until ${date}. You will not be charged again for this subscription.`
        : `Next billing date ${date}. Manage subscription to update your payment method or cancel at the end of this period.`}</p>
    </section>}
    {premium && records && !sub && <p>See Manage subscription for your current price and billing date.</p>}
    {!!records?.receipts.length && <details className={styles.usageCard}>
      <summary>Purchase confirmations</summary>
      {records.receipts.map(receipt => <p key={receipt.id}>
        <a download="Merune-confirmation.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(receipt.text)}`}>
          Download {receipt.kind === "year" ? "Merune Premium · annual" : receipt.kind === "topup" || receipt.kind === "daily_topup" ? "Merune usage top-up" : purchaseDetails(receipt.kind).name} · {new Date(receipt.date).toLocaleDateString()}
        </a>
      </p>)}
    </details>}
  </>;
}
