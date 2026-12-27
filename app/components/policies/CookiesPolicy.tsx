import { LegalPage } from "../LegalPage";
import { BUSINESS_DETAILS } from "@/lib/legal";
import styles from "../../legal.module.css";

export default function CookiesPolicy() {
  return <LegalPage title="Cookie & Browser Storage Policy" policy="cookies" review={<p>Inspect the production browser to confirm Supabase&apos;s generated auth key, token lifetime, and any proxy cookies. Confirm Vercel and Stripe production settings before publication.</p>}>
    <p>The reviewed Merune source does not initialize optional analytics, advertising, or marketing trackers. It therefore does not show a consent banner for tracking that does not exist. If optional tracking is added, it must remain blocked until the user makes the required choice and must offer equally accessible Accept, Reject optional, and Customize controls.</p>
    <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Provider or key</th><th>Contents</th><th>Purpose and creation trigger</th><th>Duration</th></tr></thead><tbody>
      <tr><td>Supabase project-specific authentication storage (commonly <code>sb-&lt;project&gt;-auth-token</code>)</td><td>Access, refresh, account, or anonymous guest session data.</td><td>Essential authentication; created when Merune establishes a guest session or the user signs in.</td><td>The SDK persists and refreshes the session in local storage. Exact production token settings and key require browser/dashboard confirmation; sign-out removes the active session.</td></tr>
      <tr><td>Cloudflare Turnstile, when configured</td><td>Browser verification signals and a single-use challenge token.</td><td>Loaded for new guest sessions, sign-in and signup to prevent automated abuse.</td><td>Merune sends the token to Supabase without saving it in browser storage. Confirm any provider cookies in production.</td></tr>
      <tr><td><code>consensus-ai-theme</code></td><td>Light or dark preference.</td><td>Created or updated when appearance changes.</td><td>Until replaced or local data is cleared.</td></tr>
      <tr><td><code>merune-sidebar-collapsed</code></td><td>Collapsed or expanded sidebar state.</td><td>Created or updated when the sidebar changes.</td><td>Until replaced or local data is cleared.</td></tr>
      <tr><td><code>consensus-ai-chat-history</code></td><td>Local cache of chat content and attachment references.</td><td>Updated when chat state changes. Cloud records can also exist in Supabase.</td><td>Until replaced or local data is cleared.</td></tr>
      <tr><td><code>merune-referral-code</code></td><td>Pending referral code.</td><td>Set after opening a valid referral link so attribution can occur at account creation.</td><td>Until claimed, rejected, replaced, or local data is cleared.</td></tr>
      <tr><td>Legacy keys: <code>consensus-ai-settings</code> and <code>consensus-ai-profiles</code></td><td>Older settings/profile data, if present from a previous version.</td><td>Current code removes these keys rather than relying on them.</td><td>Removed when the current app loads or local data is cleared.</td></tr>
      <tr><td>Stripe hosted Checkout and customer portal</td><td>Stripe may create cookies or browser storage under its own policy.</td><td>Merune redirects to Stripe only after the user starts checkout or subscription management; payment UI is not embedded on Merune.</td><td>Controlled by Stripe. Review Stripe&apos;s <a href="https://stripe.com/privacy">Privacy Policy</a>.</td></tr>
    </tbody></table></div>

    <h2>What is not browser storage</h2>
    <p>Server and provider logs can include timestamps, request identifiers, IP address, user agent, errors, and usage metadata. Merune also stores a keyed one-way guest network hash in Supabase for abuse prevention. These are server records, not cookies or browser storage.</p>
    <p>No application call to <code>sessionStorage</code> or <code>document.cookie</code> was found. A hosting proxy, authentication service, or payment site can still set production cookies, which requires live browser confirmation.</p>

    <h2>Managing data</h2>
    <p>Account settings can clear Merune&apos;s theme, sidebar state, local chat cache, referral code, and legacy keys. Signing out separately clears the active authentication session. Browser controls can remove all site data. Clearing local data does not remove cloud chats, projects, files, provider records, public-card copies, backups, billing records, or a subscription.</p>
    <p>Referral storage supports attribution and fraud prevention, not behavioral advertising. For privacy requests, contact <a href={`mailto:${BUSINESS_DETAILS.privacyContact}`}>{BUSINESS_DETAILS.privacyContact}</a> and see the <a href="#privacy">Privacy Policy</a>.</p>
  </LegalPage>;
}
