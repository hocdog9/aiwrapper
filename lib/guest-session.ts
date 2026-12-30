import type { SupabaseClient } from "@supabase/supabase-js";

export type GuestInitializationPhase = "loading" | "ready" | "failed";
export type GuestFailureCode = "anonymous_disabled" | "rate_limited" | "backend_unavailable" | "network" | "verification_failed" | "signup_link";

export class GuestInitializationError extends Error {
  constructor(public readonly code: GuestFailureCode) {
    super(guestFailureMessage(code));
    this.name = "GuestInitializationError";
  }
}

export function guestFailureCode(error: unknown): GuestFailureCode {
  const candidate = error as { code?: string; status?: number; message?: string } | null;
  const code = candidate?.code?.toLowerCase() ?? "";
  const message = candidate?.message?.toLowerCase() ?? "";
  if (code === "captcha_failed" || message.includes("captcha")) return "verification_failed";
  if (code.includes("anonymous_provider_disabled") || message.includes("anonymous sign-ins are disabled") || message.includes("anonymous provider is disabled")) return "anonymous_disabled";
  if (candidate?.status === 429 || code.includes("rate_limit") || message.includes("rate limit")) return "rate_limited";
  if (typeof navigator !== "undefined" && !navigator.onLine) return "network";
  return "backend_unavailable";
}

export function guestFailureMessage(code: GuestFailureCode): string {
  if (code === "signup_link") return "We couldn’t sign you in with this link. Try signing in or request a new verification email.";
  if (code === "verification_failed") return "Verification failed. Allow Cloudflare Turnstile in your browser and try again.";
  if (code === "anonymous_disabled") return "Guest access is not enabled. Sign in to use the Free plan.";
  if (code === "rate_limited") return "Guest access is temporarily busy. Please wait a moment and retry, or sign in.";
  if (code === "network") return "Guest access could not connect. Check your connection and retry.";
  return "Guest access is unavailable right now. Retry or sign in.";
}

export async function restoreBrowserSession(auth: Pick<SupabaseClient["auth"], "initialize" | "getSession">, fromSignup: boolean) {
  // getSession waits for initialization but does not report errors from the email callback.
  const { error: callbackError } = await auth.initialize();
  if (fromSignup && callbackError) throw new GuestInitializationError("signup_link");
  const { data, error } = await auth.getSession();
  if (fromSignup && (error || !data.session || data.session.user.is_anonymous)) {
    throw new GuestInitializationError("signup_link");
  }
  if (error) throw new GuestInitializationError(guestFailureCode(error));
  return data.session;
}
