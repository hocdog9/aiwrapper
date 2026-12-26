import PolicyNavigation from "./PolicyNavigation";
import { OperatorFooter } from "../components/OperatorFooter";
import TermsPolicy from "../components/policies/TermsPolicy";
import PrivacyPolicy from "../components/policies/PrivacyPolicy";
import RefundsPolicy from "../components/policies/RefundsPolicy";
import CookiesPolicy from "../components/policies/CookiesPolicy";
import styles from "../legal.module.css";

export default function PoliciesPage() {
  return <main className={styles.page}>
    <div className={styles.layout}>
      <PolicyNavigation />
      <div className={styles.policies}>
        <TermsPolicy />
        <PrivacyPolicy />
        <RefundsPolicy />
        <CookiesPolicy />
        <OperatorFooter className={styles.article} />
      </div>
    </div>
  </main>;
}
