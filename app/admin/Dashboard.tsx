"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import styles from "./dashboard.module.css";

type Totals = Record<string, number | null>;
type Row = Record<string, string | number | null>;
type Data = {
  business: { registered: number; guests: number; signups: number; subscribers: number; active: number; comparisons: number;
    payments: Row[] | null; expenses: Row[] | null; allocations: Row[] | null; collections: Row[] | null };
  details: Row[]; live: boolean;
  settings: { revision: number; paused: boolean; message: string; buffer_pct: number; daily_quota: number;
    free_daily_micros: number; premium_daily_micros: number; free_daily_enabled: boolean; premium_daily_enabled: boolean;
    free_monthly_micros: number; premium_monthly_micros: number; free_monthly_enabled: boolean; premium_monthly_enabled: boolean;
    budgets: Record<string, number[]>; disabled: string[]; low_cost: boolean; rates: Record<string, Row> };
  series: { bucket: string; spend: number; calls: number; users: number }[];
  metrics: Totals | null; previousMetrics: Totals | null;
  hour: Totals; daily: Totals; monthly: Totals; period: Totals; previous: Totals;
  rows: Row[]; audit: Row[]; pricing: Record<string, Record<string, Row>>;
  rates: { rate: number; date: string; fallback: boolean }; time: string;
};
const sections = ["Overview", "Live Activity", "API Usage & Costs", "Financials", "Users", "Analytics & Retention", "Models & Providers",
  "Subscriptions & Payments", "Credit Economy", "Feedback", "Alerts", "Settings", "Audit Log"];
const day = 86400000;
const windows = ["Hourly", "Daily", "Monthly", "Per comparison"];
const moneyFields = ["estimated", "reserved", "actual", "exposure", "Exposure per completed question"];
const rateFields = ["inputMicrosPerMillion", "outputMicrosPerMillion", "cachedInputMicrosPerMillion",
  "cacheWriteInputMicrosPerMillion", "maxImageTokens", "maxReasoningTokens", "maxExtraMicros"];
const columns = ["created_at", "request_id", "tier", "provider", "model", "attempt", "status", "category",
  "input_tokens", "output_tokens", "cached_tokens", "reasoning_tokens", "latency_ms", "reserved", "cost", "actual"];

async function request(url: string, body?: object) {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("Sign in again from Account.");
  const response = await fetch(url, {
    cache: "no-store", headers: { authorization: "Bearer " + data.session.access_token, "Content-Type": "application/json" },
    ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new Error(response.status === 403 ? "Access denied or password incorrect." :
    response.status === 409 ? "The record changed. Refresh and review it again." : "Check the settings and database connection.");
  return response;
}

function exportCsv(rows: Row[], fields: string[]) {
  const cell = (value: unknown) => {
    const text = String(value ?? "");
    return '"' + (/^[\s]*[=+@-]/.test(text) ? "'" : "") + text.replaceAll('"', '""') + '"';
  };
  const csv = [fields.join(","), ...rows.map(row => fields.map(field => cell(row[field])).join(","))].join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  link.download = "merune-usage-usd-micros.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function rangeDates(range: string, start: string, end: string) {
  const today = Date.parse(new Date().toISOString().slice(0, 10));
  const to = range === "Yesterday" ? today : range === "Custom" ? Date.parse(end) + day : today + day;
  const from = range === "Custom" ? Date.parse(start) : range === "All Time" ? 0 :
    range === "YTD" ? Date.UTC(new Date().getUTCFullYear(), 0, 1) : to - (parseInt(range) || 1) * day;
  return { from, to };
}

export default function Dashboard() {
  const [data, setData] = useState<Data>();
  const [section, setSection] = useState(sections[0]);
  const [collapsed, setCollapsed] = useState(false);
  const [cad, setCad] = useState(false);
  const [range, setRange] = useState("Today");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [page, setPage] = useState(0);
  const [query, setQuery] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [interval, setIntervalSeconds] = useState(0);
  const [error, setError] = useState("");
  const [change, setChange] = useState<Record<string, unknown>>();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [scope, setScope] = useState("global");
  const [sort, setSort] = useState("created_at");
  const [ascending, setAscending] = useState(false);
  const [filter, setFilter] = useState("");
  const [theme, setTheme] = useState("dark");
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (localStorage.getItem("consensus-ai-theme") === "light") setTheme("light");
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    let live = true;
    const { from, to } = rangeDates(range, start, end);
    if (!Number.isFinite(from) || !Number.isFinite(to)) return;
    const get = async () => {
      try {
        const response = await request("/api/admin?" + new URLSearchParams({
          from: String(from), to: String(to), page: String(page), q: query, view: section,
        }));
        const result = await response.json();
        if (live) { setData(result); setError(""); }
      } catch (e) {
        if (live) { setError((e as Error).message); setData(undefined); }
      }
    };
    void get();
    const timer = interval ? window.setInterval(get, interval * 1000) : undefined;
    return () => { live = false; clearInterval(timer); };
  }, [range, start, end, page, query, refresh, interval, section]);

  const reload = () => setRefresh(n => n + 1);
  const money = (value: number | null) => value == null ? "N/A" :
    (cad ? "C$" : "US$") + (value / 1e6 * (cad ? data!.rates.rate : 1)).toFixed(4);
  if (!data) return <main className={styles.shell} data-theme={theme}>
    <section>{error || "Loading founder data…"} <Link href="/?settings=account">Account</Link></section>
  </main>;
  const { settings: cfg, period, previous, monthly } = data;
  function review(value: Record<string, unknown>) {
    setRevision(cfg.revision);
    setChange(value);
  }
  const chart = [data.hour, data.daily, monthly];
  const usage = cfg.budgets.global.slice(0, 3).map((limit, index) => (chart[index].exposure ?? 0) / limit);
  const alerts = usage.map((ratio, index) => ({ ratio, label: windows[index] })).filter(item => item.ratio >= .5);
  const rows = data.rows.filter(row => !filter || (row.status ?? "pending") === filter).sort((a, b) => {
    const left = a[sort], right = b[sort];
    return (ascending ? 1 : -1) * (typeof left === "number" && typeof right === "number" ? left - right :
      String(left).localeCompare(String(right)));
  });
  const pricing = new Map(Object.entries(data.pricing).flatMap(([provider, entries]) =>
    Object.entries(entries).map(([model, price]) => [provider + ":" + model, price] as const)));
  for (const [key, rate] of Object.entries(cfg.rates)) pricing.set(key, rate);
  const models = Array.from(pricing, ([key, price]) => ({
    provider: key.split(":")[0], model: key.slice(key.indexOf(":") + 1), price,
  }));
  const options = ["guest", "free", "premium", "GPT", "Gemini", "Claude", "consensus", "perspective", "uploads",
    ...models.map(item => "model:" + item.model)];
  return <main className={styles.shell} data-theme={theme}>
    <aside>
      <Link href="/?settings=account">Merune</Link>
      <button aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>{collapsed ? "Show menu" : "Hide menu"}</button>
      {!collapsed && <nav>{sections.map(name => <button key={name} aria-current={section === name ? "page" : undefined}
        onClick={() => { setSection(name); setPage(0); setQuery(""); }}>{name}</button>)}</nav>}
    </aside>
    <section>
      <header><h1>{section}</h1><button onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? "Light" : "Dark"}</button></header>
      <div className={styles.toolbar}>
        <select aria-label="Date range" value={range} onChange={event => { setRange(event.target.value); setPage(0); }}>
          {["Today", "Yesterday", "7D", "30D", "90D", "YTD", "All Time", "Custom"].map(item => <option key={item}>{item}</option>)}
        </select>
        {range === "Custom" && <><input type="date" aria-label="From" value={start} onChange={e => setStart(e.target.value)} />
          <input type="date" aria-label="To" value={end} onChange={e => setEnd(e.target.value)} /></>}
        <button onClick={() => setCad(!cad)}>{cad ? "CAD" : "USD"}</button>
        <button onClick={reload}>Refresh</button>
        <select aria-label="Automatic refresh" value={interval} onChange={e => setIntervalSeconds(Number(e.target.value))}>
          <option value="0">Manual</option><option value="15">15 seconds</option><option value="60">1 minute</option>
        </select>
      </div>
      <p>Updated {new Date(data.time).toLocaleString()} · UTC budget windows{cad && ` · Bank of Canada ${data.rates.date} · 1 USD = ${data.rates.rate} CAD${data.rates.fallback ? " (fallback)" : ""}`}</p>
      {error && <p role="alert">{error}</p>}
      {(section === "Overview" || section === "API Usage & Costs") && <article>
        <header><h2>AI service · {cfg.paused ? "Paused" : "Enabled"}</h2>
          <button className={cfg.paused ? styles.resume : styles.stop} onClick={() => review({ paused: !cfg.paused })}>
            {cfg.paused ? "Resume services" : "Emergency shutdown"}
          </button></header>
        <p>{cfg.message}</p>
        <div className={styles.grid}>
          {usage.map((ratio, index) => <div key={index}>
            <h3>{windows[index]} exposure</h3>
            <strong>{money(chart[index].exposure)}</strong> / {money(cfg.budgets.global[index])}
            <progress max={1} value={ratio} aria-label={windows[index]} />
            <p>{money(Math.max(0, cfg.budgets.global[index] - (chart[index].exposure ?? 0)))} remaining · {(ratio * 100).toFixed(1)}%</p>
          </div>)}
        </div>
        <p>Exposure includes estimated charges, reconciled costs and unresolved reservations. Limits reset at the next UTC hour, day or month.</p>
        <p>{cfg.disabled.length ? "Disabled · " + cfg.disabled.join(", ") : "All scopes enabled"} · {monthly.active} recent in-flight calls</p>
        <button onClick={() => setSection("Settings")}>Manage controls</button>
      </article>}
      {(section === "Overview" || section === "Alerts") && <article>
        <h2>Alerts</h2>
        {alerts.map(({ label, ratio }) => <p role="alert" key={label}>{label} · {ratio >= 1 ? "Blocked" : ratio >= .9 ? "Critical" : ratio >= .75 ? "Warning" : "Notice"} · {(ratio * 100).toFixed(1)}%</p>)}
        <p>{monthly.uncertain} unresolved calls this month · {monthly.overruns} above reservation</p>
        {!alerts.length && !monthly.uncertain && !monthly.overruns && <p>No current budget alerts.</p>}
      </article>}
      {section === "API Usage & Costs" && <article>
        <h2>Question and provider usage</h2>
        <p>Each completed submission counts once, including a list of questions. Exposure includes unresolved reservations. Cache totals include only reported tokens.</p>
        {!data.metrics && <p>Apply the founder usage metrics migration to enable this report.</p>}
      </article>}
      {(section === "Overview" || section === "API Usage & Costs") && <div className={styles.grid}>
        {Object.entries(section === "API Usage & Costs" ? { ...data.metrics, ...period } : period).map(([key, value]) => <article key={key}>
          <h3>{key}</h3><strong>{moneyFields.includes(key) ? money(value) : value ?? "N/A"}</strong>
          <p>{(previous[key] ?? data.previousMetrics?.[key]) && value !== null && range !== "All Time" ? ((value / (previous[key] ?? data.previousMetrics?.[key])! - 1) * 100).toFixed(1) + "% vs prior period" : "N/A"}</p>
        </article>)}
      </div>}
      {["Overview", "Live Activity", "API Usage & Costs"].includes(section) && <article>
        <h2>API exposure over time</h2>
        <div className={styles.chart}>
          {data.series.map(point => {
            const label = point.bucket + " · " + money(point.spend) + " · " + point.calls + " calls · " + point.users + " users";
            return <button key={point.bucket} aria-label={label} title={label}
              style={{ height: Math.max(2, 100 * point.spend / Math.max(1, ...data.series.map(item => item.spend))) + "%" }} />;
          })}
        </div>
        <p>{data.series.length ? "Hover over a bar for the UTC interval, spend, calls and active users." : "No activity in this period."}</p>
      </article>}
      {section === "Overview" && <div className={styles.grid}>
        {Object.entries(data.business).filter(([, value]) => typeof value === "number").map(([name, value]) =>
          <article key={name}><h3>{name}</h3><strong>{String(value)}</strong></article>)}
      </div>}
      {section === "Analytics & Retention" && <article>
        <h2>Weekly cohorts · first successful request</h2>
        <p>D1, D7 and D30 are percentages returning on the exact day. Each rate includes only users with a complete observation window. Weeks start on Monday in UTC.</p>
        <Report rows={data.details} />
        <h2>Campaign link</h2>
        <p>Generate a link with UTM parameters. Merune currently does not collect campaign attribution.</p>
        <form onSubmit={event => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          const url = new URL("https://www.askmerune.com/");
          for (const key of ["utm_source","utm_medium","utm_campaign"]) url.searchParams.set(key, String(values.get(key)));
          event.currentTarget.querySelector("output")!.textContent = url.toString();
        }}>
          {["utm_source","utm_medium","utm_campaign"].map(key => <label key={key}>{key}<input name={key} required maxLength={80} /></label>)}
          <button>Generate link</button><output />
        </form>
      </article>}
      {["Credit Economy", "Feedback"].includes(section) && <article>
        {section === "Credit Economy" && <p>Reward credits and historical request credits are separate. See API Usage & Costs for provider spending.</p>}
        <Report rows={data.details} />
        <button disabled={!page} onClick={() => setPage(page - 1)}>Previous</button> {page + 1}
        <button disabled={data.details.length < 50} onClick={() => setPage(page + 1)}>Next</button>
      </article>}
      {["Financials", "Subscriptions & Payments", "Users"].includes(section) && <article>
        {section === "Users" ? <form onSubmit={event => {
          event.preventDefault(); setQuery(String(new FormData(event.currentTarget).get("id"))); setPage(0);
        }}><input name="id" aria-label="User ID prefix" placeholder="User ID prefix" /><button>Search</button></form> :
          <><h2>{data.live ? "Live" : "Test"} Stripe events</h2>
            <p>Recorded collections in original currency, including tax. Amounts are in cents. Missing pre-migration history and processing fees are unavailable.</p>
            <Report rows={data.business.payments ?? []} /></>}
        {section === "Financials" && <>
          <h2>Current month · recorded collections</h2>
          <Report rows={data.business.collections ?? []} />
          <h2>Current month · allocated expenses</h2>
          <p>Annual expenses are divided across 12 months with leftover cents assigned to the earliest months. Monthly entries repeat until their end date.</p>
          <Report rows={data.business.allocations ?? []} />
          <h2>Expenses · transaction dates</h2>
          <Report rows={data.business.expenses ?? []} />
          <form onSubmit={event => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            setChange({ expense: { ...Object.fromEntries(form), amount: Number(form.get("amount")), id: crypto.randomUUID() } });
          }}>
            <label>Description<input name="description" required maxLength={500} /></label>
            <label>Category<input name="category" required maxLength={100} /></label>
            <label>Amount in cents<input type="number" name="amount" required min="1" /></label>
            <label>Currency<select name="currency"><option>USD</option><option>CAD</option></select></label>
            <label>Transaction date<input type="date" name="incurred" required /></label>
            <label>Frequency<select name="frequency"><option>once</option><option>monthly</option><option>annual</option></select></label>
            <label>End date<input type="date" name="ends" /></label>
            <label>Notes<input name="notes" maxLength={500} /></label>
            <button>Review expense</button>
          </form>
        </>}
        {section === "Users" && <p>To restrict API access, add user:UUID to disabled scopes in Settings. Spend is exposure in USD microdollars.</p>}
        {section === "Users" && <form onSubmit={event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          review({ adjustment: { user: form.get("user"), action: form.get("action"), delta: Number(form.get("delta")), reference: crypto.randomUUID() } });
        }}>
          <label>User ID<input name="user" required /></label>
          <label>Action<select name="action"><option value="reward">Adjust reward credits</option>
          </select></label>
          <label>Change (negative to revoke)<input type="number" name="delta" defaultValue="0" min="-10000" max="10000" required /></label>
          <button>Review adjustment</button>
        </form>}
        <Report rows={data.details} />
        {section === "Financials" && <button onClick={() => exportCsv(data.details, ["description","category","amount","currency","incurred","frequency","ends"])}>Export expense page</button>}
        <button disabled={!page} onClick={() => setPage(page - 1)}>Previous</button> {page + 1}
        <button disabled={data.details.length < 50} onClick={() => setPage(page + 1)}>Next</button>
      </article>}
      {section === "Settings" && <article>
        <h2>API cost per account</h2>
        <p>Each model call uses the account’s budget at its token rates. Daily budgets reset at midnight UTC. Monthly budgets reset with the account’s billing period.</p>
        <form key={cfg.revision} onSubmit={event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const limits: Record<string, number | boolean> = {};
          for (const plan of ["free", "premium"]) {
            for (const period of ["daily", "monthly"]) {
              const key = plan + "_" + period;
              limits[key + "_enabled"] = form.has(key + "_enabled");
              limits[key + "_micros"] = Math.round(Number(form.get(key + "_usd")) * 1e6);
            }
          }
          review(limits);
        }}>
          <div className={styles.grid}>
            {(["free", "premium"] as const).map(plan => <fieldset key={plan}>
              <legend>{plan === "free" ? "Free and guests" : "Premium"}</legend>
              {(["daily", "monthly"] as const).map(period => {
                const key = `${plan}_${period}` as const;
                return <div key={key}>
                  <label><input type="checkbox" name={key + "_enabled"} defaultChecked={cfg[`${key}_enabled`]} /> Enable {period} cap</label>
                  <label>{period === "daily" ? "Daily" : "Monthly"} budget (USD)
                    <input name={key + "_usd"} type="number" min="0.000001" max="1000" step="0.000001" required
                      defaultValue={cfg[`${key}_micros`] / 1e6} />
                  </label>
                </div>;
              })}
            </fieldset>)}
          </div>
          <button>Review account budgets</button>
        </form>
        <h2>Spending controls</h2>
        <form key={cfg.revision} onSubmit={event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          review({ message: form.get("message"), daily_quota: Number(form.get("quota")), buffer_pct: Number(form.get("buffer")),
            low_cost: form.has("economy"),
            disabled: [...form.getAll("disabled"), ...String(form.get("restricted")).split(/\s+/).filter(Boolean)] });
        }}>
          <label>Service message<input name="message" required maxLength={240} defaultValue={cfg.message} /></label>
          <label>Daily safety limit per account (including failed attempts)<input name="quota" type="number" min="1" max="100000" defaultValue={cfg.daily_quota} /></label>
          <label>Safety buffer (%)<input name="buffer" type="number" min="0" max="100" defaultValue={cfg.buffer_pct} /></label>
          <h3>Disable access</h3>
          <label>Additional restrictions · user:UUID or model:ID, separated by spaces
            <input name="restricted" defaultValue={cfg.disabled.filter(key => !options.includes(key)).join(" ")} />
          </label>
          <label><input type="checkbox" name="economy" defaultChecked={cfg.low_cost} /> Only admit models marked economy</label>
          <div className={styles.grid}>{options.map(key => <label key={key}><input type="checkbox" name="disabled" value={key} defaultChecked={cfg.disabled.includes(key)} /> {key}</label>)}</div>
          <button>Review changes</button>
        </form>
        <h2>Budget by scope</h2>
        <form key={scope + cfg.revision} onSubmit={event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          review({ budgets: { [scope]: windows.map(label => Number(form.get(label))) } });
        }}>
          <label>Scope<input list="scopes" value={scope} onChange={event => setScope(event.target.value)} required /></label>
          <datalist id="scopes">{["global", ...options, ...Object.keys(cfg.budgets)].map((key, i) => <option key={i}>{key}</option>)}</datalist>
          <p>Use user:UUID for individual limits. Amounts are integer USD microdollars. 1 USD = 1,000,000.</p>
          {windows.map((label, index) => <label key={label}>{label}<input required type="number" name={label} min="1" defaultValue={(cfg.budgets[scope] ?? cfg.budgets.global)[index]} /></label>)}
          <button>Review budget</button>
        </form>
      </article>}
      {section === "Models & Providers" && <article>
        <h2>Observed performance</h2>
        <p>Average exposure in USD microdollars. Latency measures the full call.</p>
        <Report rows={data.details} />
        <h2>Configured pricing</h2>
        {models.map(({ provider, model, price }) => <details key={provider + model}>
          <summary>{provider} · {model} · {cfg.disabled.includes(provider) || cfg.disabled.includes("model:" + model) ? "Disabled" : "Enabled"}</summary>
          <pre>{JSON.stringify(price, null, 2)}</pre>
        </details>)}
        {!models.length && <p>Pricing unavailable. Paid calls are blocked.</p>}
        <h2>Set verified pricing</h2>
        <form onSubmit={event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const name = form.get("provider") + ":" + form.get("model");
          const price = Object.fromEntries(rateFields.map(field => [field, Number(form.get(field))]));
          review({ rates: { [name]: { ...price, economy: form.has("economy"), source: form.get("source"), verifiedAt: form.get("verified") } } });
        }}>
          <label>Provider<select name="provider"><option>GPT</option><option>Claude</option><option>Gemini</option></select></label>
          <label>Exact model ID<input name="model" required /></label>
          <label>Official pricing source<input name="source" type="url" required /></label>
          <label>Verified on<input name="verified" type="date" required /></label>
          <p>Use USD microdollars per million tokens. Enter verified upper bounds for images, separate reasoning tokens and extra fees.</p>
          {rateFields.map(field => <label key={field}>{field}<input type="number" name={field} required min="0" /></label>)}
          <label>Economy model<input name="economy" type="checkbox" /></label>
          <button>Review pricing</button>
        </form>
      </article>}
      {["Live Activity", "API Usage & Costs", "Audit Log"].includes(section) && <article>
        <header><h2>{section === "Audit Log" ? "Administrative changes" : "Provider calls"}</h2>
          {section !== "Audit Log" && <button onClick={() => exportCsv(rows, columns)}>Export page · USD micros</button>}
        </header>
        {section === "Audit Log" ? data.audit.map(item => <details key={item.id}>
          <summary>{item.created_at} · {item.action} · {item.reason}</summary><pre>{JSON.stringify(item, null, 2)}</pre>
        </details>) : <>
          <form onSubmit={event => { event.preventDefault(); setQuery(String(new FormData(event.currentTarget).get("query"))); setPage(0); }}>
            <input name="query" aria-label="Search model or request ID" placeholder="Model or request ID" />
            <button>Search</button>
            <select aria-label="Filter this page" value={filter} onChange={event => setFilter(event.target.value)}>
              <option value="">All statuses</option>{["success", "failed", "cancelled", "pending"].map(key => <option key={key}>{key}</option>)}
            </select>
          </form>
          <div className={styles.scroll}><table><thead><tr>{columns.map(field => <th key={field}>
            <button onClick={() => { setAscending(sort === field && !ascending); setSort(field); }}>{field}</button>
          </th>)}<th>Details</th></tr></thead><tbody>
            {rows.map(row => <tr key={row.id}>{columns.map(field => <td key={field}>{["reserved", "cost", "actual"].includes(field)
              ? money(row[field] as number | null) : row[field] ?? "N/A"}</td>)}
              <td><details><summary>Pricing</summary><pre>{JSON.stringify(row.pricing, null, 2)}</pre></details>
                {row.actual == null && <button onClick={() => {
                  const value = window.prompt("Verified charge in USD microdollars");
                  if (value && /^\d+$/.test(value)) setChange({ reconcile: { id: row.id, cost: Number(value) } });
                }}>Reconcile</button>}</td></tr>)}
          </tbody></table></div>
          {!rows.length && <p>No matching calls.</p>}
        </>}
        <button disabled={!page} onClick={() => setPage(page - 1)}>Previous</button> {page + 1} <button disabled={(section === "Audit Log" ? data.audit : data.rows).length < 50} onClick={() => setPage(page + 1)}>Next</button>
      </article>}
      {change && <dialog open className={styles.confirm}>
        <h2>Confirm administrative change</h2><pre>{JSON.stringify(change, null, 2)}</pre>
        <form onSubmit={async event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          setBusy(true);
          try {
            await request("/api/admin", { revision, confirmed: true, reason: form.get("reason"),
              password: form.get("password"), ...(change.reconcile || change.expense || change.adjustment ? change : { change }) });
            setChange(undefined); reload();
          } catch (e) { setError((e as Error).message); }
          finally { setBusy(false); }
        }}>
          <label>Reason<input name="reason" required minLength={3} maxLength={300} /></label>
          <label>Confirm password<input name="password" type="password" autoComplete="current-password" required /></label>
          {error && <p role="alert">{error}</p>}
          <button type="button" disabled={busy} onClick={() => setChange(undefined)}>Cancel</button>
          <button disabled={busy}>Confirm</button>
        </form>
      </dialog>}
    </section>
  </main>;
}

function Report({ rows }: { rows: Row[] }) {
  if (!rows.length) return <p>N/A</p>;
  const keys = Object.keys(rows[0]);
  return <div className={styles.scroll}><table>
    <thead><tr>{keys.map(key => <th key={key}>{key}</th>)}</tr></thead>
    <tbody>{rows.map((row, index) => <tr key={index}>{keys.map(key =>
      <td key={key}>{row[key] ?? "N/A"}</td>)}</tr>)}</tbody>
  </table></div>;
}
