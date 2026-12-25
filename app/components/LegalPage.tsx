import Link from "next/link";
import type { ReactNode } from "react";
import { LEGAL_DRAFT_UPDATED, POLICY_VERSIONS, PURCHASE_POLICY_DATE, type PolicyName } from "@/lib/legal";
import styles from "../legal.module.css";

export function LegalPage({ title, policy, children, review }: { title: string; policy: PolicyName; children: ReactNode; review: ReactNode }) {
  return <main className={styles.page}><article className={styles.article}>
    <nav className={styles.nav} aria-label="Legal policies">
      <Link href="/?settings=account">Back to Merune</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link>
      <Link href="/refunds">Refunds</Link><Link href="/cookies">Cookies & storage</Link>
    </nav>
    <h1>{title}</h1>
    <p className={styles.meta}>Version {POLICY_VERSIONS[policy]} · {policy === "terms" || policy === "refunds"
      ? `Effective ${PURCHASE_POLICY_DATE}` : `Draft updated ${LEGAL_DRAFT_UPDATED} · Not yet effective`}</p>
    <aside className={styles.review}><strong>Owner and counsel review required before publication</strong>{review}</aside>
    {children}
  </article></main>;
}

