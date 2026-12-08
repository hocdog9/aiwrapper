import { LegalPage } from "../components/LegalPage";

export default function PrivacyPage() {
  return <LegalPage title="Privacy Policy" review={<p>Add the legal operator name, business and privacy-contact addresses, retention periods, account-deletion process, age eligibility, and confirmed processing regions.</p>}>
    <p>Merune compares answers from selected AI providers. This draft describes the data flows currently implemented in the application; it is not a substitute for legal review.</p>
    <h2>Information Merune handles</h2>
    <ul>
      <li><strong>Account data:</strong> email address, Supabase user identifier, authentication state, settings, plan, billing status, rewards, referrals, and usage history. Supabase handles passwords; Merune does not receive the plain-text password.</li>
      <li><strong>Chat and project data:</strong> prompts, replies, model selections, saved chats, project names, and extracted file content. Uploaded documents are read in the browser, while content needed for a request and any saved chat or project is sent to Merune&apos;s services and stored through Supabase.</li>
      <li><strong>Public answer cards:</strong> when you explicitly publish a card, its question, consolidated answer, response status, model votes, and comparison breakdown are available to anyone with the link until you disable it. The card excludes your account identity, attached files, project context, and raw model responses.</li>
      <li><strong>Billing data:</strong> Stripe customer and subscription identifiers, plan status, billing interval, and top-up records. Stripe, not Merune, collects full payment-card details.</li>
      <li><strong>Feedback:</strong> feedback category, message, account identifier, submission time, and whether you separately allowed contact about that submission. Contact permission is optional and is not marketing consent.</li>
      <li><strong>Security and operations data:</strong> provider request identifiers, timestamps, errors, usage counts, and a one-way keyed hash derived from a guest&apos;s network address for abuse prevention. Hosting and service providers may process IP address, user agent, and request logs.</li>
    </ul>
    <h2>How information is used</h2>
    <p>Merune uses this information to authenticate users, provide and save chats, supply project context, call selected AI models, consolidate answers, enforce limits, process billing and rewards, prevent abuse, troubleshoot failures, and secure the service.</p>
    <h2>AI providers and other service providers</h2>
    <p>The prompt and relevant conversation or attachment context are sent to each model selected for that message: OpenAI, Google Gemini, and/or Anthropic. Claude requests use Anthropic&apos;s ephemeral prompt cache; Anthropic may retain in-memory cache representations and cryptographic hashes for the cache lifetime, which is five minutes by default. Supabase provides authentication and database services, Stripe provides checkout and subscription management, and Vercel hosts the application. These companies process data under their own terms and privacy notices and may process it outside your country.</p>
    <h2>Your choices</h2>
    <p>You can use limited guest access, avoid including sensitive information in prompts or files, remove chats and projects, sign out, cancel future subscription renewals through the Stripe customer portal, and clear Merune&apos;s non-authentication browser data from Account settings. A verified privacy contact and process for access, correction, export, and deletion requests must be added before launch.</p>
    <h2>Tracking and sale of data</h2>
    <p>The audited application does not initialize advertising, behavioral analytics, or marketing trackers and does not contain a data-sale feature. If optional tracking is added later, it must remain off until the user makes a choice.</p>
    <h2>Security and retention</h2>
    <p>Merune uses server-side provider credentials, access controls, and signed Stripe webhooks, but no system is completely secure. Precise retention and deletion schedules still require an owner decision and must be documented before public launch.</p>
  </LegalPage>;
}

