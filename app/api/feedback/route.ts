import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/server/auth";
import { FEEDBACK_REWARD_CREDITS } from "@/lib/shop";

const CATEGORIES = new Set(["idea", "problem", "other"]);

export async function POST(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context || context.user.is_anonymous) return NextResponse.json({ error: "Create an account to send feedback." }, { status: 403 });
  if (!context.adminClient) return NextResponse.json({ error: "Feedback is not configured yet." }, { status: 503 });
  const body = await request.json().catch(() => ({}));
  const category = typeof body.category === "string" ? body.category : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  const mayContact = body.mayContact === true;
  if (!CATEGORIES.has(category) || message.length < 10 || message.length > 4000) {
    return NextResponse.json({ error: "Choose a category and enter 10–4,000 characters." }, { status: 400 });
  }

  const saved = await context.adminClient.rpc("submit_product_feedback", {
    p_user_id: context.user.id, p_category: category, p_message: message, p_may_contact: mayContact,
  });
  if (saved.error?.message.includes("FEEDBACK_RATE_LIMIT")) return NextResponse.json({ error: "You’ve sent several notes today. Please try again tomorrow." }, { status: 429 });
  if (saved.error || !saved.data) return NextResponse.json({ error: "Run the updated feedback migration before accepting submissions." }, { status: 503 });
  const result = saved.data as { submitted: boolean; id: string; rewarded: boolean; creditsAwarded: number; balance: number };
  if (result.rewarded && result.creditsAwarded !== FEEDBACK_REWARD_CREDITS) return NextResponse.json({ error: "The feedback reward is configured incorrectly." }, { status: 500 });
  return NextResponse.json({ ...result, createdAt: new Date().toISOString() }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
}

