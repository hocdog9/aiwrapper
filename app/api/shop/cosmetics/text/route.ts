import { NextRequest, NextResponse } from "next/server";
import { CUSTOM_TEXT_ITEM_ID } from "@/lib/shop";
import { authenticateRequest } from "@/lib/server/auth";

const COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;
const unavailable = () => NextResponse.json({ error: "Text color settings are temporarily unavailable." }, { status: 503 });

export async function POST(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  if (context.user.is_anonymous) return NextResponse.json({ error: "Create an account before configuring cosmetics." }, { status: 403 });
  if (!context.adminClient) return unavailable();
  const body = await request.json().catch(() => ({}));
  const color = typeof body.color === "string" ? body.color.toUpperCase() : "";
  if (!COLOR_PATTERN.test(color)) return NextResponse.json({ error: "Choose a valid text color." }, { status: 400 });

  const purchase = await context.adminClient.from("shop_purchases").select("item_id")
    .eq("user_id", context.user.id).eq("item_id", CUSTOM_TEXT_ITEM_ID).maybeSingle();
  if (purchase.error) return unavailable();
  if (!purchase.data) return NextResponse.json({ error: "Purchase the custom text color from Rewards first." }, { status: 403 });
  const configured = await context.adminClient.from("shop_custom_text_colors").upsert({
    user_id: context.user.id, color, updated_at: new Date().toISOString(),
  });
  if (configured.error) return unavailable();
  const preference = await context.adminClient.from("shop_preferences").upsert({
    user_id: context.user.id, body_text_color: color, updated_at: new Date().toISOString(),
  });
  if (preference.error) return unavailable();
  return NextResponse.json({ status: "updated", color, equippedBodyTextColor: color });
}

export async function PUT(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  if (!context.adminClient) return unavailable();
  const body = await request.json().catch(() => ({}));
  const color = body.color === null ? null : typeof body.color === "string" && COLOR_PATTERN.test(body.color) ? body.color.toUpperCase() : undefined;
  if (color === undefined) return NextResponse.json({ error: "Invalid text color." }, { status: 400 });
  if (color) {
    const configured = await context.adminClient.from("shop_custom_text_colors").select("color").eq("user_id", context.user.id).maybeSingle();
    if (configured.error) return unavailable();
    if (!configured.data || configured.data.color.toUpperCase() !== color) return NextResponse.json({ error: "Save this custom text color first." }, { status: 403 });
  }
  const saved = await context.adminClient.from("shop_preferences").upsert({
    user_id: context.user.id, body_text_color: color, updated_at: new Date().toISOString(),
  });
  if (saved.error) return unavailable();
  return NextResponse.json({ equippedBodyTextColor: color });
}
