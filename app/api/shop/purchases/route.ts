import { NextRequest, NextResponse } from "next/server";
import { MODEL_PERSPECTIVE_ITEM_IDS, PURCHASABLE_MODEL_PERSPECTIVES } from "@/lib/model-perspective";
import { CUSTOM_ACCENT_ITEM_ID, CUSTOM_ACCENT_PRICE, CUSTOM_BACKGROUND_ITEM_ID, CUSTOM_BACKGROUND_PRICE, CUSTOM_LOADER_ITEM_ID, CUSTOM_LOADER_PRICE, CUSTOM_MODE_ITEM_ID, CUSTOM_MODE_PRICE, CUSTOM_TEXT_ITEM_ID, CUSTOM_TEXT_PRICE, MODEL_MODE_PRICE, UNLIMITED_CHATS_ITEM_ID, UNLIMITED_PROJECTS_ITEM_ID, WORKSPACE_UPGRADE_PRICE } from "@/lib/shop";
import { authenticateRequest } from "@/lib/server/auth";

const PRICES: Record<string, number> = {
  [CUSTOM_LOADER_ITEM_ID]: CUSTOM_LOADER_PRICE,
  [CUSTOM_ACCENT_ITEM_ID]: CUSTOM_ACCENT_PRICE,
  [CUSTOM_TEXT_ITEM_ID]: CUSTOM_TEXT_PRICE,
  [CUSTOM_BACKGROUND_ITEM_ID]: CUSTOM_BACKGROUND_PRICE,
  [CUSTOM_MODE_ITEM_ID]: CUSTOM_MODE_PRICE,
  [UNLIMITED_CHATS_ITEM_ID]: WORKSPACE_UPGRADE_PRICE,
  [UNLIMITED_PROJECTS_ITEM_ID]: WORKSPACE_UPGRADE_PRICE,
  ...Object.fromEntries(PURCHASABLE_MODEL_PERSPECTIVES.map(mode => [MODEL_PERSPECTIVE_ITEM_IDS[mode], MODEL_MODE_PRICE])),
};

export async function POST(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  if (context.user.is_anonymous) return NextResponse.json({ error: "Create an account before purchasing rewards." }, { status: 403 });
  if (!context.adminClient) return NextResponse.json({ error: "Shop storage is unavailable." }, { status: 503 });
  const body = await request.json().catch(() => ({}));
  const itemId = typeof body.itemId === "string" ? body.itemId : "";
  const price = PRICES[itemId];
  if (!price) return NextResponse.json({ error: "This shop item is unavailable." }, { status: 400 });

  const billing = await context.adminClient.from("user_billing").select("plan_id, subscription_status, subscription_period_end, current_period_end")
    .eq("user_id", context.user.id).maybeSingle();
  if (billing.error) return NextResponse.json({ error: "Billing status is unavailable." }, { status: 503 });
  const premiumEnd = billing.data?.subscription_period_end ?? billing.data?.current_period_end;
  if (billing.data?.plan_id !== "premium" || !["active", "trialing"].includes(billing.data.subscription_status)
      || !premiumEnd || new Date(premiumEnd).getTime() <= Date.now()) {
    return NextResponse.json({ error: "Premium is required to purchase rewards." }, { status: 403 });
  }

  const purchase = await context.adminClient.rpc("purchase_shop_item", {
    p_user_id: context.user.id,
    p_item_id: itemId,
    p_price: price,
  });
  if (purchase.error) return NextResponse.json({ error: "Apply the latest shop credits migration before purchasing items." }, { status: 503 });
  const result = purchase.data as { status?: string; balance?: number } | null;
  if (result?.status === "insufficient_credits") {
    return NextResponse.json({ error: `You need ${price} credits to purchase this item.`, balance: result.balance }, { status: 402 });
  }
  if (!result || !["purchased", "owned"].includes(result.status ?? "")) {
    return NextResponse.json({ error: "The purchase could not be completed." }, { status: 503 });
  }
  return NextResponse.json({ status: result.status, itemId, balance: result.balance ?? 0 });
}
