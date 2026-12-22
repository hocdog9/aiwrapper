import { NextRequest, NextResponse } from "next/server";
import { CURRENT_PRIVACY_VERSION, CURRENT_TERMS_VERSION } from "@/lib/legal";
import { authenticateRequest } from "@/lib/server/auth";
import { hasCurrentLegalAcceptance } from "@/lib/server/legal-acceptance";

const CONTEXTS = new Set(["guest", "signup", "account", "checkout"]);

export async function GET(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context?.adminClient) return NextResponse.json({ error: "Legal acceptance is unavailable." }, { status: context ? 503 : 401 });
  try {
    return NextResponse.json({ accepted: await hasCurrentLegalAcceptance(context.adminClient, context.user.id),
      termsVersion: CURRENT_TERMS_VERSION, privacyVersion: CURRENT_PRIVACY_VERSION },
      { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("legal_acceptance_lookup_failed", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Terms acceptance is temporarily unavailable. Please try again shortly." }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context?.adminClient) return NextResponse.json({ error: "Legal acceptance is unavailable." }, { status: context ? 503 : 401 });
  const body = await request.json().catch(() => ({}));
  const acceptanceContext = typeof body.context === "string" ? body.context : "";
  if (body.termsVersion !== CURRENT_TERMS_VERSION || body.privacyVersion !== CURRENT_PRIVACY_VERSION || !CONTEXTS.has(acceptanceContext)) {
    return NextResponse.json({ error: "Review and accept the current legal terms." }, { status: 400 });
  }
  const saved = await context.adminClient.from("legal_acceptances").upsert({
    user_id: context.user.id,
    terms_version: CURRENT_TERMS_VERSION,
    privacy_version: CURRENT_PRIVACY_VERSION,
    acceptance_context: acceptanceContext,
    accepted_at: new Date().toISOString(),
  }, { onConflict: "user_id,terms_version" });
  if (saved.error) {
    console.error("legal_acceptance_save_failed", saved.error.code ?? "unknown");
    return NextResponse.json({ error: "Terms acceptance is temporarily unavailable. Please try again shortly." }, { status: 503 });
  }
  return NextResponse.json({ accepted: true, termsVersion: CURRENT_TERMS_VERSION, privacyVersion: CURRENT_PRIVACY_VERSION },
    { headers: { "Cache-Control": "private, no-store" } });
}
