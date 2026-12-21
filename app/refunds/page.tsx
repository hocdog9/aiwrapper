import Link from "next/link";
import { LegalPage } from "../components/LegalPage";
import { TOPUP_AMOUNT, TOPUP_CREDITS } from "@/lib/billing-topup";
import { BUSINESS_DETAILS, formatCad } from "@/lib/legal";

export default function RefundsPage() {
  return <LegalPage title="Refund Policy" policy="refunds" review={<p>Confirm the effective date. Approve the voluntary 7-day subscription and 14-day unused-top-up windows. The requested non-expiring top-up rule conflicts with current code and must not be published until the entitlement system changes.</p>}>
    <p>This draft proposes voluntary refund rules in addition to rights that cannot legally be limited. Request help at <a href={`mailto:${BUSINESS_DETAILS.supportContact}`}>{BUSINESS_DETAILS.supportContact}</a>. Merune does not yet have an automated refund-request form.</p>
    <h2>Subscriptions</h2>
    <ul><li><strong>First payment:</strong> proposed refund requests are accepted within 7 calendar days after the first subscription purchase.</li><li><strong>Renewals:</strong> ordinary renewal payments are generally non-refundable, except for billing errors, material service failures, or remedies required by law.</li><li><strong>Cancellation:</strong> use Account → Manage subscription. Cancellation stops future renewal on the effective date Stripe displays and normally preserves paid access until then.</li><li><strong>Portal failure:</strong> contact <a href={`mailto:${BUSINESS_DETAILS.supportContact}`}>{BUSINESS_DETAILS.supportContact}</a> for assisted cancellation. Cancelling a subscription does not delete the account.</li></ul>
    <h2>One-time usage top-ups</h2>
    <p>Checkout is the source of truth for the current price and quantity. The current configuration is {formatCad(TOPUP_AMOUNT)} for {TOPUP_CREDITS} additional requests. A top-up does not renew.</p>
    <p>Proposed voluntary rule: an entirely unused top-up may be refunded within 14 calendar days after purchase. A consumed or partly consumed top-up is generally non-refundable unless there is a billing error, an undelivered purchase, a material service failure, or a mandatory legal remedy. If refunded, associated unused entitlement will be removed consistently.</p>
    <aside className="policy-warning"><strong>Implementation mismatch:</strong> purchased top-ups currently expire at the end of the billing period shown at checkout. The requested non-expiring treatment is not implemented. Merune must not promise non-expiry until the database, checkout disclosure, usage accounting, renewal behavior, and existing balances are migrated safely.</aside>
    <h2>Reward credits are different</h2><p>Promotional reward credits are not purchased AI usage and have no cash value. Correcting a payment can also require correcting credits or rewards that were awarded because of that payment.</p>
    <h2>Billing problems and timing</h2>
    <p>Merune will investigate duplicate charges, incorrect amounts, suspected unauthorized payments, undelivered purchases, and material service failures. The proposed service target is to answer within 5 business days and initiate an approved refund within 10 business days, or sooner where law requires. Banks and payment providers can take additional time to post a refund. Refunds will normally go to the original payment method where practicable.</p>
    <p>Nothing in this draft limits statutory cancellation, refund, consumer-protection, or payment-dispute rights. See the <Link href="/terms">Terms of Service</Link> for renewal and usage terms.</p>
  </LegalPage>;
}
