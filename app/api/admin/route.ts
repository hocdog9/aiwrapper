import { NextRequest, NextResponse } from "next/server";
import { founder, validateControls, verifyPassword } from "@/lib/server/founder";
import { modelPricing } from "@/lib/server/model-pricing";
import { getWeeklyUsdCadRate } from "@/lib/server/exchange-rate";

const denied = () => new Response(null, { status: 403 });
const invalid = () => new Response(null, { status: 400 });
const day = 86400000;

export async function GET(request: NextRequest) {
  const context = await founder(request);
  if (!context) return denied();
  const { db } = context;
  const params = request.nextUrl.searchParams;
  const now = new Date();
  const today = Date.parse(now.toISOString().slice(0, 10));
  const month = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const from = Number(params.get("from") ?? today);
  const to = Number(params.get("to") ?? now.getTime());
  const page = Number(params.get("page") ?? 0);
  if (![from, to, page].every(Number.isSafeInteger) || from < 0 || to <= from || to > today + day ||
      page < 0 || page > 100000) return invalid();
  const iso = (n: number) => new Date(n).toISOString();
  const totals = (start: number, end = now.getTime()) =>
    db.rpc("founder_totals", { p_start: iso(start), p_end: iso(end) });
  const search = params.get("q")?.trim() ?? "";
  if (!/^[a-zA-Z0-9._:/-]{0,160}$/.test(search)) return invalid();
  let ledger = db.from("founder_ledger").select("id,created_at,request_id,tier,provider,model,feature,attempt,reserved,cost,actual,status,latency_ms,category,input_tokens,output_tokens,cached_tokens,reasoning_tokens,pricing")
    .gte("created_at", iso(from)).lt("created_at", iso(to));
  if (search) ledger = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(search)
    ? ledger.eq("request_id", search) : ledger.ilike("model", "%" + search + "%");
  const live = /^(sk|rk)_live_/.test(process.env.BILLING_SECRET_KEY ?? "");
  const [settings, hour, daily, monthly, period, previous, rows, audit, rates, series, business, details, metrics, previousMetrics] = await Promise.all([
    db.from("founder_settings").select("*").single(),
    totals(Math.floor(now.getTime() / 3600000) * 3600000), totals(today), totals(month),
    totals(from, to), totals(from - (to - from), from),
    ledger.order("created_at", { ascending: false }).range(page * 50, page * 50 + 49),
    db.from("founder_audit").select("*").order("id", { ascending: false }).range(page * 50, page * 50 + 49),
    getWeeklyUsdCadRate(),
    db.rpc("founder_series", { p_start: iso(from), p_end: iso(to) }),
    db.rpc("founder_business", { p_start: iso(from), p_end: iso(to), p_live: live }),
    params.get("view") === "Users" ? db.rpc("founder_users", { p_query: search, p_offset: page * 50 }) :
      params.get("view") === "Credit Economy" ? db.from("founder_credit_entries").select("created_at,kind,delta,user_id")
        .gte("created_at",iso(from)).lt("created_at",iso(to)).order("created_at", { ascending: false }).range(page * 50,page * 50 + 49) :
      params.get("view") === "Feedback" ? db.from("product_feedback").select("created_at,category,message,status,id")
        .gte("created_at",iso(from)).lt("created_at",iso(to)).order("created_at", { ascending: false }).range(page * 50,page * 50 + 49) :
      params.get("view") === "Models & Providers" ? db.rpc("founder_performance", { p_start: iso(from), p_end: iso(to) }) :
      params.get("view") === "Analytics & Retention" ? db.rpc("founder_retention", { p_start: iso(from), p_end: iso(to) }) :
      params.get("view") === "Financials" ? db.from("founder_expenses").select("description,category,amount,currency,incurred,frequency,ends,notes")
        .order("incurred", { ascending: false }).range(page * 50, page * 50 + 49) :
      params.get("view") === "Subscriptions & Payments" ? db.from("founder_payments").select("created_at,kind,amount,currency,tax,discount,customer,reference")
        .eq("live", live).gte("created_at",iso(from)).lt("created_at",iso(to)).order("created_at", { ascending: false }).range(page * 50,page * 50 + 49) :
      Promise.resolve({ data: [], error: null }),
    db.rpc("founder_usage_metrics", { p_start: iso(from), p_end: iso(to) }),
    db.rpc("founder_usage_metrics", { p_start: iso(from - (to - from)), p_end: iso(from) }),
  ]);
  if ([settings, hour, daily, monthly, period, previous, rows, audit, series, business, details].some(item => item.error)) {
    return new Response(null, { status: 503 });
  }
  if ([metrics, previousMetrics].some(item => item.error && item.error.code !== "PGRST202")) {
    return new Response(null, { status: 503 });
  }
  return NextResponse.json({
    metrics: metrics.data, previousMetrics: previousMetrics.data,
    business: business.data, details: details.data, live,
    settings: settings.data, hour: hour.data, daily: daily.data, monthly: monthly.data, period: period.data,
    previous: previous.data, rows: rows.data, audit: audit.data, rates, pricing: modelPricing(), series: series.data, time: now.toISOString(),
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  const context = await founder(request);
  if (!context) return denied();
  const body = await request.json().catch(() => null);
  if (!body || body.confirmed !== true || typeof body.reason !== "string" || body.reason.trim().length < 3 ||
      body.reason.length > 300 || typeof body.password !== "string" || !context.user.email) return invalid();
  if (!await verifyPassword(context.user.email, body.password, context.user.id)) return denied();
  const common = { p_actor: context.user.id, p_reason: body.reason.trim() };
  if (body.adjustment) {
    const { user, action, delta, reference } = body.adjustment;
    if (!["reward","allowance","reset"].includes(action) || !Number.isSafeInteger(delta) || Math.abs(delta)>10000 ||
        (action !== "reset" && delta === 0) || ![user,reference].every(id => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id))) return invalid();
    const result = await context.db.rpc("founder_adjust", { ...common, p_user: user, p_action: action, p_delta: delta, p_reference: reference });
    return new Response(null, { status: result.error ? 409 : 204 });
  }
  if (body.expense) {
    const expense = body.expense;
    if (!Number.isSafeInteger(expense.amount) || expense.amount < 1 || !["USD","CAD"].includes(expense.currency) ||
        !["once","monthly","annual"].includes(expense.frequency) ||
        !["description","category","notes"].every(key => typeof expense[key] === "string" && expense[key].length <= 500) ||
        !expense.description.trim() || !expense.category.trim() || !/^[0-9a-f-]{36}$/.test(expense.id)) return invalid();
    const result = await context.db.rpc("founder_expense", { ...common, p_value: expense });
    return new Response(null, { status: result.error ? 409 : 204 });
  }
  if (body.reconcile) {
    const { id, cost } = body.reconcile;
    if (typeof id !== "string" || !/^[a-f0-9-]{36}$/i.test(id) || !Number.isSafeInteger(cost) || cost < 0) return invalid();
    const result = await context.db.rpc("founder_reconcile", { ...common, p_id: id, p_cost: cost });
    return new Response(null, { status: result.error ? 409 : 204 });
  }
  if (!Number.isSafeInteger(body.revision) || !validateControls(body.change)) return invalid();
  const result = await context.db.rpc("founder_change", { ...common, p_revision: body.revision, p_change: body.change });
  return new Response(null, { status: result.error ? 409 : 204 });
}
