"use client";

import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { MODEL_PERSPECTIVE_DETAILS, MODEL_PERSPECTIVE_ITEM_IDS, PURCHASABLE_MODEL_PERSPECTIVES } from "@/lib/model-perspective";
import { CUSTOM_MODE_ITEM_ID, EMPTY_SHOP_WALLET, SHOP_ITEMS, SHOP_REWARDS, type ShopCreditEvent, type ShopItem, type ShopWallet } from "@/lib/shop";
import styles from "../page.module.css";

const SOURCE_LABELS: Record<ShopCreditEvent["source"], string> = {
  referral: "Friend invites",
  weekly_activity: "Weekly activity",
  feedback: "Feedback",
  subscription: "Premium subscription",
};

const PERFORMANCE_SHOP_ITEMS = [
  ...SHOP_ITEMS.filter(item => item.category === "Workspace"),
  ...SHOP_ITEMS.filter(item => item.category === "Routing"),
  ...SHOP_ITEMS.filter(item => item.category === "Model mode"),
];

function CreditIcon({ size = 16 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <circle cx="12" cy="12" r="9" /><path d="m12 6 4 6-4 6-4-6Z" />
  </svg>;
}

function FeaturePreview({ item }: { item: ShopItem }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  let artwork: ReactNode;
  switch (item.id) {
    case "unlimited-chats":
      artwork = <><path d="M5 7h14v9H9l-4 3V7Z" /><path d="M9 11h6" /><path d="M9.5 23c2.5-4 5.5-4 8 0 2.5 4 5.5 4 8 0" transform="translate(-1 -3) scale(.72)" /></>;
      break;
    case "unlimited-projects":
      artwork = <><path d="M3.5 8h7l2 2h8v9h-17V8Z" /><path d="M7 5h6l2 2h5" opacity=".45" /><path d="M9.5 24c2.5-4 5.5-4 8 0 2.5 4 5.5 4 8 0" transform="translate(-1 -3.5) scale(.72)" /></>;
      break;
    case "smart-routing":
      artwork = <><circle cx="5" cy="12" r="1.8" /><circle cx="19" cy="6" r="1.8" /><circle cx="19" cy="18" r="1.8" /><path d="M7 12h3c4 0 3-6 7-6M10 12c4 0 3 6 7 6" /><path d="m15 4 2 2-2 2M15 16l2 2-2 2" /></>;
      break;
    case "custom-mode":
      artwork = <><path d="M4 7h7M15 7h5M4 12h3M11 12h9M4 17h9M17 17h3" /><circle cx="13" cy="7" r="2" /><circle cx="9" cy="12" r="2" /><circle cx="15" cy="17" r="2" /></>;
      break;
    case "mode-concise":
      artwork = <><path d="M4 7h16M4 12h11M4 17h7" /><path d="m17 15 3 2-3 2" opacity=".55" /></>;
      break;
    case "mode-detailed":
      artwork = <><path d="M6 3.5h9l3 3V20H6V3.5Z" /><path d="M15 3.5V7h3M9 10h6M9 13h6M9 16h4" /></>;
      break;
    case "mode-optimist":
      artwork = <><circle cx="7" cy="8" r="3" /><path d="M7 2v2M7 12v2M1 8h2M11 8h2M3 4l1.5 1.5M11 4 9.5 5.5" /><path d="m12 18 4-4 3 3 3-5M18 12h4v4" /></>;
      break;
    case "mode-pessimist":
      artwork = <><path d="M4 9a4 4 0 0 1 7.5-2A3.5 3.5 0 1 1 16 12H5a3 3 0 0 1-1-3Z" /><path d="M8 15v5M12 15v3M16 15v5" /><path d="m14 18 2 2 2-2" /></>;
      break;
    case "mode-skeptic":
      artwork = <><circle cx="10" cy="10" r="6" /><path d="m14.5 14.5 5 5M8.5 8a2 2 0 1 1 2.5 2c-1 .4-1 1.2-1 2M10 14.5h.01" /></>;
      break;
    case "mode-pragmatist":
      artwork = <><path d="M14 5a4 4 0 0 0-5 5L4 15l5 5 5-5a4 4 0 0 0 5-5l-3 3-3-3 3-3-2-2Z" /><path d="m8 15 2 2 5-6" /></>;
      break;
    case "mode-strategist":
      artwork = <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4" /><circle cx="12" cy="12" r="1" /><path d="m14 10 6-6M17 4h3v3" /></>;
      break;
    case "mode-stakeholder":
      artwork = <><circle cx="12" cy="7" r="3" /><circle cx="5" cy="10" r="2" /><circle cx="19" cy="10" r="2" /><path d="M7 20v-2a5 5 0 0 1 10 0v2M2 19v-1a3 3 0 0 1 4-3M22 19v-1a3 3 0 0 0-4-3" /></>;
      break;
    case "mode-contrarian":
      artwork = <><path d="M4 7h5c5 0 5 10 10 10h1M4 17h5c5 0 5-10 10-10h1" /><path d="m18 5 2 2-2 2M18 15l2 2-2 2" /></>;
      break;
    case "mode-decision-analyst":
      artwork = <><path d="M12 4v16M7 20h10M5 7h14" /><path d="m5 7-3 6h6L5 7Zm14 0-3 6h6l-3-6Z" /><path d="M2 13c1 2 5 2 6 0M16 13c1 2 5 2 6 0" /></>;
      break;
    default:
      artwork = <><path d="M4 7h16M4 12h12M4 17h8" /></>;
  }
  return <div className={styles.shopPreview} aria-hidden="true">
    <svg className={styles.featurePreviewIcon} viewBox="0 0 24 24" {...common}>{artwork}</svg>
  </div>;
}

function ModeShopActions({ item, owned, busy, disabled, accountRequired, onRequireAccount, onPurchase, onOwned }: {
  item: ShopItem;
  owned: boolean;
  busy: boolean;
  disabled: boolean;
  accountRequired: boolean;
  onRequireAccount: () => void;
  onPurchase: () => void;
  onOwned: () => void;
}) {
  const mode = PURCHASABLE_MODEL_PERSPECTIVES.find(candidate => MODEL_PERSPECTIVE_ITEM_IDS[candidate] === item.id);
  if (!mode) return null;
  return <>
    <p className={styles.settingsNote}>{MODEL_PERSPECTIVE_DETAILS[mode].contribution}</p>
    <p className={styles.settingsNote}>“{MODEL_PERSPECTIVE_DETAILS[mode].question}”</p>
    <button type="button" className={`${styles.profileButton} ${!owned ? styles.purchaseButton : ""}`} disabled={busy || disabled}
      onClick={accountRequired ? onRequireAccount : owned ? onOwned : onPurchase}>
      {busy ? "Purchasing…" : accountRequired ? "Create an account" : owned ? "Owned" : <>Buy · <CreditIcon />{item.price} credits</>}
    </button>
  </>;
}

function EarningsLineChart({ events }: { events: ShopCreditEvent[] }) {
  const byDay = new Map<string, number>();
  for (const event of events) {
    const day = event.createdAt.slice(0, 10);
    byDay.set(day, (byDay.get(day) ?? 0) + event.amount);
  }
  const daily = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b));
  const cumulative = daily.reduce<Array<{ day: string; value: number }>>((result, [day, amount]) => [
    ...result,
    { day, value: (result.at(-1)?.value ?? 0) + amount },
  ], []);
  const total = cumulative.at(-1)?.value ?? 0;
  const chartPoints = cumulative.length
    ? [{ x: 18, y: 102 }, ...cumulative.map((point, index) => ({
        x: cumulative.length === 1 ? 342 : 18 + (324 * index) / (cumulative.length - 1),
        y: 102 - (84 * point.value) / Math.max(total, 1),
      }))]
    : [{ x: 18, y: 102 }, { x: 342, y: 102 }];
  const labelDate = (value?: string) => value ? new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "No earnings yet";
  return <div className={styles.earningsChart}>
    <div className={styles.analyticsHeader}><strong>Earnings over time</strong><span>{total} credits earned</span></div>
    <svg viewBox="0 0 360 130" role="img" aria-label={`Cumulative earnings over time: ${total} credits`}>
      <path d="M18 18V102H342" className={styles.chartAxis} />
      <polyline points={chartPoints.map(point => `${point.x},${point.y}`).join(" ")} className={styles.chartLine} />
      {chartPoints.slice(1).map((point, index) => <circle key={`${point.x}-${index}`} cx={point.x} cy={point.y} r="3" className={styles.chartPoint} />)}
    </svg>
    <div className={styles.chartLabels}><span>{labelDate(cumulative[0]?.day)}</span><span>{labelDate(cumulative.at(-1)?.day)}</span></div>
  </div>;
}

function EarningsSourceChart({ events }: { events: ShopCreditEvent[] }) {
  const totals = events.reduce<Record<ShopCreditEvent["source"], number>>((result, event) => {
    result[event.source] += event.amount;
    return result;
  }, { referral: 0, weekly_activity: 0, feedback: 0, subscription: 0 });
  const total = totals.referral + totals.weekly_activity + totals.feedback + totals.subscription;
  const referralPercent = total ? (totals.referral / total) * 100 : 0;
  const weeklyPercent = total ? (totals.weekly_activity / total) * 100 : 0;
  const feedbackPercent = total ? (totals.feedback / total) * 100 : 0;
  const subscriptionPercent = total ? (totals.subscription / total) * 100 : 0;
  return <div className={styles.sourceChart}>
    <strong>Earnings by source</strong>
    <div className={styles.sourceChartBody}>
      <svg viewBox="0 0 42 42" role="img" aria-label={total ? `${totals.referral} credits from friend invites, ${totals.weekly_activity} from weekly activity, ${totals.feedback} from feedback, and ${totals.subscription} from Premium subscriptions` : "No earnings by source yet"}>
        <circle cx="21" cy="21" r="15.9" className={styles.pieBackground} />
        {total > 0 && <>
          <circle cx="21" cy="21" r="15.9" className={styles.pieReferral} strokeDasharray={`${referralPercent} ${100 - referralPercent}`} />
          <circle cx="21" cy="21" r="15.9" className={styles.pieWeekly} strokeDasharray={`${weeklyPercent} ${100 - weeklyPercent}`} strokeDashoffset={-referralPercent} />
          <circle cx="21" cy="21" r="15.9" className={styles.pieFeedback} strokeDasharray={`${feedbackPercent} ${100 - feedbackPercent}`} strokeDashoffset={-(referralPercent + weeklyPercent)} />
          <circle cx="21" cy="21" r="15.9" className={styles.pieSubscription} strokeDasharray={`${subscriptionPercent} ${100 - subscriptionPercent}`} strokeDashoffset={-(referralPercent + weeklyPercent + feedbackPercent)} />
        </>}
      </svg>
      <ul>{(Object.keys(totals) as ShopCreditEvent["source"][]).map(source => <li key={source}><i className={styles[source]} /><span>{SOURCE_LABELS[source]}</span><strong>{totals[source]}</strong></li>)}</ul>
    </div>
  </div>;
}

export default function Shop({ userId, premium, isGuest, customModeOwned, ownedItemIds, request, onRequireAccount, onPurchased }: {
  userId: string | null; premium: boolean; isGuest: boolean; customModeOwned: boolean;
  ownedItemIds: string[];
  request: (path: string, init?: RequestInit) => Promise<Response>;
  onRequireAccount: () => void;
  onPurchased: (itemId: string, balance: number, openSettings?: boolean) => void;
}) {
  const [wallet, setWallet] = useState<ShopWallet | null>(userId ? null : EMPTY_SHOP_WALLET);
  const [earnings, setEarnings] = useState<ShopCreditEvent[]>([]);
  const [error, setError] = useState("");
  const [section, setSection] = useState<"earn" | "shop">("shop");
  const [invite, setInvite] = useState<{ code: string; rewardCredits: number; invitedCount: number; creditsEarned: number } | null>(null);
  const [inviteStatus, setInviteStatus] = useState("");
  const [purchaseStatus, setPurchaseStatus] = useState("");
  const [cosmeticBusy, setCosmeticBusy] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const [feedbackCategory, setFeedbackCategory] = useState("idea");
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [feedbackMayContact, setFeedbackMayContact] = useState(false);
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [feedbackStatus, setFeedbackStatus] = useState("");
  const [feedbackError, setFeedbackError] = useState("");
  const [weeklyActivity, setWeeklyActivity] = useState({ status: isGuest ? "account_required" : "in_progress", daysUsed: 0, requiredDays: 3 });
  const purchaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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
        const history = Array.isArray(payload.earnings) ? payload.earnings.filter((event: ShopCreditEvent) =>
          ["referral", "weekly_activity", "feedback", "subscription"].includes(event.source) && Number.isSafeInteger(event.amount) && event.amount > 0 && typeof event.createdAt === "string") : [];
        if (!controller.signal.aborted) {
          setWallet(payload.wallet); setEarnings(history);
          if (payload.weeklyActivity && Number.isSafeInteger(payload.weeklyActivity.daysUsed)) {
            setWeeklyActivity({
              status: typeof payload.weeklyActivity.status === "string" ? payload.weeklyActivity.status : "in_progress",
              daysUsed: Math.max(0, Math.min(3, payload.weeklyActivity.daysUsed)),
              requiredDays: 3,
            });
          }
        }
      } catch {
        if (!controller.signal.aborted) setError("Your credit balance is temporarily unavailable. Please reopen Rewards to try again.");
      }
    })();
    return () => controller.abort();
  }, [userId, request]);
  useEffect(() => {
    if (!userId || isGuest) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await request("/api/shop/referral", { signal: controller.signal });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Invite unavailable");
        if (!controller.signal.aborted) setInvite(payload);
      } catch (loadError) {
        if (!controller.signal.aborted) setInviteStatus(loadError instanceof Error ? loadError.message : "Invite unavailable");
      }
    })();
    return () => controller.abort();
  }, [userId, isGuest, request]);
  useEffect(() => () => {
    if (purchaseTimerRef.current) clearTimeout(purchaseTimerRef.current);
  }, []);

  function celebratePurchase(itemId: string, balance: number) {
    setCelebrating(true);
    purchaseTimerRef.current = setTimeout(() => {
      setCelebrating(false);
      onPurchased(itemId, balance, false);
    }, 900);
  }

  const inviteLink = invite && typeof window !== "undefined" ? `${window.location.origin}/?ref=${encodeURIComponent(invite.code)}` : "";
  async function copyInvite() {
    if (!inviteLink) return;
    try {
      await navigator.clipboard.writeText(inviteLink);
      setInviteStatus("Invite link copied.");
    } catch { setInviteStatus("Could not copy the link. Select it and copy it manually."); }
  }
  async function shareInvite() {
    if (!inviteLink || !navigator.share) return;
    try { await navigator.share({ title: "Try Merune", text: "Compare answers from multiple AI models with Merune.", url: inviteLink }); }
    catch { /* Closing the native share sheet is not an error. */ }
  }
  async function purchaseItem(itemId: string) {
    if (cosmeticBusy) return;
    setCosmeticBusy(true); setPurchaseStatus("");
    try {
      const response = await request("/api/shop/purchases", { method: "POST", body: JSON.stringify({ itemId }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not complete this purchase.");
      const balance = Number(payload.balance) || 0;
      setWallet({ balance });
      if (payload.status === "owned") onPurchased(itemId, balance, false);
      else celebratePurchase(itemId, balance);
    } catch (purchaseError) { setPurchaseStatus(purchaseError instanceof Error ? purchaseError.message : "Could not complete this purchase."); }
    finally { setCosmeticBusy(false); }
  }
  async function submitFeedback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isGuest) { onRequireAccount(); return; }
    if (feedbackBusy) return;
    setFeedbackBusy(true); setFeedbackError(""); setFeedbackStatus("");
    try {
      const response = await request("/api/feedback", { method: "POST", body: JSON.stringify({
        category: feedbackCategory, message: feedbackMessage, mayContact: feedbackMayContact,
      }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not send your feedback.");
      if (Number.isSafeInteger(payload.balance) && payload.balance >= 0) setWallet({ balance: payload.balance });
      if (payload.rewarded && payload.creditsAwarded > 0) setEarnings(current => [...current, { source: "feedback", amount: payload.creditsAwarded, createdAt: payload.createdAt }]);
      setFeedbackMessage(""); setFeedbackMayContact(false);
      setFeedbackStatus(payload.rewarded ? `Thanks—your feedback was sent and ${payload.creditsAwarded} credits were added.` : "Thanks—your feedback was sent. Your one-time feedback reward was already earned.");
    } catch (submitError) { setFeedbackError(submitError instanceof Error ? submitError.message : "Could not send your feedback."); }
    finally { setFeedbackBusy(false); }
  }
  return <section className={styles.shop} aria-labelledby="rewards-title">
    {celebrating && <div className={styles.purchaseCelebration} role="status" aria-live="polite">
      <span className={styles.shopSrOnly}>Purchase complete.</span>
      <div className={styles.confettiBurst} aria-hidden="true">{Array.from({ length: 12 }, (_, index) => <i key={index} />)}</div>
    </div>}
    <div className={styles.rewardsStickyHeader}>
      <div className={styles.shopHeading}>
        <h3 id="rewards-title" className={styles.settingsSectionLabel}>Rewards</h3>
        <div className={styles.shopBalance} role="status">
          <CreditIcon size={20} />
          <strong>{wallet ? wallet.balance.toLocaleString() : error ? "—" : "…"}</strong> Credits
          {!wallet && !error && <span className={styles.shopSrOnly}>Loading balance</span>}
        </div>
      </div>
      <div className={styles.rewardsTabs} role="tablist" aria-label="Rewards sections">
        {(["shop", "earn"] as const).map((tab, index, tabs) => <button key={tab} type="button" role="tab"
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
    </div>
    {error && <p role="alert" className={styles.authError}>{error}</p>}
    <section id={`${tabId}-earn-panel`} role="tabpanel" aria-labelledby={`${tabId}-earn-tab`} hidden={section !== "earn"} className={styles.shopEarn}>
      <h4 id="earn-title" className={styles.settingsSectionLabel}>Earn credits</h4>
      <div className={styles.earningsAnalytics}>
        <EarningsLineChart events={earnings} />
        <EarningsSourceChart events={earnings} />
      </div>
      <div className={styles.inviteReward}>
        <div className={styles.rewardHeading}><strong>Premium subscription</strong><span>+<CreditIcon />65 credits / month</span></div>
        <p className={styles.settingsNote}>Monthly Premium earns 65 credits after each successful payment. Annual Premium earns the equivalent 780 credits after its annual payment.</p>
      </div>
      <div className={styles.inviteReward}>
        <div className={styles.rewardHeading}><strong>Invite a friend</strong><span>+<CreditIcon />{SHOP_REWARDS[0].credits} credits</span></div>
        <p className={styles.settingsNote}>Earn credits when a friend uses your link to create their Merune account.</p>
        {isGuest ? <button type="button" className={styles.profileButton} onClick={onRequireAccount}>Create an account to invite</button> : invite ? <>
          <div className={styles.inviteLinkRow}>
            <input className={styles.settingsInput} value={inviteLink} readOnly aria-label="Your invite link" onFocus={event => event.currentTarget.select()} />
            <button type="button" className={`${styles.profileButton} ${styles.inviteIconButton}`} onClick={() => void copyInvite()} aria-label="Copy invite link" title="Copy invite link">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="9" y="9" width="11" height="11" rx="2" /><path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3" />
              </svg>
            </button>
            {typeof navigator !== "undefined" && "share" in navigator && <button type="button" className={styles.profileButton} onClick={() => void shareInvite()}>Share</button>}
          </div>
          <p className={styles.settingsNote}>{invite.invitedCount} friend{invite.invitedCount === 1 ? "" : "s"} joined · {invite.creditsEarned} credits earned</p>
        </> : !inviteStatus ? <p className={styles.settingsNote}>Preparing your invite link…</p> : null}
        {inviteStatus && <p className={styles.settingsNote} role="status">{inviteStatus}</p>}
      </div>
      <details className={`${styles.inviteReward} ${styles.feedbackReward}`}>
        <summary className={styles.rewardHeading}><strong>Share feedback</strong><span>{earnings.some(event => event.source === "feedback") ? "Reward earned" : <>+<CreditIcon />{SHOP_REWARDS.find(reward => reward.id === "feedback")!.credits} credits</>}</span></summary>
        <div className={styles.feedbackRewardBody}>
          <p className={styles.settingsNote}>Earn credits for your first valid feedback submission. You can continue sending feedback afterward without another reward.</p>
          <form className={styles.feedbackForm} onSubmit={submitFeedback}>
          <label><span>Type</span><select className={styles.settingsInput} value={feedbackCategory} onChange={event => setFeedbackCategory(event.target.value)}>
            <option value="idea">Feature idea</option><option value="problem">Problem or confusing experience</option><option value="other">Other feedback</option>
          </select></label>
          <label><span>Feedback</span><textarea className={styles.settingsInput} rows={5} minLength={10} maxLength={4000} required value={feedbackMessage}
            onChange={event => setFeedbackMessage(event.target.value)} placeholder="What happened, or what would you like to see?" /></label>
          <div className={styles.feedbackCount}>{feedbackMessage.length.toLocaleString()} / 4,000</div>
          <label className={styles.legalConsent}><input type="checkbox" checked={feedbackMayContact} onChange={event => setFeedbackMayContact(event.target.checked)} />
            <span>I agree to be contacted at my account email about this feedback. This is optional and is not marketing consent.</span></label>
          {feedbackError && <p className={styles.authError} role="alert">{feedbackError}</p>}
          {feedbackStatus && <p className={styles.settingsNote} role="status">{feedbackStatus}</p>}
          <button type={isGuest ? "button" : "submit"} onClick={isGuest ? onRequireAccount : undefined}
            className={`${styles.profileButton} ${styles.purchaseButton}`} disabled={feedbackBusy || (!isGuest && feedbackMessage.trim().length < 10)}>
            {feedbackBusy ? "Sending…" : isGuest ? "Create an account to earn" : "Send feedback"}
          </button>
          </form>
        </div>
      </details>
      <div className={styles.inviteReward}>
        <div className={styles.rewardHeading}><strong>Use Merune on three separate days in a week</strong><span>{weeklyActivity.status === "earned_this_week" || weeklyActivity.status === "awarded" ? "Earned this week" : <>+<CreditIcon />{SHOP_REWARDS.find(reward => reward.id === "weekly")!.credits} credits</>}</span></div>
        <p className={styles.settingsNote}>Ask at least one successful question on three different days during the same Monday–Sunday week. Earn this reward again each week.</p>
        <p className={styles.settingsNote}>{isGuest ? "Create an account to track weekly activity." : weeklyActivity.status === "earned_this_week" || weeklyActivity.status === "awarded" ? "3 of 3 days completed this week" : `${weeklyActivity.daysUsed} of ${weeklyActivity.requiredDays} days completed this week`}</p>
      </div>
    </section>
    <section id={`${tabId}-shop-panel`} role="tabpanel" aria-labelledby={`${tabId}-shop-tab`} hidden={section !== "shop"} className={styles.rewardsShopPanel}>
      <p className={styles.settingsNote}>Performance upgrades expand your Premium workspace and add specialized model viewpoints.</p>
      <div className={styles.shopGrid}>{PERFORMANCE_SHOP_ITEMS.map(item => <article key={item.id} className={styles.shopCard} data-state={item.state}>
        <FeaturePreview item={item} />
        <h4>{item.name}</h4>
        <div className={styles.shopMetaRow}>
          <p className={styles.settingsNote}>{item.category}</p>
          <span className={styles.shopPrice}><CreditIcon />{item.price} credits</span>
        </div>
        {item.id === CUSTOM_MODE_ITEM_ID ? <>
          <p className={styles.settingsNote}>Create one named response mode and add it to each provider’s mode list.</p>
          <button type="button" className={`${styles.profileButton} ${!customModeOwned ? styles.purchaseButton : ""}`} disabled={cosmeticBusy || (!isGuest && !customModeOwned && (!premium || (wallet?.balance ?? 0) < item.price))}
            onClick={() => isGuest ? onRequireAccount() : customModeOwned ? onPurchased(item.id, wallet?.balance ?? 0, true) : void purchaseItem(item.id)}>
            {cosmeticBusy ? "Purchasing…" : isGuest ? "Create an account" : customModeOwned ? "Owned" : <>Buy · <CreditIcon />{item.price} credits</>}
          </button>
        </> : item.category === "Model mode" ? <ModeShopActions item={item} owned={ownedItemIds.includes(item.id)} busy={cosmeticBusy}
          disabled={!isGuest && !ownedItemIds.includes(item.id) && (!premium || (wallet?.balance ?? 0) < item.price)} accountRequired={isGuest}
          onRequireAccount={onRequireAccount} onOwned={() => onPurchased(item.id, wallet?.balance ?? 0, true)} onPurchase={() => void purchaseItem(item.id)} />
          : item.category === "Workspace" || item.category === "Routing" ? <>
            <p className={styles.settingsNote}>{item.id === "unlimited-chats" ? "Remove the 25-chat Premium limit while your subscription is active."
              : item.id === "unlimited-projects" ? "Remove the 5-project Premium limit while your subscription is active."
              : "Choose an appropriate available model version for each selected provider based on the current question and measured reliability. Your selected providers stay unchanged."}</p>
            <button type="button" className={`${styles.profileButton} ${!ownedItemIds.includes(item.id) ? styles.purchaseButton : ""}`}
              disabled={cosmeticBusy || (!isGuest && !ownedItemIds.includes(item.id) && (!premium || (wallet?.balance ?? 0) < item.price))}
              onClick={() => isGuest ? onRequireAccount() : ownedItemIds.includes(item.id) ? onPurchased(item.id, wallet?.balance ?? 0) : void purchaseItem(item.id)}>
              {cosmeticBusy ? "Purchasing…" : isGuest ? "Create an account" : ownedItemIds.includes(item.id) ? "Owned" : <>Buy · <CreditIcon />{item.price} credits</>}
            </button>
          </> : null}
      </article>)}</div>
      {purchaseStatus && <p className={styles.authError} role="alert">{purchaseStatus}</p>}
    </section>
  </section>;
}
