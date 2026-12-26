import Link from "next/link";
import { BUSINESS_DETAILS } from "@/lib/legal";
import styles from "./OperatorFooter.module.css";

export function OperatorFooter({ className }: { className: string }) {
  return <footer className={`${className} ${styles.footer}`}>
    <p>© {new Date().getFullYear()} {BUSINESS_DETAILS.legalOperator}</p>
    <nav aria-label="Footer">
      <Link href="/terms#privacy">Privacy</Link>
      <Link href="/terms">Terms</Link>
      <Link href="/terms#refunds">Refunds</Link>
      <a href={`mailto:${BUSINESS_DETAILS.privacyContact}`}>Contact</a>
    </nav>
  </footer>;
}
