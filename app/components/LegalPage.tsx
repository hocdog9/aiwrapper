import Link from "next/link";
import type { ReactNode } from "react";
import styles from "../legal.module.css";

export function LegalPage({ title, children, review }: { title: string; children: ReactNode; review: ReactNode }) {
  return <main className={styles.page}><article className={styles.article}>
    <nav className={styles.nav} aria-label="Legal policies">
      <Link href="/?settings=account">Back to Merune</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link>
      <Link href="/refunds">Refunds</Link><Link href="/cookies">Cookies & storage</Link>
    </nav>
    <h1>{title}</h1>
    <p className={styles.meta}>Draft updated November 30, 2026</p>
    <aside className={styles.review}><strong>Owner review required before launch</strong>{review}</aside>
    {children}
  </article></main>;
}

