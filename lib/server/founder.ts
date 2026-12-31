import "server-only";
import { NextRequest } from "next/server";
import { authenticateRequest } from "./auth";
import { quote } from "./spending";
import type { ProviderName, ProviderPrice } from "./model-pricing";

export const cookieName = "merune-founder";
export async function founder(request: NextRequest) {
  const context = await authenticateRequest(request);
  const ids = (process.env.FOUNDER_USER_IDS ?? "").split(",").map(id => id.trim());
  if (!context?.adminClient || context.user.is_anonymous || !ids.includes(context.user.id)) return null;
  return { db: context.adminClient, user: context.user };
}

export async function verifyPassword(email: string, password: string, userId: string) {
  const response = await fetch(new URL("/auth/v1/token?grant_type=password", process.env.NEXT_PUBLIC_SUPABASE_URL), {
    method: "POST", cache: "no-store", redirect: "error",
    headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) return false;
  const result = await response.json();
  return result.user?.id === userId && typeof result.access_token === "string";
}

const scopes = /^(global|guest|free|premium|GPT|Claude|Gemini|consensus|perspective|uploads|retry|model:[a-zA-Z0-9._:/-]{1,160}|user:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;
export function validateControls(change: Record<string, unknown>) {
  if (!change || typeof change !== "object" || !Object.keys(change).length) return false;
  return Object.entries(change).every(([key, value]) => {
    if (key === "paused" || key === "low_cost" || /^(free|premium)_(daily|monthly)_enabled$/.test(key)) return typeof value === "boolean";
    if (key === "rates") {
      if (!value || typeof value !== "object" || Array.isArray(value)) return false;
      return Object.entries(value).every(([name, rate]) => {
        if (!/^(GPT|Claude|Gemini):[a-zA-Z0-9._:/-]{1,160}$/.test(name) || !rate ||
            typeof rate !== "object" || typeof rate.source !== "string" || !rate.source.startsWith("https://") ||
            rate.source.length > 300 || typeof rate.economy !== "boolean" ||
            !Object.keys(rate).every(field => ["source","verifiedAt","economy","maxImageTokens","maxReasoningTokens",
              "maxExtraMicros","inputMicrosPerMillion","outputMicrosPerMillion","cachedInputMicrosPerMillion",
              "cacheWriteInputMicrosPerMillion"].includes(field))) return false;
        const [provider, model] = name.split(":");
        try {
          quote({ provider: provider as ProviderName, model, prompt: "", apiKey: "",
            images: [{ dataUrl: "", mimeType: "image/png" }] }, rate as ProviderPrice);
          return true;
        } catch { return false; }
      });
    }
    if (key === "message") return typeof value === "string" && value.trim().length > 0 && value.length <= 240;
    if (key === "buffer_pct") return Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 100;
    if (/^(free|premium)_(daily|monthly)_micros$/.test(key)) {
      return Number.isSafeInteger(value) && Number(value) > 0 && Number(value) <= 1000000000;
    }
    if (key === "daily_quota") {
      return Number.isInteger(value) && Number(value) > 0 && Number(value) <= 100000;
    }
    if (key === "disabled") return Array.isArray(value) && value.length <= 200 &&
      value.every(scope => typeof scope === "string" && scope !== "global" && scopes.test(scope));
    if (key === "budgets") return value && typeof value === "object" && !Array.isArray(value) &&
      Object.entries(value).every(([scope, limits]) => scopes.test(scope) && Array.isArray(limits) &&
        limits.length === 4 && limits.every(n => Number.isSafeInteger(n) && n > 0 && n <= 1000000000000));
    return false;
  });
}
