import { NextRequest, NextResponse } from "next/server";
import { normalizeCustomMode } from "@/lib/custom-mode";
import { CUSTOM_MODE_ITEM_ID } from "@/lib/shop";
import { authenticatePermanentAccount } from "@/lib/server/auth";

function unavailable() {
  return NextResponse.json({ error: "Custom mode settings are temporarily unavailable." }, { status: 503 });
}

export async function POST(request: NextRequest) {
  const context = await authenticatePermanentAccount(request);
  if (!context) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  if (!context.adminClient) return unavailable();

  const mode = normalizeCustomMode(await request.json().catch(() => null));
  if (!mode) return NextResponse.json({ error: "Enter a name up to 40 characters and instructions between 10 and 1,000 characters." }, { status: 400 });
  const { data: workspace, error } = await context.userClient.rpc("workspace_status");
  if (error || !workspace) return unavailable();
  if (!workspace.premium) return NextResponse.json({ error: "Custom mode requires active Premium." }, { status: 403 });
  const purchase = await context.adminClient.from("shop_purchases").select("item_id")
    .eq("user_id", context.user.id).eq("item_id", CUSTOM_MODE_ITEM_ID).maybeSingle();
  if (purchase.error) return unavailable();
  if (!purchase.data) return NextResponse.json({ error: "Purchase Custom mode from Rewards first." }, { status: 403 });

  const saved = await context.adminClient.from("shop_custom_modes").upsert({
    user_id: context.user.id,
    name: mode.name,
    instruction: mode.instruction,
    updated_at: new Date().toISOString(),
  });
  if (saved.error) return unavailable();
  return NextResponse.json({ customMode: mode });
}
