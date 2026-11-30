import Link from "next/link";
import { LegalPage } from "../components/LegalPage";

export default function TermsPage() {
  return <LegalPage title="Terms of Service" review={<p>Add the legal operator name and address, support email, minimum age, governing law, dispute venue, liability language, and launch date. Have counsel review all limitations and consumer terms.</p>}>
    <p>These draft terms govern use of Merune, an AI answer-comparison service. By creating an account or using paid features, you agree to these terms.</p>
    <h2>The service</h2><p>Merune sends a request to the AI providers you select and may produce a consolidated answer and comparison. AI output can be incomplete, incorrect, outdated, or unavailable. Agreement between models does not establish correctness, and Merune is not professional, legal, medical, or financial advice.</p>
    <h2>Accounts and acceptable use</h2><p>You are responsible for your account, submitted content, and compliance with law. Do not misuse the service, probe or bypass limits, submit content you lack permission to use, infringe rights, distribute malware, or use the service to harm others. Guest and free limits may apply.</p>
    <h2>Your content</h2><p>You retain rights you have in prompts and uploaded material. You authorize Merune and its service providers to process that content only as needed to operate, secure, and support the service. Do not submit confidential or sensitive information unless you accept the relevant provider processing.</p>
    <h2>Subscriptions and renewal</h2><p>Premium is offered at the price and billing interval shown before checkout. Subscriptions renew automatically at the same interval until cancelled. Applicable taxes are calculated at checkout. You can cancel future renewals through Manage subscription; cancellation does not itself create a refund. See the <Link href="/refunds">Refund Policy</Link>.</p>
    <h2>Availability and changes</h2><p>Models and features may change, fail, or be discontinued. Merune may suspend access needed to protect the service or enforce these terms. Material changes to these terms should be communicated before they take effect.</p>
    <h2>Termination</h2><p>You may stop using Merune and cancel a subscription at any time. The owner must define an account-deletion contact and the effect of termination on saved content before launch.</p>
  </LegalPage>;
}

