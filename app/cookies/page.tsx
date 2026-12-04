import { LegalPage } from "../components/LegalPage";
import styles from "../legal.module.css";

export default function CookiesPage() {
  return <LegalPage title="Cookie & Browser Storage Policy" review={<p>Confirm Supabase session-key names and retention, Vercel log retention, and whether any production proxy sets cookies. Update this page and add prior consent before introducing optional analytics or advertising.</p>}>
    <p>The current Merune code does not initialize optional analytics, advertising, or marketing trackers. For that reason, Merune does not show a consent banner for nonexistent optional tracking.</p>
    <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Storage or service</th><th>What it contains</th><th>Purpose and timing</th></tr></thead><tbody>
      <tr><td>Supabase authentication storage</td><td>Session and refresh data, including an anonymous guest or signed-in account identifier</td><td>Essential authentication; created when the app establishes a guest or account session.</td></tr>
      <tr><td><code>consensus-ai-theme</code></td><td>Light or dark preference</td><td>Applies the chosen appearance on later visits.</td></tr>
      <tr><td><code>merune-sidebar-collapsed</code></td><td>Collapsed or expanded sidebar preference</td><td>Restores the chosen navigation layout on later visits.</td></tr>
      <tr><td><code>consensus-ai-chat-history</code></td><td>A local cache of saved chat content and attachment references</td><td>Restores chat state; updated when chats change. Signed-in records may also be stored in Supabase.</td></tr>
      <tr><td><code>merune-referral-code</code></td><td>A pending referral code</td><td>Attributes account creation after following an invite link; set only when a valid referral parameter is present.</td></tr>
      <tr><td>Stripe checkout and portal</td><td>Stripe may use cookies or storage under its own policy</td><td>Runs only after you choose checkout or subscription management and leave Merune for Stripe.</td></tr>
      <tr><td>Operational logs</td><td>Request metadata such as IP address, user agent, timestamps, and errors</td><td>Security, delivery, abuse prevention, and troubleshooting by hosting and infrastructure providers.</td></tr>
    </tbody></table></div>
    <h2>Optional tracking choices</h2><p>There are currently no optional tracking categories to accept or reject. If Merune adds them, they must be blocked by default, offered with equally prominent Accept, Reject optional, and Customize controls, and changeable in Settings.</p>
    <h2>Managing local data</h2><p>Account settings include a control that clears Merune&apos;s theme, sidebar layout, local chat cache, and pending referral data. Signing out separately clears the active authentication session. Browser controls can also remove site data.</p>
  </LegalPage>;
}

