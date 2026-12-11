"use client";

import {
  PROVIDER_EXCHANGE_RATE_AS_OF,
  PROVIDER_PRICING_AS_OF,
  PROVIDER_SUBSCRIPTIONS,
  PROVIDER_SUBSCRIPTIONS_TOTAL_CAD,
  USD_TO_CAD_COMPARISON_RATE,
} from "@/lib/subscription-comparison";
import styles from "../page.module.css";

type UsagePoint = { date: string; count: number };

function UsageChart({ history, periodStart }: { history: UsagePoint[]; periodStart: string }) {
  const today = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
  const parsedStart = new Date(periodStart);
  const firstDay = Number.isNaN(parsedStart.getTime())
    ? new Date(today.getTime() - 29 * 86400000)
    : new Date(`${parsedStart.toISOString().slice(0, 10)}T00:00:00Z`);
  const days = Math.max(1, Math.min(31, Math.round((today.getTime() - firstDay.getTime()) / 86400000) + 1));
  const counts = new Map(history.map(point => [point.date, point.count]));
  const points = Array.from({ length: days }, (_, index) => {
    const date = new Date(firstDay);
    date.setUTCDate(date.getUTCDate() + index);
    const key = date.toISOString().slice(0, 10);
    return { date: key, count: counts.get(key) ?? 0 };
  });
  const max = Math.max(1, ...points.map(point => point.count));
  const coordinates = points.map((point, index) => ({
    x: points.length === 1 ? 180 : 18 + (324 * index) / (points.length - 1),
    y: 102 - (80 * point.count) / max,
  }));
  const formatDate = (value: string) => new Date(`${value}T12:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
  return <div className={styles.accountUsageChart}>
    <svg viewBox="0 0 360 120" role="img" aria-label={`Questions asked by day. Highest daily total: ${max}.`}>
      <path d="M18 18V102H342" className={styles.chartAxis} />
      <polyline points={coordinates.map(point => `${point.x},${point.y}`).join(" ")} className={styles.chartLine} />
      {coordinates.map((point, index) => <circle key={points[index].date} cx={point.x} cy={point.y} r="3" className={styles.chartPoint}><title>{formatDate(points[index].date)}: {points[index].count}</title></circle>)}
    </svg>
    <div className={styles.chartLabels}><span>{formatDate(points[0].date)}</span><span>{formatDate(points.at(-1)!.date)}</span></div>
  </div>;
}

export default function AccountUsage({ periodStart, questionsAsked, history, historyAvailable, currentStreak, longestStreak }: {
  periodStart: string;
  questionsAsked: number | null;
  history: UsagePoint[];
  historyAvailable: boolean;
  currentStreak: number | null;
  longestStreak: number | null;
}) {
  return <section className={styles.accountAnalytics} aria-labelledby="account-usage-title">
    <div className={styles.accountAnalyticsHeading}>
      <div><h3 id="account-usage-title" className={styles.settingsSectionLabel}>Usage</h3><p className={styles.settingsNote}>Questions asked during your current billing period.</p></div>
      <strong>{questionsAsked ?? "—"}<span> questions</span></strong>
    </div>
    {historyAvailable ? <UsageChart history={history} periodStart={periodStart} /> : <p className={styles.settingsNote}>Usage history is temporarily unavailable.</p>}
    <div className={styles.streakMetrics} aria-label="Usage streaks">
      <div><span>Current streak</span><strong>{currentStreak ?? "—"}<small> days</small></strong><p>Consecutive days used</p></div>
      <div><span>Longest streak</span><strong>{longestStreak ?? "—"}<small> days</small></strong><p>Personal best so far</p></div>
    </div>
    <div className={styles.spendComparison}>
      <div className={styles.comparisonHeadline}><span>Three separate AI subscriptions</span><strong>C${PROVIDER_SUBSCRIPTIONS_TOTAL_CAD.toFixed(2)} / month</strong></div>
      <ul>{PROVIDER_SUBSCRIPTIONS.map(subscription => <li key={subscription.name}>
        <a href={subscription.url} target="_blank" rel="noreferrer">{subscription.name}</a>
        <span>C${subscription.monthlyCad.toFixed(2)}</span>
      </li>)}</ul>
      <div className={styles.meruneComparison}><span>Merune Premium monthly</span><strong>C$6.90 / month</strong></div>
      <p className={styles.settingsNote}>Provider prices are converted from USD at US$1 = C${USD_TO_CAD_COMPARISON_RATE.toFixed(4)}, the Bank of Canada daily rate for {PROVIDER_EXCHANGE_RATE_AS_OF}. Listed prices are as of {PROVIDER_PRICING_AS_OF} and exclude tax. Actual card charges may differ.</p>
      <p className={styles.settingsNote}>Regional pricing, features, and usage limits differ. Merune does not replace every provider-specific subscription feature.</p>
    </div>
  </section>;
}
