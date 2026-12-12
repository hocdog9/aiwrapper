import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/server/auth";
import { EMPTY_SHOP_WALLET, WEEKLY_ACTIVITY_REWARD_CREDITS } from "@/lib/shop";

export async function GET(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  let weeklyActivity = { status: "account_required", daysUsed: 0, requiredDays: 3, creditsAwarded: 0 };
  if (!context.user.is_anonymous) {
    if (!context.adminClient) return NextResponse.json({ error: "Reward storage is unavailable." }, { status: 503 });
    const claim = await context.adminClient.rpc("claim_weekly_activity_reward", {
      p_user_id: context.user.id,
      p_reward: WEEKLY_ACTIVITY_REWARD_CREDITS,
    });
    if (claim.error) return NextResponse.json({ error: "Apply the weekly activity reward migration." }, { status: 503 });
    const result = claim.data as { status?: string; daysUsed?: number; requiredDays?: number; creditsAwarded?: number } | null;
    weeklyActivity = {
      status: result?.status ?? "in_progress",
      daysUsed: Number.isSafeInteger(result?.daysUsed) ? result!.daysUsed! : 0,
      requiredDays: 3,
      creditsAwarded: Number.isSafeInteger(result?.creditsAwarded) ? result!.creditsAwarded! : 0,
    };
  }
  const [wallet, events] = await Promise.all([
    context.userClient.from("shop_wallets").select("balance").eq("user_id", context.user.id).maybeSingle(),
    context.userClient.from("shop_credit_events").select("source, amount, created_at")
      .eq("user_id", context.user.id).order("created_at", { ascending: true }),
  ]);
  if (wallet.error || events.error) return NextResponse.json({ error: "Your credit history is temporarily unavailable." }, { status: 503 });
  return NextResponse.json({
    wallet: wallet.data ?? EMPTY_SHOP_WALLET,
    weeklyActivity,
    earnings: (events.data ?? []).map(event => ({ source: event.source, amount: event.amount, createdAt: event.created_at })),
  }, { headers: { "Cache-Control": "private, no-store" } });
}
