import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { buildPublicAnswerCard, type ShareSourceResult } from "@/lib/share-card";
import { authenticateRequest } from "@/lib/server/auth";

const SHARE_ID = /^[A-Za-z0-9_-]{16,32}$/;

export async function POST(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context || context.user.is_anonymous) return NextResponse.json({ error: "Create an account to publish an answer card." }, { status: 403 });
  if (!context.adminClient) return NextResponse.json({ error: "Sharing is not configured yet." }, { status: 503 });
  const body = await request.json().catch(() => ({}));
  const requestId = typeof body.requestId === "string" ? body.requestId : "";
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(requestId)) return NextResponse.json({ error: "This answer cannot be shared." }, { status: 400 });

  const lookup = await context.adminClient.from("consensus_requests").select("response")
    .eq("id", requestId).eq("user_id", context.user.id).maybeSingle();
  if (lookup.error || !lookup.data?.response) return NextResponse.json({ error: "This saved answer could not be verified." }, { status: 404 });
  let card;
  try { card = buildPublicAnswerCard(body.question, lookup.data.response as ShareSourceResult); }
  catch { return NextResponse.json({ error: "This answer cannot be published." }, { status: 400 }); }

  const existing = await context.adminClient.from("answer_shares").select("id")
    .eq("user_id", context.user.id).eq("request_id", requestId).maybeSingle();
  if (existing.error) return NextResponse.json({ error: "Run the answer sharing migration before publishing." }, { status: 503 });
  const id = existing.data?.id ?? randomBytes(15).toString("base64url");
  const saved = await context.adminClient.from("answer_shares").upsert({
    id, user_id: context.user.id, request_id: requestId, question: card.question, answer: card.answer,
    status: card.status, comparison: card.comparison, response_count: card.responseCount,
    attempted_count: card.attemptedCount, revoked_at: null, updated_at: new Date().toISOString(),
  }, { onConflict: "user_id,request_id" });
  if (saved.error) return NextResponse.json({ error: "Could not publish this answer card." }, { status: 500 });
  return NextResponse.json({ id, path: `/share/${id}` }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function DELETE(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context || context.user.is_anonymous || !context.adminClient) return NextResponse.json({ error: "Sign in to manage this link." }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const id = typeof body.id === "string" ? body.id : "";
  if (!SHARE_ID.test(id)) return NextResponse.json({ error: "Invalid share link." }, { status: 400 });
  const result = await context.adminClient.from("answer_shares").update({ revoked_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", id).eq("user_id", context.user.id).is("revoked_at", null).select("id").maybeSingle();
  if (result.error || !result.data) return NextResponse.json({ error: "This active share link was not found." }, { status: 404 });
  return NextResponse.json({ revoked: true });
}

