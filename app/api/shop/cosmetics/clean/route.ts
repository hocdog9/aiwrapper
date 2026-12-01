import { NextRequest, NextResponse } from "next/server";
import { CLEAN_MODE_ITEM_ID } from "@/lib/shop";
import { authenticateRequest } from "@/lib/server/auth";

const unavailable = () => NextResponse.json({ error: "Clean mode is temporarily unavailable." }, { status: 503 });

export async function PUT(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  if (context.user.is_anonymous) return NextResponse.json({ error: "Create an account before configuring cosmetics." }, { status: 403 });
  if (!context.adminClient) return unavailable();
  const body = await request.json().catch(() => ({}));
  if (typeof body.enabled !== "boolean") return NextResponse.json({ error: "Choose Standard or Clean mode." }, { status: 400 });
  if (body.enabled) {
    const purchase = await context.adminClient.from("shop_purchases").select("item_id")
      .eq("user_id", context.user.id).eq("item_id", CLEAN_MODE_ITEM_ID).maybeSingle();
    if (purchase.error) return unavailable();
    if (!purchase.data) return NextResponse.json({ error: "Purchase Clean mode from Rewards first." }, { status: 403 });
  }
  const saved = await context.adminClient.from("shop_preferences").upsert({
    user_id: context.user.id, clean_mode: body.enabled, updated_at: new Date().toISOString(),
  });
  if (saved.error) return unavailable();
  return NextResponse.json({ cleanMode: body.enabled });
}
