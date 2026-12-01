import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/server/auth";

export async function GET(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context) return NextResponse.json({ ready: false, code: "authentication_failed" }, { status: 401 });
  if (!context.user.is_anonymous) return NextResponse.json({ ready: true });

  const missing: string[] = [];
  if (!context.adminClient) missing.push("SUPABASE_SERVICE_ROLE_KEY");
  if (!process.env.GUEST_LIMIT_SECRET || process.env.GUEST_LIMIT_SECRET.length < 32) missing.push("GUEST_LIMIT_SECRET");
  if (!missing.length && context.adminClient) {
    const probe = await context.adminClient.from("guest_rate_limits").select("bucket").limit(1);
    if (probe.error) missing.push("guest_access_migration");
  }
  if (missing.length) {
    console.error("guest_initialization_unavailable", { missing });
    return NextResponse.json({ ready: false, code: "backend_unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json({ ready: true }, { headers: { "Cache-Control": "private, no-store" } });
}

