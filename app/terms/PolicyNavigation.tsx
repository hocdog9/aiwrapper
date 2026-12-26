"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { PolicyName } from "@/lib/legal";
import styles from "../legal.module.css";

const policies = [
  { id: "terms", label: "Terms of Service" },
  { id: "privacy", label: "Privacy Policy" },
  { id: "refunds", label: "Refunds and cancellation" },
  { id: "cookies", label: "Cookies & storage" },
] as const;

export default function PolicyNavigation() {
  const [current, setCurrent] = useState<PolicyName>("terms");

  useEffect(() => {
    const sections = policies.map(({ id }) => document.getElementById(id));
    function updateCurrent() {
      const readingLine = Math.max(150, window.innerHeight * 0.3);
      let active: PolicyName = "terms";
      for (const [index, section] of sections.entries()) {
        if (section && section.getBoundingClientRect().top <= readingLine) {
          active = policies[index].id;
        }
      }
      if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1) {
        active = "cookies";
      }
      setCurrent(active);
    }

    updateCurrent();
    window.addEventListener("scroll", updateCurrent, { passive: true });
    window.addEventListener("resize", updateCurrent);
    return () => {
      window.removeEventListener("scroll", updateCurrent);
      window.removeEventListener("resize", updateCurrent);
    };
  }, []);

  return <nav className={styles.nav} aria-label="Legal policies">
    <Link href="/?settings=account">Back to Merune</Link>
    {policies.map(({ id, label }) => (
      <a key={id} href={`#${id}`} aria-current={current === id ? "location" : undefined}>{label}</a>
    ))}
  </nav>;
}
