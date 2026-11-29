import { NextRequest, NextResponse } from "next/server";
import { CUSTOM_ACCENT_PRICE } from "@/lib/shop";
import { authenticateRequest } from "@/lib/server/auth";

const COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;
const unavailable = () => NextResponse.json({ error: "Accent settings are temporarily unavailable." }, { status: 503 });

export async function POST(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  if (context.user.is_anonymous) return NextResponse.json({ error: "Create an account before redeeming cosmetics." }, { status: 403 });
  if (!context.adminClient) return unavailable();
  const body = await request.json().catch(() => ({}));
  const color = typeof body.color === "string" ? body.color.toUpperCase() : "";
  if (!COLOR_PATTERN.test(color)) return NextResponse.json({ error: "Choose a valid accent color." }, { status: 400 });

  const existing = await context.adminClient.from("shop_custom_accents").select("user_id").eq("user_id", context.user.id).maybeSingle();
  if (existing.error) return unavailable();
  if (!existing.data) {
    const billing = await context.adminClient.from("user_billing").select("plan_id, subscription_status").eq("user_id", context.user.id).maybeSingle();
    if (billing.error) return unavailable();
    if (billing.data?.plan_id !== "premium" || !["active", "trialing"].includes(billing.data.subscription_status)) {
      return NextResponse.json({ error: "Premium is required to redeem this cosmetic." }, { status: 403 });
    }
  }

  const redeemed = await context.adminClient.rpc("redeem_custom_accent", {
    p_user_id: context.user.id,
    p_price: CUSTOM_ACCENT_PRICE,
    p_color: color,
  });
  if (redeemed.error) return unavailable();
  const result = redeemed.data as { status?: string; balance?: number } | null;
  if (result?.status === "insufficient_credits") return NextResponse.json({ error: `You need ${CUSTOM_ACCENT_PRICE} credits to redeem this item.`, balance: result.balance }, { status: 402 });
  if (!result || !["redeemed", "updated"].includes(result.status ?? "")) return unavailable();
  const wallet = await context.adminClient.from("shop_wallets").select("balance").eq("user_id", context.user.id).maybeSingle();
  if (wallet.error) return unavailable();
  return NextResponse.json({ status: result.status, balance: wallet.data?.balance ?? 0, color, equippedAccentColor: color });
}

export async function PUT(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  if (!context.adminClient) return unavailable();
  const body = await request.json().catch(() => ({}));
  const color = body.color === null ? null : typeof body.color === "string" && COLOR_PATTERN.test(body.color) ? body.color.toUpperCase() : undefined;
  if (color === undefined) return NextResponse.json({ error: "Invalid accent color." }, { status: 400 });
  if (color) {
    const owned = await context.adminClient.from("shop_custom_accents").select("color").eq("user_id", context.user.id).maybeSingle();
    if (owned.error) return unavailable();
    if (!owned.data || owned.data.color.toUpperCase() !== color) return NextResponse.json({ error: "Save this custom accent first." }, { status: 403 });
  }
  const saved = await context.adminClient.from("shop_preferences").upsert({ user_id: context.user.id, accent_color: color, updated_at: new Date().toISOString() });
  if (saved.error) return unavailable();
  return NextResponse.json({ equippedAccentColor: color });
}
