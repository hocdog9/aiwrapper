import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/server/auth";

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

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const recent = await context.adminClient.from("product_feedback").select("id", { count: "exact", head: true })
    .eq("user_id", context.user.id).gte("created_at", since);
  if (recent.error) return NextResponse.json({ error: "Run the feedback migration before accepting submissions." }, { status: 503 });
  if ((recent.count ?? 0) >= 5) return NextResponse.json({ error: "You’ve sent several notes today. Please try again tomorrow." }, { status: 429 });

  const saved = await context.adminClient.from("product_feedback").insert({
    user_id: context.user.id, category, message, may_contact: mayContact,
  }).select("id").single();
  if (saved.error) return NextResponse.json({ error: "Your feedback could not be saved. Please try again." }, { status: 500 });
  return NextResponse.json({ submitted: true, id: saved.data.id }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
}

