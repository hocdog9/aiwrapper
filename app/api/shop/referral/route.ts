import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { INVITE_REWARD_CREDITS } from "@/lib/shop";
import { authenticateRequest } from "@/lib/server/auth";

const CODE_PATTERN = /^[A-Za-z0-9_-]{12,32}$/;

function unavailable() {
  return NextResponse.json({ error: "Referrals are temporarily unavailable." }, { status: 503 });
}

export async function GET(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  if (context.user.is_anonymous) return NextResponse.json({ error: "Create an account to invite friends." }, { status: 403 });
  if (!context.adminClient) return unavailable();

  const existing = await context.adminClient.from("shop_referral_codes")
    .select("code").eq("user_id", context.user.id).maybeSingle();
  if (existing.error) return unavailable();

  let code = existing.data?.code as string | undefined;
  if (!code) {
    for (let attempt = 0; attempt < 3 && !code; attempt += 1) {
      const candidate = randomBytes(12).toString("base64url");
      const inserted = await context.adminClient.from("shop_referral_codes")
        .insert({ user_id: context.user.id, code: candidate }).select("code").single();
      if (!inserted.error) code = inserted.data.code;
      else if (inserted.error.code !== "23505") return unavailable();
      else {
        const concurrent = await context.adminClient.from("shop_referral_codes")
          .select("code").eq("user_id", context.user.id).maybeSingle();
        if (concurrent.error) return unavailable();
        code = concurrent.data?.code;
      }
    }
  }
  if (!code) return unavailable();

  const referrals = await context.adminClient.from("shop_referrals")
    .select("credits_awarded").eq("referrer_user_id", context.user.id);
  if (referrals.error) return unavailable();
  const earned = (referrals.data ?? []).reduce((total, item) => total + Number(item.credits_awarded || 0), 0);

  return NextResponse.json({
    code,
    rewardCredits: INVITE_REWARD_CREDITS,
    invitedCount: referrals.data?.length ?? 0,
    creditsEarned: earned,
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  const context = await authenticateRequest(request);
  if (!context) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  if (context.user.is_anonymous) return NextResponse.json({ error: "Create an account before using an invite." }, { status: 403 });
  if (!context.adminClient) return unavailable();

  const body = await request.json().catch(() => ({}));
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (!CODE_PATTERN.test(code)) return NextResponse.json({ error: "This invite link is invalid." }, { status: 400 });

  const { data, error } = await context.adminClient.rpc("claim_shop_referral", {
    p_referred_user_id: context.user.id,
    p_code: code,
    p_reward: INVITE_REWARD_CREDITS,
  });
  if (error) return unavailable();
  const result = data as { status?: string; credits?: number } | null;
  if (result?.status === "invalid") return NextResponse.json({ error: "This invite link is invalid." }, { status: 404 });
  if (result?.status === "self_referral") return NextResponse.json({ error: "You can’t use your own invite link." }, { status: 409 });
  if (result?.status === "ineligible") return NextResponse.json({ error: "Invite rewards are available for new accounts." }, { status: 409 });
  if (result?.status === "already_claimed") return NextResponse.json({ claimed: false, status: "already_claimed" });
  if (result?.status !== "awarded") return unavailable();
  return NextResponse.json({ claimed: true, status: "awarded", credits: result.credits });
}
