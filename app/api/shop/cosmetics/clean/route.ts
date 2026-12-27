import { NextRequest, NextResponse } from "next/server";
import { authenticatePermanentAccount } from "@/lib/server/auth";

const unavailable = () => NextResponse.json({ error: "Clean mode is temporarily unavailable." }, { status: 503 });

export async function PUT(request: NextRequest) {
  const context = await authenticatePermanentAccount(request);
  if (!context) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  if (!context.adminClient) return unavailable();
  const body = await request.json().catch(() => ({}));
  if (typeof body.enabled !== "boolean") return NextResponse.json({ error: "Choose Standard or Clean mode." }, { status: 400 });
  const saved = await context.adminClient.from("shop_preferences").upsert({
    user_id: context.user.id, clean_mode: body.enabled, updated_at: new Date().toISOString(),
  });
  if (saved.error) return unavailable();
  return NextResponse.json({ cleanMode: body.enabled });
}
