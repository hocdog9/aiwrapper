import { NextRequest, NextResponse } from "next/server";
import { CUSTOM_ACCENT_ITEM_ID } from "@/lib/shop";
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

  const purchase = await context.adminClient.from("shop_purchases").select("item_id")
    .eq("user_id", context.user.id).eq("item_id", CUSTOM_ACCENT_ITEM_ID).maybeSingle();
  if (purchase.error) return unavailable();
  if (!purchase.data) return NextResponse.json({ error: "Purchase the custom accent from Rewards first." }, { status: 403 });
  const configured = await context.adminClient.from("shop_custom_accents").upsert({
    user_id: context.user.id, color, updated_at: new Date().toISOString(),
  });
  if (configured.error) return unavailable();
  const preference = await context.adminClient.from("shop_preferences").upsert({
    user_id: context.user.id, accent_color: color, updated_at: new Date().toISOString(),
  });
  if (preference.error) return unavailable();
  const wallet = await context.adminClient.from("shop_wallets").select("balance").eq("user_id", context.user.id).maybeSingle();
  if (wallet.error) return unavailable();
  return NextResponse.json({ status: "updated", balance: wallet.data?.balance ?? 0, color, equippedAccentColor: color });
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
