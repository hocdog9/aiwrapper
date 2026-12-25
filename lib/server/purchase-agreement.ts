import { formatCad } from "../legal";
import { purchaseDetails, type Purchase } from "../purchase";

// Keep this edition intact. Add a new edition when either policy changes.
const policies = `Terms of Service · 2026-12-25

These Terms govern Merune at https://www.askmerune.com. Merune is being established as an individual sole proprietorship in Ontario, Canada. Registration is pending. The legal operator is [OWNER FULL LEGAL NAME]. Mailing address: [OWNER TO CONFIRM]. General inquiries: hello@askmerune.com. Support: support@askmerune.com. Telephone: [OWNER TO CONFIRM].
1. Eligibility and acceptance
You must be at least 13 to use Merune. If you are below the age of majority where you live, your parent or legal guardian must review and agree to these Terms for you and must authorize any paid purchase. If you use Merune for an organization, you confirm that the organization authorized you. You must accept the version of these Terms shown to you before using Merune. Merune records the accepted version, account identifier, context, and acceptance time. The Privacy Policy is a notice about data handling, not a waiver of privacy rights. Merune will request separate consent if a future feature needs it.
2. The service and AI output
Merune sends a question and relevant context to the AI providers you select. It can display individual responses, compare them, create a consolidated answer, and apply response modes or perspectives. For a multi-model request, a successful selected provider may receive the other selected providers' answers to produce or review the comparison. Smart Routing can choose a model version inside each provider you selected; it does not add an unselected provider.
AI output can be inaccurate, incomplete, biased, outdated, similar to output supplied to another person, or unavailable. Agreement between models does not establish correctness. Different personas or modes can use the same underlying model and are not independent experts. Evaluate important claims and source material before relying on output. Merune provides general information and tools, not legal, medical, financial, accounting, or other professional advice. Obtain qualified advice for professional or high-impact decisions.
3. Accounts and acceptable use
Provide accurate account information, protect your credentials, and notify support of suspected unauthorized access. Do not use Merune for unlawful activity; infringement; malware; unauthorized disclosure of another person's information; security interference; evasion of access, rate, or usage limits; abusive automation; or fraudulent payments, referrals, rewards, or credit claims. You must also follow the applicable OpenAI Usage Policies, Gemini API terms, and Anthropic Acceptable Use Policy.
4. Your content, output, and feedback
You retain the rights you already have in prompts, files, project material, and other submissions. You give Merune a limited, non-exclusive permission to process, store, transmit, reproduce, and display that content only as needed to provide, secure, troubleshoot, and support the features you request. You are responsible for having permission to submit it.
Merune may display an answer publicly only when you explicitly publish an answer card. That permission continues until you disable the card, but third parties may have copied it. Subject to applicable law and provider terms, you may use output generated for you. Output may not be unique and can affect third-party rights. Merune retains its rights in its software, interface, trademarks, and branding. Report suspected infringement to contact@askmerune.com.
If you submit product feedback, you permit Merune to use the suggestion to improve its products without payment or obligation. This permission does not transfer ownership of private chats, files, or other content.
5. Plans, usage, renewal, and cancellation
By subscribing, you authorize Stripe to charge your chosen payment method at the price and interval shown at checkout, plus applicable taxes, until you cancel. Premium renews monthly or annually. Review the total, currency, allowances and any fees before paying. Cancel in Account → Manage subscription before renewal. You keep access through the paid period unless the law requires otherwise or you agree to an earlier end. For portal problems, incorrect charges, duplicates or missing purchases, email support@askmerune.com. We investigate and provide appropriate remedies.
All sales, including renewals, upgrades and top-ups, are final except where required by law. Cancellation does not automatically trigger a refund. Your statutory rights and payment dispute rights remain intact. See the Refund and Cancellation Policy.
Merune counts one application request after a complete successful response, not one charge per provider. If any selected provider fails or comparison processing is incomplete, the current server logic refunds that application request. One eligible retry of a retryable incomplete attempt can be free. A rerun after a successful response is a new request and uses the allowance shown before the rerun. Provider API token charges are Merune's operating cost and are separate from your Merune request allowance.
Merune should give at least 30 days' notice before an increased renewal price takes effect and provide an opportunity to cancel. This notice rule and its delivery method require owner and counsel approval before publication.
6. Reward credits and usage top-ups
Reward credits unlock eligible performance features. They are not money, purchased AI usage, or a cash balance. The app can award them through subscriptions, referrals, feedback, and qualifying weekly activity, and can deduct them when a reward is redeemed. Merune may correct duplicate, fraudulent, or erroneous awards. Current code does not establish transferability, cash value, or a general expiry rule, so this draft makes no such promise.
You may purchase extra requests after exhausting your monthly allowance. Top-ups are one-time purchases with no cash redemption value. They expire at the end of the usage month in which payment is applied and do not roll over, including on annual Premium. See the Refund Policy.
7. Changes, suspension, and ending service
Merune may make reasonable service changes and proportionately suspend access for security threats, misuse, non-payment, or legal requirements. Where practicable, Merune should explain the reason and allow the user to resolve it. Subscription cancellation stops renewal; it does not delete an account or stored content. No complete self-service account-deletion workflow was found in the reviewed code, so contact contact@askmerune.com for an identity-verified deletion request.
If Merune permanently closes the paid service, we will honour applicable statutory remedies. Material amendments should be communicated, and renewed acceptance should be collected where appropriate.
8. Availability, warranties, and liability — proposed for counsel review
Merune is provided “as available,” subject to warranties and rights that cannot legally be excluded. To the extent permitted by law, Merune does not guarantee uninterrupted availability, accuracy, fitness for a particular purpose, or that AI output is free of errors or third-party claims.
To the extent permitted by law, Merune would not be liable for indirect, incidental, special, or consequential loss. The proposed total liability cap is the greater of C$100 or the fees paid to Merune in the 12 months before the event giving rise to the claim. The exclusions and cap would not apply to fraud, wilful misconduct, gross negligence, or liability that cannot lawfully be limited. Statutory warranties, consumer remedies, and access to courts remain available where the law requires them.
9. General terms and contact
Ontario law and applicable Canadian federal law would govern these Terms, subject to mandatory consumer protections and jurisdiction rights elsewhere. If a provision is unenforceable, the rest remains in effect. A failure to enforce a term is not a waiver. For general inquiries, email hello@askmerune.com. For account, billing, or technical help, email support@askmerune.com. For privacy or formal contact, email contact@askmerune.com.

Refund and Cancellation Policy · 2026-12-25

1. All Sales Are Final
All purchases made through Merune, including subscriptions, subscription renewals, additional credits and plan upgrades, are final and non-refundable, except where required by applicable law.
2. Subscription Payments
Subscriptions automatically renew at the applicable billing frequency until cancelled. Except where required by applicable law, Merune does not provide refunds or prorated reimbursements for:

Partially used subscription periods
Unused subscription periods
Unused credits or allowances
Changes of mind
Failure to cancel before a properly disclosed renewal
Dissatisfaction with individual AI-generated responses
Accidental purchases

3. Credit Purchases
Purchased credits are non-refundable and have no cash redemption value, except where required by applicable law. When you exhaust your monthly allowance, you can purchase 100 extra requests. They expire at the end of the usage month in which Merune applies the payment, including on annual Premium. Unused requests do not roll over. Reward credits are separate.
4. Subscription Cancellation
Go to Account → Manage subscription to cancel. Cancellation prevents future automatic renewals. You retain paid access until the end of your current billing period unless the law requires otherwise or you explicitly agree to a different date. Cancellation does not automatically result in a refund for the current period. If the portal fails, contact support@askmerune.com.
5. AI-Generated Content
AI-generated responses may vary in quality, accuracy, completeness and usefulness. Merune does not guarantee that individual responses will satisfy your expectations. Dissatisfaction with an individual response does not independently entitle you to a refund, subject to applicable consumer protection rights.
6. Billing Errors and Service Issues
Contact support@askmerune.com about incorrect charges, duplicate transactions or missing purchases. Merune will investigate and provide appropriate corrections or remedies where warranted or legally required.
7. Discretionary Refunds
Merune may, at its sole discretion, issue goodwill refunds in exceptional circumstances. A discretionary refund does not establish an entitlement to future refunds or create a precedent for other customers.
8. Statutory Consumer Rights
Nothing in this policy excludes, restricts or modifies mandatory consumer protection rights, statutory cancellation rights, warranties or remedies. Merune will provide refunds and other remedies required by law. You retain your right to dispute payments.
9. Contact
For billing, cancellation and refund inquiries, email support@askmerune.com. See the Terms of Service.`;

export function purchaseAgreement(kind: Purchase) {
  const details = purchaseDetails(kind);
  return [
    details.name,
    formatCad(details.amount) + " before applicable tax. No extra Merune fees.",
    details.conditions,
    "Access begins after payment confirmation. Use a supported browser and internet connection.",
    details.wording,
    policies,
  ].join("\n\n");
}
