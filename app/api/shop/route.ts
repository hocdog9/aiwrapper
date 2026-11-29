import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/server/auth";
import { EMPTY_SHOP_WALLET } from "@/lib/shop";

export async function GET(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  const [wallet, events] = await Promise.all([
    context.userClient.from("shop_wallets").select("balance").eq("user_id", context.user.id).maybeSingle(),
    context.userClient.from("shop_credit_events").select("source, amount, created_at")
      .eq("user_id", context.user.id).order("created_at", { ascending: true }),
  ]);
  if (wallet.error || events.error) return NextResponse.json({ error: "Your credit history is temporarily unavailable." }, { status: 503 });
  return NextResponse.json({
    wallet: wallet.data ?? EMPTY_SHOP_WALLET,
    earnings: (events.data ?? []).map(event => ({ source: event.source, amount: event.amount, createdAt: event.created_at })),
  }, { headers: { "Cache-Control": "private, no-store" } });
}
