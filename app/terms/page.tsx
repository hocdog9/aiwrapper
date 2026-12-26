import Link from "next/link";
import TermsPolicy from "../components/policies/TermsPolicy";
import PrivacyPolicy from "../components/policies/PrivacyPolicy";
import RefundsPolicy from "../components/policies/RefundsPolicy";
import CookiesPolicy from "../components/policies/CookiesPolicy";
import styles from "../legal.module.css";

export default function PoliciesPage() {
  return <main className={styles.page}>
    <div className={styles.layout}>
      <nav className={styles.nav} aria-label="Legal policies">
        <Link href="/?settings=account">Back to Merune</Link>
        <a href="#terms">Terms of Service</a>
        <a href="#privacy">Privacy Policy</a>
        <a href="#refunds">Refunds and cancellation</a>
        <a href="#cookies">Cookies &amp; storage</a>
      </nav>
      <div className={styles.policies}>
        <TermsPolicy />
        <PrivacyPolicy />
        <RefundsPolicy />
        <CookiesPolicy />
      </div>
    </div>
  </main>;
}
