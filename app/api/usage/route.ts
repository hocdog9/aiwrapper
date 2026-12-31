import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/server/auth";
import { calculateUsageStreak, dateKeyInTimeZone } from "@/lib/usage-streak";

export async function GET(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  if (!context.adminClient) return NextResponse.json({ error: "Billing storage unavailable." }, { status: 503 });
  const requestedTimeZone = request.nextUrl.searchParams.get("timeZone") || "UTC";
  let timeZone = requestedTimeZone;
  try { new Intl.DateTimeFormat("en-CA", { timeZone }).format(); }
  catch { timeZone = "UTC"; }
  const { error: refreshError } = await context.adminClient.rpc("refresh_billing_allowance", { p_user_id: context.user.id });
  if (refreshError) return NextResponse.json({ error: "Apply the annual billing migration to enable monthly allowances." }, { status: 503 });
  const { data, error } = await context.userClient.from("user_billing")
    .select("plan_id, billing_mode, subscription_status, current_period_start, current_period_end, included_credits, credits_used, stripe_customer_id, stripe_subscription_id, billing_interval, subscription_period_end")
    .eq("user_id", context.user.id).maybeSingle();
  if (error || !data) return NextResponse.json({ error: "Usage account unavailable. Apply the billing database migration." }, { status: 503 });
  const { data: workspace, error: workspaceError } = await context.userClient.rpc("workspace_status");
  if (workspaceError || !workspace) return NextResponse.json({ error: "Workspace access unavailable." }, { status: 503 });
  const { data: topups, error: topupError } = await context.userClient.from("billing_topups").select("credits")
    .eq("user_id", context.user.id).gt("expires_at", new Date().toISOString());
  const requests: Array<{ created_at: string }> = [];
  let historyError = null as { message: string } | null;
  for (let offset = 0; ; offset += 1000) {
    const page = await context.adminClient.from("consensus_requests")
      .select("created_at")
      .eq("user_id", context.user.id)
      .neq("status", "processing")
      .order("created_at", { ascending: true })
      .range(offset, offset + 999);
    if (page.error) { historyError = page.error; break; }
    requests.push(...(page.data ?? []));
    if ((page.data?.length ?? 0) < 1000) break;
  }
  const periodStart = new Date(data.current_period_start).getTime();
  const periodRequests = requests.filter(row => new Date(row.created_at).getTime() >= periodStart);
  const dailyUsage = new Map<string, number>();
  for (const requestRow of periodRequests) {
    const date = dateKeyInTimeZone(new Date(requestRow.created_at), timeZone);
    dailyUsage.set(date, (dailyUsage.get(date) ?? 0) + 1);
  }
  const activityDates = requests.map(row => dateKeyInTimeZone(new Date(row.created_at), timeZone));
  const streak = calculateUsageStreak(activityDates, dateKeyInTimeZone(new Date(), timeZone));
  const included = data.included_credits + (topups ?? []).reduce((sum, row) => sum + row.credits, 0);
  return NextResponse.json({
    plan: data.plan_id,
    workspace,
    billingInterval: data.billing_interval,
    founderPremium: workspace.premium && data.subscription_period_end === "infinity" && !data.stripe_subscription_id,
    subscriptionPeriodEnd: data.subscription_period_end === "infinity" ? null : data.subscription_period_end,
    topupAvailable: !topupError && included <= data.credits_used && new Date(data.current_period_end).getTime() > Date.now() &&
      (data.plan_id === "free" || ["active", "trialing"].includes(data.subscription_status)),
    hasBillingAccount: Boolean(data.stripe_customer_id),
    hasSubscription: Boolean(data.stripe_subscription_id),
    subscriptionStatus: data.subscription_status,
    periodStart: data.current_period_start,
    periodEnd: data.current_period_end,
    includedCredits: included,
    creditsUsed: data.credits_used,
    creditsRemaining: Math.max(0, included - data.credits_used),
    questionsAsked: historyError ? null : periodRequests.length,
    usageHistory: historyError ? [] : [...dailyUsage].map(([date, count]) => ({ date, count })),
    usageHistoryAvailable: !historyError,
    currentStreak: historyError ? null : streak.current,
    longestStreak: historyError ? null : streak.longest,
  });
}
