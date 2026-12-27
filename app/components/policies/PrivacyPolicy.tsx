import { LegalPage } from "../LegalPage";
import { BUSINESS_DETAILS } from "@/lib/legal";
import styles from "../../legal.module.css";

export default function PrivacyPolicy() {
  return <LegalPage title="Privacy Policy" policy="privacy" review={<p>Confirm the Supabase region and backup plan, Vercel log retention, provider account data controls, Gemini billing tier, and support-record schedule. Add an effective date only after approval.</p>}>
    <p><strong>{BUSINESS_DETAILS.legalOperator}</strong> operates Merune and is responsible for how personal information is handled through the service. This includes information collected and processed through <a href={BUSINESS_DETAILS.publicWebsite}>askmerune.com</a> and the Merune application. For privacy requests, email <a href={`mailto:${BUSINESS_DETAILS.privacyContact}`}>{BUSINESS_DETAILS.privacyContact}</a>.</p>

    <h2>Information Merune handles</h2>
    <ul>
      <li><strong>Account and authentication:</strong> email address, Supabase user identifier, anonymous guest identifier, authentication state, and settings. Supabase handles passwords; Merune does not receive the plain-text password.</li>
      <li><strong>Chats and projects:</strong> prompts, replies, selected providers and modes, conversation history, project names, project context, and extracted file content.</li>
      <li><strong>AI processing:</strong> prompts, relevant conversation and project context, images, extracted document text, provider responses, model versions, token counts when returned, errors, latency, and provider request identifiers.</li>
      <li><strong>Billing:</strong> Stripe customer, checkout, subscription, invoice, billing interval, plan, top-up, payment-status, and entitlement records. Stripe collects full payment-card details. We keep your account ID, transaction identifiers, amount, currency, agreement versions, wording, acceptance and payment times, and confirmation delivery status to document purchases, provide copies and investigate disputes. If configured, Resend processes your email address and the confirmation to deliver it. Purchase records can remain after account deletion for the purposes described below.</li>
      <li><strong>Feedback, referrals, and rewards:</strong> feedback text and category, optional permission to contact about that feedback, referral relationships, activity qualifications, reward events, purchases, ownership, and credit balance.</li>
      <li><strong>Usage and operations:</strong> request counts, timestamps, feature usage, technical errors, security events, and a keyed one-way hash derived from a guest network address for abuse prevention. Infrastructure providers may also process IP address and user agent in request logs.</li>
    </ul>
    <p>We receive information from you, your browser, authentication and billing services, selected AI providers, and referral links. We use it to authenticate users; deliver, compare, save, and share answers; provide project context; enforce allowances and security controls; operate subscriptions and rewards; respond to feedback; investigate failures; and protect the service.</p>

    <h2>AI providers and comparison processing</h2>
    <p>A request goes to each provider you enable: OpenAI, Google Gemini, and/or Anthropic. Smart Routing chooses an available model version within each enabled provider and does not silently add an unselected provider. If more than one provider answers, Merune can ask one of the successful selected providers to receive all successful answers and create or validate the consolidation and comparison. Therefore, that selected synthesis provider can receive output produced by another provider.</p>
    <p><a href="https://developers.openai.com/api/docs/guides/your-data">OpenAI states</a> that API data is not used to train its models by default unless the customer opts in, and that default abuse-monitoring logs may retain content for up to 30 days. <a href="https://trust.anthropic.com/faq">Anthropic states</a> that commercial API data is not used for training by default; actual API retention and any zero-retention setting must be confirmed in Merune&apos;s production account. Claude prompt caching in this application uses an ephemeral cache, but a cache lifetime is not Anthropic&apos;s overall retention period. <a href="https://ai.google.dev/gemini-api/terms">Google&apos;s terms</a> distinguish paid and unpaid Gemini API services; Merune&apos;s production billing status and applicable terms must be confirmed before publication. Provider safety review and retention can also vary by account configuration, model, and legal requirements.</p>
    <p>AI providers and their affiliates may process data outside Canada, including in the United States and other locations described in their privacy and trust materials. Exact production processing regions and contractual safeguards are not stored in this repository and require owner confirmation. We remain accountable, as required by applicable law, for processors handling personal information under our control.</p>

    <h2>Other processors</h2>
    <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Processor</th><th>Purpose</th><th>Repository evidence and confirmation needed</th></tr></thead><tbody>
      <tr><td>Cloudflare Turnstile, when configured</td><td>Checks browser and network signals to prevent automated sign-ins. Supabase verifies the challenge token.</td><td>Confirm widget settings and retention before publication.</td></tr>
      <tr><td>Supabase</td><td>Authentication and PostgreSQL storage for accounts, chats, projects, usage, billing state, shares, feedback, referrals, and rewards.</td><td>Configured in code. Production region, plan, backups, and auth settings require dashboard confirmation.</td></tr>
      <tr><td>Stripe</td><td>Hosted checkout, recurring subscriptions, customer portal, invoices, and payment webhooks.</td><td>Hosted integration verified. Stripe account settings, tax configuration, and record retention require dashboard confirmation.</td></tr>
      <tr><td>Resend, when configured</td><td>Delivers purchase confirmations containing the agreement, transaction details and customer email address.</td><td>Confirm delivery settings, processing locations and retention before launch.</td></tr>
      <tr><td>Vercel</td><td>Application hosting, server execution, delivery, and operational logs.</td><td>Deployment integration verified. Log retention and production access controls require dashboard confirmation.</td></tr>
      <tr><td>OpenAI, Google, Anthropic</td><td>Selected model responses and, for a successful selected provider, possible synthesis or comparison.</td><td>API integrations verified. Production data controls, billing tier, contracts, and processing regions require account confirmation.</td></tr>
    </tbody></table></div>

    <h2>Public answer cards</h2>
    <p>Before publication, Merune shows the answer-card content and requires an explicit publish action. A public card can include the question, consolidated answer, response count, votes, and comparison. It excludes account identity, attached files, project context, and raw individual responses. You can disable the link, but search engines or recipients may have retained copies.</p>

    <h2>Disclosures and business changes</h2>
    <p>We may disclose information when required by valid law or to protect rights, users, and service security. A sale, financing, reorganization, or transfer of the business may involve information, subject to appropriate notice, confidentiality, and legal safeguards.</p>

    <h2>Retention and deletion</h2>
    <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Category</th><th>Current application lifecycle</th><th>Unresolved production retention</th></tr></thead><tbody>
      <tr><td>Saved chats, projects, and extracted files</td><td>Stored in Supabase until the user deletes the record or an identity-verified account deletion is completed. Related rows use account deletion cascades.</td><td>No automatic age-based deletion job was found.</td></tr>
      <tr><td>Guest data</td><td>Anonymous Supabase users can create cloud chat data; local chat cache remains until cleared or replaced. No anonymous-account cleanup job was found.</td><td>Owner must define guest-account and guest-content expiry.</td></tr>
      <tr><td>Deleted live records</td><td>Removed from the active database by the relevant delete action; public cards are disabled by a revocation timestamp.</td><td>Copies can remain in backups until the configured backup window expires. Production backup plan is unconfirmed.</td></tr>
      <tr><td>AI provider data</td><td>Sent for the requested inference, synthesis, or comparison.</td><td>Provider-specific retention, safety review, and account controls apply. Confirm each production account; do not infer overall retention from prompt-cache lifetime.</td></tr>
      <tr><td>Operational and security logs</td><td>Provider usage events and errors are recorded for operations, cost measurement, and security. Guest network values are stored only as keyed hashes.</td><td>Vercel, Supabase, and provider log-retention settings require owner confirmation.</td></tr>
      <tr><td>Feedback and support</td><td>Feedback remains in the database; no automatic deletion schedule was found.</td><td>Owner must approve a support and feedback schedule.</td></tr>
      <tr><td>Referrals and rewards</td><td>Stored with the account for attribution, fraud control, balance, and ownership; no automatic expiry schedule was found.</td><td>Legal, accounting, and fraud-retention needs require confirmation.</td></tr>
      <tr><td>Billing records</td><td>Subscription and purchase records remain in Merune and Stripe. Cancelling does not delete them.</td><td>Retained as needed for tax, accounting, disputes, fraud prevention, and other legal obligations; owner/accountant must set the schedule.</td></tr>
    </tbody></table></div>
    <p>Clearing browser data does not delete cloud records, provider records, backups, or a Stripe subscription. Subscription cancellation does not delete an account. To request access, correction, deletion, consent withdrawal, or an available export, contact <a href={`mailto:${BUSINESS_DETAILS.privacyContact}`}>{BUSINESS_DETAILS.privacyContact}</a>. We must authenticate the account or reasonably verify identity and may retain information for legal obligations, disputes, fraud prevention, and security. A request may limit or disable features.</p>

    <h2>Your rights and complaints</h2>
    <p>We will respond within applicable legal deadlines—generally 30 days under PIPEDA—subject to permitted extensions and notice. Applicable exceptions can limit access or deletion. If a concern is not resolved, you may contact the <a href="https://www.priv.gc.ca/en/report-a-concern/">Office of the Privacy Commissioner of Canada</a>.</p>

    <h2>Security, eligibility, and policy changes</h2>
    <p>Merune uses server-held provider credentials, row-level database controls, authenticated APIs, signed Stripe webhooks, rate limits, and transport security supplied by its processors. No system is completely secure. Merune is intended for users aged 13 or older. A parent or legal guardian must authorize use by a user who is below the age of majority where they live. Material policy updates should be communicated, and fresh consent should be requested where law requires it.</p>
    <p>The reviewed source does not initialize advertising, behavioral analytics, or optional marketing trackers and does not implement sale of personal information. This is a repository finding, not confirmation of every production proxy or dashboard setting.</p>
    <p>See the <a href="#cookies">Cookie &amp; Browser Storage Policy</a> for local storage details.</p>
  </LegalPage>;
}
