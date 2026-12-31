import { BUSINESS_DETAILS, formatCad, POLICY_VERSIONS } from "../legal";
import { purchaseDetails, type Purchase } from "../purchase";

// Each purchase stores its own agreement. Historical confirmations read that saved text.
const policies = `Terms of Service · ${POLICY_VERSIONS.terms}

These Terms are an agreement between you and ${BUSINESS_DETAILS.legalOperator}, who operates Merune. They govern your access to and use of Merune (askmerune.com), a software product. ${BUSINESS_DETAILS.legalOperator} is an individual operating as a sole proprietor in ${BUSINESS_DETAILS.jurisdiction} ("Operator", "we", "us", or "our").
1. Eligibility and acceptance
You must be at least 13 to use Merune. If you are below the age of majority where you live, your parent or legal guardian must review and agree to these Terms for you and must authorize any paid purchase. If you use Merune for an organization, you confirm that the organization authorized you. You must accept the version of these Terms shown to you before using Merune. We record the accepted version, account identifier, context, and acceptance time. The Privacy Policy is a notice about data handling, not a waiver of privacy rights. We will request separate consent if a future feature needs it.
2. The service and AI output
Merune sends a question and relevant context to the AI providers you select. It can display individual responses, compare them, create a consolidated answer, and apply response modes or perspectives. For a multi-model request, a successful selected provider may receive the other selected providers' answers to produce or review the comparison. Smart Routing can choose a model version inside each provider you selected; it does not add an unselected provider.
AI output can be inaccurate, incomplete, biased, outdated, similar to output supplied to another person, or unavailable. Agreement between models does not establish correctness. Different personas or modes can use the same underlying model and are not independent experts. Evaluate important claims and source material before relying on output. Merune provides general information and tools, not legal, medical, financial, accounting, or other professional advice. Obtain qualified advice for professional or high-impact decisions.
3. Accounts and acceptable use
Provide accurate account information, protect your credentials, and notify support of suspected unauthorized access. Do not use Merune for unlawful activity; infringement; malware; unauthorized disclosure of another person's information; security interference; evasion of access, rate, or usage limits; abusive automation; or fraudulent payments, referrals, rewards, or credit claims. You must also follow the applicable OpenAI Usage Policies, Gemini API terms, and Anthropic Acceptable Use Policy.
4. Your content, output, and feedback
You retain the rights you already have in prompts, files, project material, and other submissions. You give us a limited, non-exclusive permission to process, store, transmit, reproduce, and display that content only as needed to provide, secure, troubleshoot, and support the features you request. You are responsible for having permission to submit it.
We may display an answer publicly only when you explicitly publish an answer card. That permission continues until you disable the card, but third parties may have copied it. Subject to applicable law and provider terms, you may use output generated for you. Output may not be unique and can affect third-party rights. We retain our rights in the software, interface, trademarks, and branding. Report suspected infringement to ${BUSINESS_DETAILS.privacyContact}.
If you submit product feedback, you permit us to use the suggestion to improve Merune without payment or obligation. This permission does not transfer ownership of private chats, files, or other content.
5. Plans, usage, renewal, and cancellation
By subscribing, you authorize Stripe to charge your chosen payment method on behalf of ${BUSINESS_DETAILS.legalOperator} at the price and interval shown at checkout, plus applicable taxes, until you cancel. New Premium subscriptions renew monthly. Existing subscriptions renew at the interval agreed at purchase. Review the total, currency, allowances and any fees before paying. Cancel in Account → Manage subscription before renewal. You keep access through the paid period unless the law requires otherwise or you agree to an earlier end. For portal problems, incorrect charges, duplicates or missing purchases, email ${BUSINESS_DETAILS.supportContact}. We investigate and provide appropriate remedies.
All sales, including renewals, upgrades and top-ups, are final except where required by law. Cancellation does not automatically trigger a refund. Your statutory rights and payment dispute rights remain intact. See the Refund and Cancellation Policy.
Your usage depends on the estimated cost of the models you use, including the input, output, cached tokens and comparison calls. We reserve capacity before each call and adjust it using the reported usage. When usage is unavailable, the estimate may stand. Failed or incomplete answers release the reservation. One eligible retry of an incomplete answer is free. Reruns of completed answers use your budget.
We should give at least 30 days' notice before an increased renewal price takes effect and provide an opportunity to cancel. This notice rule and its delivery method require owner and counsel approval before publication.
6. Reward credits and usage top-ups
Reward credits unlock eligible performance features. They are not money, purchased AI usage, or a cash balance. The app can award them through subscriptions, referrals, feedback, and qualifying weekly activity, and can deduct them when a reward is redeemed. We may correct duplicate, fraudulent, or erroneous awards. Current code does not establish transferability, cash value, or a general expiry rule, so this draft makes no such promise.
Daily budgets reset at midnight UTC. Monthly budgets reset with your billing period. If a question exceeds your remaining budget, you can wait for a reset or buy US$1.00 of model usage for C$3.00 CAD. Applicable tax is shown at checkout. Top-ups are one-time purchases with no cash redemption value. They expire at the end of the usage month in which payment is applied and do not roll over. See the Refund Policy.
7. Changes, suspension, and ending service
We may make reasonable service changes and proportionately suspend access for security threats, misuse, non-payment, or legal requirements. Where practicable, we should explain the reason and allow the user to resolve it. Subscription cancellation stops renewal; it does not delete an account or stored content. No complete self-service account-deletion workflow was found in the reviewed code, so contact ${BUSINESS_DETAILS.privacyContact} for an identity-verified deletion request.
If we permanently close the paid service, we will honour applicable statutory remedies. Material amendments should be communicated, and renewed acceptance should be collected where appropriate.
8. Availability, warranties, and liability — proposed for counsel review
Merune is provided “as available,” subject to warranties and rights that cannot legally be excluded. To the extent permitted by law, we do not guarantee uninterrupted availability, accuracy, fitness for a particular purpose, or that AI output is free of errors or third-party claims.
To the extent permitted by law, we would not be liable for indirect, incidental, special, or consequential loss. The proposed total liability cap is the greater of C$100 or the fees paid to the Operator in the 12 months before the event giving rise to the claim. The exclusions and cap would not apply to fraud, wilful misconduct, gross negligence, or liability that cannot lawfully be limited. Statutory warranties, consumer remedies, and access to courts remain available where the law requires them.
9. General terms and contact
The laws of the Province of Ontario and the federal laws of Canada applicable therein govern these Terms, subject to mandatory consumer protections and jurisdiction rights elsewhere. If a provision is unenforceable, the rest remains in effect. A failure to enforce a term is not a waiver. For legal requests, contact us in ${BUSINESS_DETAILS.jurisdiction} at ${BUSINESS_DETAILS.privacyContact}.

Refund and Cancellation Policy · ${POLICY_VERSIONS.refunds}

1. All Sales Are Final
All purchases from ${BUSINESS_DETAILS.legalOperator} through Merune, including subscriptions, subscription renewals, additional credits and plan upgrades, are final and non-refundable, except where required by applicable law.
2. Subscription Payments
Subscriptions automatically renew at the applicable billing frequency until cancelled. Except where required by applicable law, we do not provide refunds or prorated reimbursements for:

Partially used subscription periods
Unused subscription periods
Unused credits or allowances
Changes of mind
Failure to cancel before a properly disclosed renewal
Dissatisfaction with individual AI-generated responses
Accidental purchases

3. Credit Purchases
Purchased credits are non-refundable and have no cash redemption value, except where required by applicable law. A C$3.00 CAD top-up buys US$1.00 of model usage. The balance expires at the end of the usage month in which we apply the payment. Unused balances do not roll over. Reward credits are separate.
4. Subscription Cancellation
Go to Account → Manage subscription to cancel. Cancellation prevents future automatic renewals. You retain paid access until the end of your current billing period unless the law requires otherwise or you explicitly agree to a different date. Cancellation does not automatically result in a refund for the current period. If the portal fails, contact ${BUSINESS_DETAILS.supportContact}.
5. AI-Generated Content
AI-generated responses may vary in quality, accuracy, completeness and usefulness. We do not guarantee that individual responses will satisfy your expectations. Dissatisfaction with an individual response does not independently entitle you to a refund, subject to applicable consumer protection rights.
6. Billing Errors and Service Issues
Contact ${BUSINESS_DETAILS.supportContact} about incorrect charges, duplicate transactions or missing purchases. We will investigate and provide appropriate corrections or remedies where warranted or legally required.
7. Discretionary Refunds
We may, at our sole discretion, issue goodwill refunds in exceptional circumstances. A discretionary refund does not establish an entitlement to future refunds or create a precedent for other customers.
8. Statutory Consumer Rights
Nothing in this policy excludes, restricts or modifies mandatory consumer protection rights, statutory cancellation rights, warranties or remedies. We will provide refunds and other remedies required by law. You retain your right to dispute payments.
9. Contact
For billing, cancellation and refund inquiries, email ${BUSINESS_DETAILS.supportContact}. See the Terms of Service.`;

export function purchaseAgreement(kind: Purchase) {
  const details = purchaseDetails(kind);
  return [
    details.name,
    `Seller and contracting party: ${BUSINESS_DETAILS.legalOperator} · ${BUSINESS_DETAILS.jurisdiction} · ${BUSINESS_DETAILS.supportContact}`,
    formatCad(details.amount) + " before applicable tax. No extra fees.",
    details.conditions,
    "Access begins after payment confirmation. Use a supported browser and internet connection.",
    details.wording,
    policies,
  ].join("\n\n");
}
