import Link from "next/link";
import { LegalPage } from "../components/LegalPage";

export default function RefundsPage() {
  return <LegalPage title="Refund Policy" review={<p>Choose and publish a support email, refund-request window, eligibility rules, response time, and treatment of unused top-ups. Confirm the policy against applicable consumer law before accepting payments.</p>}>
    <p>Merune does not currently provide an automated refund-request flow. This draft records the behavior that exists today and the decisions still needed before launch.</p>
    <h2>Subscriptions</h2><p>You can cancel future Premium renewals through Account → Manage subscription. Cancellation stops future renewals according to the effective date displayed by Stripe; it does not automatically refund an earlier charge.</p>
    <h2>One-time usage top-ups</h2><p>A C$4.20 CAD top-up adds 100 requests and expires at the end of the billing period shown before purchase. It does not renew. The owner must decide whether unused top-ups are refundable before enabling public purchase.</p>
    <h2>Billing problems</h2><p>Duplicate charges, incorrect amounts, unauthorized charges, or a service failure should be reviewed case by case through a support address that must be added before launch. Any approved refund would be returned through Stripe to the original payment method. Nothing in this draft limits rights that cannot legally be waived.</p>
    <p>See the <Link href="/terms">Terms of Service</Link> for subscription renewal terms.</p>
  </LegalPage>;
}

