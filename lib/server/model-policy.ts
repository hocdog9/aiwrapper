import "server-only";
import { discoverModels } from "./model-discovery";
import { selectRecentModels } from "./providers";
import { resolveProviderCredential } from "./credentials";
import { ECONOMY_MODELS, defaultModelChoices } from "../model-defaults";
import { modelPricing } from "./model-pricing";
import { quote, serviceState } from "./spending";

import type { AuthenticatedContext } from "./auth";
import type { BillingMode } from "./credentials";
import type { ProviderName } from "./model-pricing";

export type ProviderModelAllowlist = Partial<Record<ProviderName, string[]>>;

export const DEFAULT_MODELS: Record<ProviderName, string> = {
  GPT: process.env.OPENAI_MODEL || ECONOMY_MODELS.GPT,
  Gemini: process.env.GEMINI_MODEL || ECONOMY_MODELS.Gemini,
  Claude: process.env.ANTHROPIC_MODEL || ECONOMY_MODELS.Claude,
};

const ALTERNATIVES: Record<ProviderName, string[]> = {
  GPT: ["gpt-4.1-mini"],
  Gemini: ["gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.5-flash-lite"],
  Claude: ["claude-haiku-4-5", "claude-sonnet-5-5"],
};
const MODEL_LIST_ENV: Record<ProviderName, string> = {
  GPT: "OPENAI_ALLOWED_MODELS", Gemini: "GEMINI_ALLOWED_MODELS", Claude: "ANTHROPIC_ALLOWED_MODELS",
};

export function resolveModelChoices(configured: unknown): Record<ProviderName, string[]> {
  const settings = configured && typeof configured === "object" ? configured as Record<string, unknown> : {};
  return Object.fromEntries((["GPT", "Gemini", "Claude"] as ProviderName[]).map((provider) => {
    const planValue = settings[provider];
    if (planValue !== undefined && !Array.isArray(planValue)) throw new Error("Invalid plan model configuration.");
    const planModels = Array.isArray(planValue) ? planValue : [];
    const environment = process.env[MODEL_LIST_ENV[provider]];
    const candidates = planModels.length ? planModels : environment?.trim()
      ? environment.split(",") : [DEFAULT_MODELS[provider], ...ALTERNATIVES[provider]];
    const models = [...new Set(candidates.filter((model): model is string => typeof model === "string")
      .map((model) => model.trim()).filter((model) => /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,159}$/.test(model)))];
    if (!models.length) throw new Error("No valid models configured for this provider.");
    return [provider, selectRecentModels(models.map(id => ({ id })))];
  })) as Record<ProviderName, string[]>;
}

export async function getModelOptions(
  context: AuthenticatedContext,
  billingMode: BillingMode,
  forceRefresh = false,
) {
  void billingMode;
  const { data: billing, error: billingError } = await context.userClient
    .from("user_billing").select("plan_id").eq("user_id", context.user.id).maybeSingle();
  if (billingError || !billing) throw new Error("Plan model access is unavailable. Apply the billing database migration.");
  const { data: plan, error: planError } = await context.userClient
    .from("plan_catalog").select("allowed_models").eq("plan_id", billing.plan_id).maybeSingle();
  if (planError) throw new Error("Plan model access is unavailable. Apply the billing database migration.");

  const fallback = resolveModelChoices(plan?.allowed_models);
  const configured = plan?.allowed_models as Partial<Record<ProviderName, string[]>> | undefined;
  if (!context.adminClient) throw new Error("Model controls unavailable.");
  const controls = await serviceState(context.adminClient);
  const pricing = modelPricing();
  const costs: Record<string, number> = {};
  const entries = await Promise.all((["GPT", "Gemini", "Claude"] as ProviderName[]).map(async provider => {
    const eligible = (models: string[]) => models.filter(model => {
      const price = controls.rates[provider + ":" + model] ?? pricing[provider]?.[model];
      if (controls.disabled.includes(provider) || controls.disabled.includes("model:" + model) ||
          (controls.low_cost && !price?.economy)) return false;
      try {
        const { pricing: rate } = quote({ provider, model, prompt: "", apiKey: "" }, price);
        costs[provider + ":" + model] = rate.inputMicrosPerMillion + rate.outputMicrosPerMillion;
        return true;
      } catch { return false; }
    }).slice(0, 3);
    // Explicit operator/plan restrictions always take precedence over discovery.
    if (configured?.[provider]?.length || process.env[MODEL_LIST_ENV[provider]]?.trim()) return [provider, eligible(fallback[provider])];
    try {
      const { apiKey } = await resolveProviderCredential(context, provider, billingMode);
      return [provider, eligible(await discoverModels(provider, apiKey, forceRefresh))];
    } catch { return [provider, eligible([ECONOMY_MODELS[provider], ...fallback[provider]])]; }
  }));
  const models: ProviderModelAllowlist = Object.fromEntries(entries);
  return { models, defaults: defaultModelChoices(models, costs) };
}
