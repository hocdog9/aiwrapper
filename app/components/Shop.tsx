"use client";

import { useEffect, useId, useState } from "react";
import { EMPTY_SHOP_WALLET, SHOP_ITEMS, SHOP_REWARDS, SHOP_STATE_LABELS, type ShopWallet } from "@/lib/shop";
import styles from "../page.module.css";

export default function Shop({ userId, premium, request }: {
  userId: string | null; premium: boolean;
  request: (path: string, init?: RequestInit) => Promise<Response>;
}) {
  const [wallet, setWallet] = useState<ShopWallet | null>(userId ? null : EMPTY_SHOP_WALLET);
  const [error, setError] = useState("");
  const [section, setSection] = useState<"earn" | "shop">("earn");
  const tabId = useId();
  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await request("/api/shop", { signal: controller.signal });
        if (!response.ok) throw new Error("Balance unavailable");
        const payload = await response.json();
        if (!Number.isSafeInteger(payload.wallet?.balance) || payload.wallet.balance < 0) throw new Error("Invalid balance");
        if (!controller.signal.aborted) setWallet(payload.wallet);
      } catch {
        if (!controller.signal.aborted) setError("Your credit balance is temporarily unavailable. Please reopen Rewards to try again.");
      }
    })();
    return () => controller.abort();
  }, [userId, request]);
  return <section className={styles.shop} aria-labelledby="rewards-title">
    <div className={styles.shopHeading}>
      <h3 id="rewards-title" className={styles.settingsSectionLabel}>Rewards</h3>
      <div className={styles.shopBalance} role="status">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="m12 6 4 6-4 6-4-6Z" /></svg>
        <strong>{wallet ? wallet.balance.toLocaleString() : error ? "—" : "…"}</strong> Credits
        {!wallet && !error && <span className={styles.shopSrOnly}>Loading balance</span>}
      </div>
    </div>
    {error && <p role="alert" className={styles.authError}>{error}</p>}
    <div className={styles.rewardsTabs} role="tablist" aria-label="Rewards sections">
      {(["earn", "shop"] as const).map((tab, index, tabs) => <button key={tab} type="button" role="tab"
        id={`${tabId}-${tab}-tab`} aria-controls={`${tabId}-${tab}-panel`} aria-selected={section === tab}
        tabIndex={section === tab ? 0 : -1} onClick={() => setSection(tab)}
        onKeyDown={event => {
          const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 :
            event.key === "ArrowLeft" ? (index - 1 + tabs.length) % tabs.length :
            event.key === "ArrowRight" ? (index + 1) % tabs.length : null;
          if (next === null) return;
          event.preventDefault();
          setSection(tabs[next]);
          document.getElementById(`${tabId}-${tabs[next]}-tab`)?.focus();
        }}>{tab === "earn" ? "Earn" : "Shop"}</button>)}
    </div>
    <section id={`${tabId}-earn-panel`} role="tabpanel" aria-labelledby={`${tabId}-earn-tab`} hidden={section !== "earn"} className={styles.shopEarn}>
      <h4 id="earn-title" className={styles.settingsSectionLabel}>Earn credits</h4>
      <p className={styles.settingsNote}>Earning credits is coming soon. Collect credits to personalize your space.</p>
      <ul>{SHOP_REWARDS.map(reward => <li key={reward.id}><span>{reward.label}</span><span className={styles.shopUpcoming}>Upcoming</span></li>)}</ul>
    </section>
    <section id={`${tabId}-shop-panel`} role="tabpanel" aria-labelledby={`${tabId}-shop-tab`} hidden={section !== "shop"} className={styles.rewardsShopPanel}>
      <p className={styles.settingsNote}>{premium ? "Included with your Premium plan when it launches: cosmetic redemption." : "Cosmetic redemption with Premium is coming soon."}</p>
      <p className={styles.settingsNote}>Preview items and prices below are placeholders.</p>
      <div className={styles.shopGrid}>{SHOP_ITEMS.map(item => <article key={item.id} className={styles.shopCard} data-state={item.state}>
        <div className={`${styles.shopPreview} ${styles[item.preview]}`} aria-hidden="true"><i /><i /><i /></div>
        <h4>{item.name}</h4><p className={styles.settingsNote}>{item.category}</p>
        <span className={styles.shopPrice}>{item.price} credits</span>
        <button type="button" className={styles.profileButton} disabled>{SHOP_STATE_LABELS[item.state]}</button>
      </article>)}</div>
    </section>
  </section>;
}
