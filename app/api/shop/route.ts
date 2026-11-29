import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/server/auth";
import { EMPTY_SHOP_WALLET } from "@/lib/shop";

export async function GET(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  const { data, error } = await context.userClient.from("shop_wallets")
    .select("balance").eq("user_id", context.user.id).maybeSingle();
  if (error) return NextResponse.json({ error: "Your credit balance is temporarily unavailable." }, { status: 503 });
  return NextResponse.json({ wallet: data ?? EMPTY_SHOP_WALLET }, { headers: { "Cache-Control": "private, no-store" } });
}
