import { NextRequest, NextResponse } from "next/server";
import { CUSTOM_LOADER_ITEM_ID } from "@/lib/shop";
import { authenticateRequest } from "@/lib/server/auth";
import { validateCustomLoaderPng } from "@/lib/server/custom-loader";

function unavailable() {
  return NextResponse.json({ error: "Cosmetic settings are temporarily unavailable." }, { status: 503 });
}

export async function GET(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  if (!context.adminClient) return unavailable();
  const [cosmetic, accent, textColor, background, customMode, preference, purchases] = await Promise.all([
    context.adminClient.from("shop_cosmetics").select("image_data_url").eq("user_id", context.user.id).eq("item_id", CUSTOM_LOADER_ITEM_ID).maybeSingle(),
    context.adminClient.from("shop_custom_accents").select("color").eq("user_id", context.user.id).maybeSingle(),
    context.adminClient.from("shop_custom_text_colors").select("color").eq("user_id", context.user.id).maybeSingle(),
    context.adminClient.from("shop_custom_backgrounds").select("kind, value, mime_type").eq("user_id", context.user.id).maybeSingle(),
    context.adminClient.from("shop_custom_modes").select("name, instruction").eq("user_id", context.user.id).maybeSingle(),
    context.adminClient.from("shop_preferences").select("loading_item_id, accent_color, body_text_color, clean_mode, background_enabled").eq("user_id", context.user.id).maybeSingle(),
    context.adminClient.from("shop_purchases").select("item_id").eq("user_id", context.user.id),
  ]);
  if (cosmetic.error || accent.error || textColor.error || background.error || customMode.error || preference.error || purchases.error) return unavailable();
  return NextResponse.json({
    customLoader: cosmetic.data ? { imageDataUrl: cosmetic.data.image_data_url } : null,
    customAccent: accent.data ? { color: accent.data.color } : null,
    customTextColor: textColor.data ? { color: textColor.data.color } : null,
    equippedLoadingItemId: preference.data?.loading_item_id ?? null,
    equippedAccentColor: preference.data?.accent_color ?? null,
    equippedBodyTextColor: preference.data?.body_text_color ?? null,
    cleanMode: preference.data ? preference.data.clean_mode === true : true,
    customBackground: background.data ? { kind: background.data.kind, value: background.data.value, mimeType: background.data.mime_type } : null,
    customMode: customMode.data ? { name: customMode.data.name, instruction: customMode.data.instruction } : null,
    backgroundEnabled: preference.data?.background_enabled === true,
    ownedItemIds: purchases.data?.map(purchase => purchase.item_id) ?? [],
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  if (context.user.is_anonymous) return NextResponse.json({ error: "Create an account before redeeming cosmetics." }, { status: 403 });
  if (!context.adminClient) return unavailable();

  const purchase = await context.adminClient.from("shop_purchases").select("item_id")
    .eq("user_id", context.user.id).eq("item_id", CUSTOM_LOADER_ITEM_ID).maybeSingle();
  if (purchase.error) return unavailable();
  if (!purchase.data) return NextResponse.json({ error: "Purchase this loading icon from Rewards first." }, { status: 403 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose a PNG file." }, { status: 400 });
  let imageDataUrl: string;
  try { ({ imageDataUrl } = await validateCustomLoaderPng(file)); }
  catch (validationError) {
    return NextResponse.json({ error: validationError instanceof Error ? validationError.message : "Invalid PNG." }, { status: 400 });
  }

  const configured = await context.adminClient.from("shop_cosmetics").upsert({
    user_id: context.user.id, item_id: CUSTOM_LOADER_ITEM_ID, image_data_url: imageDataUrl, updated_at: new Date().toISOString(),
  });
  if (configured.error) return unavailable();
  const preference = await context.adminClient.from("shop_preferences").upsert({
    user_id: context.user.id, loading_item_id: CUSTOM_LOADER_ITEM_ID, updated_at: new Date().toISOString(),
  });
  if (preference.error) return unavailable();
  const wallet = await context.adminClient.from("shop_wallets").select("balance").eq("user_id", context.user.id).maybeSingle();
  if (wallet.error) return unavailable();
  return NextResponse.json({ status: "updated", balance: wallet.data?.balance ?? 0, imageDataUrl, equippedLoadingItemId: CUSTOM_LOADER_ITEM_ID });
}

export async function PUT(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  if (!context.adminClient) return unavailable();
  const body = await request.json().catch(() => ({}));
  const itemId = body.loadingItemId === CUSTOM_LOADER_ITEM_ID ? CUSTOM_LOADER_ITEM_ID : body.loadingItemId === null ? null : undefined;
  if (itemId === undefined) return NextResponse.json({ error: "Invalid loading icon." }, { status: 400 });
  if (itemId) {
    const owned = await context.adminClient.from("shop_cosmetics").select("item_id")
      .eq("user_id", context.user.id).eq("item_id", itemId).maybeSingle();
    if (owned.error) return unavailable();
    if (!owned.data) return NextResponse.json({ error: "Redeem this loading icon first." }, { status: 403 });
  }
  const saved = await context.adminClient.from("shop_preferences").upsert({
    user_id: context.user.id,
    loading_item_id: itemId,
    updated_at: new Date().toISOString(),
  });
  if (saved.error) return unavailable();
  return NextResponse.json({ equippedLoadingItemId: itemId });
}
