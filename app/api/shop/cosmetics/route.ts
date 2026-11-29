import { NextRequest, NextResponse } from "next/server";
import { CUSTOM_LOADER_ITEM_ID, CUSTOM_LOADER_PRICE } from "@/lib/shop";
import { authenticateRequest } from "@/lib/server/auth";
import { validateCustomLoaderPng } from "@/lib/server/custom-loader";

function unavailable() {
  return NextResponse.json({ error: "Cosmetic settings are temporarily unavailable." }, { status: 503 });
}

export async function GET(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  if (!context.adminClient) return unavailable();
  const [cosmetic, accent, preference] = await Promise.all([
    context.adminClient.from("shop_cosmetics").select("image_data_url").eq("user_id", context.user.id).eq("item_id", CUSTOM_LOADER_ITEM_ID).maybeSingle(),
    context.adminClient.from("shop_custom_accents").select("color").eq("user_id", context.user.id).maybeSingle(),
    context.adminClient.from("shop_preferences").select("loading_item_id, accent_color").eq("user_id", context.user.id).maybeSingle(),
  ]);
  if (cosmetic.error || accent.error || preference.error) return unavailable();
  return NextResponse.json({
    customLoader: cosmetic.data ? { imageDataUrl: cosmetic.data.image_data_url } : null,
    customAccent: accent.data ? { color: accent.data.color } : null,
    equippedLoadingItemId: preference.data?.loading_item_id ?? null,
    equippedAccentColor: preference.data?.accent_color ?? null,
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  if (context.user.is_anonymous) return NextResponse.json({ error: "Create an account before redeeming cosmetics." }, { status: 403 });
  if (!context.adminClient) return unavailable();

  const existing = await context.adminClient.from("shop_cosmetics").select("item_id")
    .eq("user_id", context.user.id).eq("item_id", CUSTOM_LOADER_ITEM_ID).maybeSingle();
  if (existing.error) return unavailable();
  if (!existing.data) {
    const billing = await context.adminClient.from("user_billing").select("plan_id, subscription_status")
      .eq("user_id", context.user.id).maybeSingle();
    if (billing.error) return unavailable();
    if (billing.data?.plan_id !== "premium" || !["active", "trialing"].includes(billing.data.subscription_status)) {
      return NextResponse.json({ error: "Premium is required to redeem this cosmetic." }, { status: 403 });
    }
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose a PNG file." }, { status: 400 });
  let imageDataUrl: string;
  try { ({ imageDataUrl } = await validateCustomLoaderPng(file)); }
  catch (validationError) {
    return NextResponse.json({ error: validationError instanceof Error ? validationError.message : "Invalid PNG." }, { status: 400 });
  }

  const redeemed = await context.adminClient.rpc("redeem_custom_loader", {
    p_user_id: context.user.id,
    p_price: CUSTOM_LOADER_PRICE,
    p_image_data_url: imageDataUrl,
  });
  if (redeemed.error) return unavailable();
  const result = redeemed.data as { status?: string; balance?: number } | null;
  if (result?.status === "insufficient_credits") {
    return NextResponse.json({ error: `You need ${CUSTOM_LOADER_PRICE} credits to redeem this item.`, balance: result.balance }, { status: 402 });
  }
  if (!result || !["redeemed", "updated"].includes(result.status ?? "")) return unavailable();
  const wallet = await context.adminClient.from("shop_wallets").select("balance").eq("user_id", context.user.id).maybeSingle();
  if (wallet.error) return unavailable();
  return NextResponse.json({ status: result.status, balance: wallet.data?.balance ?? 0, imageDataUrl, equippedLoadingItemId: CUSTOM_LOADER_ITEM_ID });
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
