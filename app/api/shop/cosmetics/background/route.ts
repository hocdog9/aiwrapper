import { NextRequest, NextResponse } from "next/server";
import { CUSTOM_BACKGROUND_ITEM_ID } from "@/lib/shop";
import { authenticateRequest } from "@/lib/server/auth";
import { validateCustomBackground } from "@/lib/server/custom-background";

const COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;
const unavailable = () => NextResponse.json({ error: "Background settings are temporarily unavailable." }, { status: 503 });

export async function POST(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  if (context.user.is_anonymous) return NextResponse.json({ error: "Create an account before configuring cosmetics." }, { status: 403 });
  if (!context.adminClient) return unavailable();
  const purchase = await context.adminClient.from("shop_purchases").select("item_id")
    .eq("user_id", context.user.id).eq("item_id", CUSTOM_BACKGROUND_ITEM_ID).maybeSingle();
  if (purchase.error) return unavailable();
  if (!purchase.data) return NextResponse.json({ error: "Purchase Custom background from Rewards first." }, { status: 403 });

  let background: { kind: "color" | "image"; value: string; mimeType: string | null };
  if (request.headers.get("content-type")?.includes("multipart/form-data")) {
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Choose a PNG, JPG, or GIF file." }, { status: 400 });
    try {
      const validated = await validateCustomBackground(file);
      background = { kind: "image", value: validated.dataUrl, mimeType: validated.mimeType };
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid background." }, { status: 400 });
    }
  } else {
    const body = await request.json().catch(() => ({}));
    const color = typeof body.color === "string" ? body.color.toUpperCase() : "";
    if (!COLOR_PATTERN.test(color)) return NextResponse.json({ error: "Choose a valid background color." }, { status: 400 });
    background = { kind: "color", value: color, mimeType: null };
  }
  const saved = await context.adminClient.from("shop_custom_backgrounds").upsert({
    user_id: context.user.id, kind: background.kind, value: background.value, mime_type: background.mimeType, updated_at: new Date().toISOString(),
  });
  if (saved.error) return unavailable();
  const preference = await context.adminClient.from("shop_preferences").upsert({
    user_id: context.user.id, background_enabled: true, updated_at: new Date().toISOString(),
  });
  if (preference.error) return unavailable();
  return NextResponse.json({ background, enabled: true });
}

export async function PUT(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  if (context.user.is_anonymous) return NextResponse.json({ error: "Create an account before configuring cosmetics." }, { status: 403 });
  if (!context.adminClient) return unavailable();
  const body = await request.json().catch(() => ({}));
  if (typeof body.enabled !== "boolean") return NextResponse.json({ error: "Choose Standard or Custom background." }, { status: 400 });
  if (body.enabled) {
    const background = await context.adminClient.from("shop_custom_backgrounds").select("user_id").eq("user_id", context.user.id).maybeSingle();
    if (background.error) return unavailable();
    if (!background.data) return NextResponse.json({ error: "Save a background first." }, { status: 403 });
  }
  const saved = await context.adminClient.from("shop_preferences").upsert({
    user_id: context.user.id, background_enabled: body.enabled, updated_at: new Date().toISOString(),
  });
  if (saved.error) return unavailable();
  return NextResponse.json({ enabled: body.enabled });
}
