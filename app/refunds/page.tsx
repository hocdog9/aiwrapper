import Link from "next/link";
import { LegalPage } from "../components/LegalPage";
import { BUSINESS_DETAILS } from "@/lib/legal";
import { TOPUP_CREDITS } from "@/lib/billing-topup";

export default function RefundsPage() {
  const support = <a href={`mailto:${BUSINESS_DETAILS.supportContact}`}>{BUSINESS_DETAILS.supportContact}</a>;
  return <LegalPage title="Refund and Cancellation Policy" policy="refunds" review={<p>Confirm the effective date, operator details, cancellation settings and consumer rights before launch.</p>}>
    <h2>1. All Sales Are Final</h2>
    <p>All purchases made through Merune, including subscriptions, subscription renewals, additional credits and plan upgrades, are final and non-refundable, except where required by applicable law.</p>
    <h2>2. Subscription Payments</h2>
    <p>Subscriptions automatically renew at the applicable billing frequency until cancelled. Except where required by applicable law, Merune does not provide refunds or prorated reimbursements for:</p>
    <ul>
      <li>Partially used subscription periods</li>
      <li>Unused subscription periods</li>
      <li>Unused credits or allowances</li>
      <li>Changes of mind</li>
      <li>Failure to cancel before a properly disclosed renewal</li>
      <li>Dissatisfaction with individual AI-generated responses</li>
      <li>Accidental purchases</li>
    </ul>
    <h2>3. Credit Purchases</h2>
    <p>Purchased credits are non-refundable and have no cash redemption value, except where required by applicable law. When you exhaust your monthly allowance, you can purchase {TOPUP_CREDITS} extra requests. They expire at the end of the usage month in which Merune applies the payment, including on annual Premium. Unused requests do not roll over. Reward credits are separate.</p>
    <h2>4. Subscription Cancellation</h2>
    <p>Go to Account → Manage subscription to cancel. Cancellation prevents future automatic renewals. You retain paid access until the end of your current billing period unless the law requires otherwise or you explicitly agree to a different date. Cancellation does not automatically result in a refund for the current period. If the portal fails, contact {support}.</p>
    <h2>5. AI-Generated Content</h2>
    <p>AI-generated responses may vary in quality, accuracy, completeness and usefulness. Merune does not guarantee that individual responses will satisfy your expectations. Dissatisfaction with an individual response does not independently entitle you to a refund, subject to applicable consumer protection rights.</p>
    <h2>6. Billing Errors and Service Issues</h2>
    <p>Contact {support} about incorrect charges, duplicate transactions or missing purchases. Merune will investigate and provide appropriate corrections or remedies where warranted or legally required.</p>
    <h2>7. Discretionary Refunds</h2>
    <p>Merune may, at its sole discretion, issue goodwill refunds in exceptional circumstances. A discretionary refund does not establish an entitlement to future refunds or create a precedent for other customers.</p>
    <h2>8. Statutory Consumer Rights</h2>
    <p>Nothing in this policy excludes, restricts or modifies mandatory consumer protection rights, statutory cancellation rights, warranties or remedies. Merune will provide refunds and other remedies required by law. You retain your right to dispute payments.</p>
    <h2>9. Contact</h2>
    <p>For billing, cancellation and refund inquiries, email {support}. See the <Link href="/terms">Terms of Service</Link>.</p>
  </LegalPage>;
}
