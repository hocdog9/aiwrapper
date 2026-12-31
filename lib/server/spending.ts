import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ratesForInput, modelPricing, type ProviderPrice, type TokenUsage } from "./model-pricing";
import { ProviderResponseError, buildClaudeRequest, geminiOutputLimit, geminiThinkingConfig, invokeProvider, type ProviderInvocation, type ProviderResult } from "./providers";

export const unavailable = "Merune cannot verify the cost of this model right now. Please choose another model.";
export class SpendingError extends Error {}
export class AccountBudgetError extends SpendingError {
  constructor(readonly period: "daily" | "monthly") {
    super(period === "daily"
      ? "This model call exceeds your remaining daily budget. Try a shorter prompt, fewer models, or wait until midnight UTC."
      : "This model call exceeds your remaining monthly budget. Try a shorter prompt, fewer models, or wait for your billing period to reset.");
  }
}
const valid = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
const ceilMicros = (value: bigint) => (value + BigInt(999999)) / BigInt(1000000);

export function budgetedInput(input: ProviderInvocation): ProviderInvocation {
  if (input.provider === "Claude" && input.model === "claude-haiku-5-5" && !input.maxOutputTokens) {
    return { ...input, adaptiveTokenFloor: 4096 };
  }
  return input;
}

export function quote(input: ProviderInvocation, price: ProviderPrice | undefined) {
  if (!price || !valid(price.inputMicrosPerMillion) || !valid(price.outputMicrosPerMillion) ||
      !price.inputMicrosPerMillion || !price.outputMicrosPerMillion ||
      !valid(price.maxExtraMicros) || !price.source || !price.verifiedAt ||
      (price.cacheWriteInputMicrosPerMillion !== undefined && !valid(price.cacheWriteInputMicrosPerMillion)) ||
      !Number.isFinite(Date.parse(price.verifiedAt)) || Date.parse(price.verifiedAt) > Date.now() ||
      !valid(price.cachedInputMicrosPerMillion) ||
      (input.provider === "Claude" && !valid(price.cacheWriteInputMicrosPerMillion)) ||
      (input.provider === "Gemini" && !valid(price.maxReasoningTokens))) throw new SpendingError(unavailable);
  const claude = input.provider === "Claude" ? buildClaudeRequest(input) : null;
  const images = claude && input.claudeConversation?.length
    ? input.claudeConversation.flatMap(m => m.images ?? []) : input.images ?? [];
  if (images.length && (!valid(price.maxImageTokens) || !price.maxImageTokens)) {
    throw new SpendingError("Image pricing is unavailable for this model. Try a text-only message or choose another model.");
  }
  const text = claude ? JSON.stringify(claude, (key, value) => key === "data" ? "" : value) : input.prompt;
  // Byte bound for text, plus envelope overhead and configured worst-case image and thinking limits.
  const inputBound = Buffer.byteLength(text) + 512 + 64 * (input.claudeConversation?.length ?? 1)
    + images.length * (price.maxImageTokens ?? 0);
  const thinking = input.provider === "Gemini" ? geminiThinkingConfig(input.model) : undefined;
  // Gemini's output cap includes thoughts. Keep an extra allowance for the explicit
  // 2.5 thinking budget and preserve the configured bound for unverified models.
  const extraThinking = Math.max(price.maxReasoningTokens ?? 0,
    thinking && "thinkingBudget" in thinking ? thinking.thinkingBudget : 0);
  const outputBound = claude?.max_tokens ?? (input.provider === "Gemini"
    ? geminiOutputLimit(input) + extraThinking : input.maxOutputTokens ?? 1024);
  const rate = ratesForInput(input.model, price, inputBound);
  const inputRate = Math.max(rate.inputMicrosPerMillion, rate.cachedInputMicrosPerMillion!, rate.cacheWriteInputMicrosPerMillion ?? 0);
  const max = ceilMicros(BigInt(inputBound) * BigInt(inputRate) + BigInt(outputBound) * BigInt(rate.outputMicrosPerMillion))
    + BigInt(price.maxExtraMicros);
  return { max: max.toString(), pricing: { ...rate, inputBound, outputBound } };
}

export function usageCost(price: ProviderPrice, usage: TokenUsage) {
  const { inputTokens, outputTokens, cachedInputTokens, cacheCreationInputTokens = 0 } = usage;
  if (!valid(inputTokens) || !valid(outputTokens) || !valid(cachedInputTokens) ||
      !valid(cacheCreationInputTokens) || cachedInputTokens + cacheCreationInputTokens > inputTokens) return null;
  const regular = inputTokens - cachedInputTokens - cacheCreationInputTokens;
  return (ceilMicros(BigInt(regular) * BigInt(price.inputMicrosPerMillion)
    + BigInt(cachedInputTokens) * BigInt(price.cachedInputMicrosPerMillion!)
    + BigInt(cacheCreationInputTokens) * BigInt(price.cacheWriteInputMicrosPerMillion ?? 0)
    + BigInt(outputTokens) * BigInt(price.outputMicrosPerMillion)) + BigInt(price.maxExtraMicros!)).toString();
}

export async function serviceState(db: SupabaseClient) {
  const { data, error } = await db.from("founder_settings").select("paused,message,disabled,rates,low_cost").single();
  if (error || !data) throw new Error("Service controls unavailable");
  return data as { paused: boolean; message: string; disabled: string[]; rates: Record<string, ProviderPrice>; low_cost: boolean };
}

export function guardedProvider(db: SupabaseClient, user: string, request: string, signal: AbortSignal,
  features: string[], run = invokeProvider) {
  return async (input: ProviderInvocation, attempt: string, validate?: (result: ProviderResult) => void) => {
    signal.throwIfAborted();
    const { provider, model } = input;
    const state = await serviceState(db);
    const price = state.rates?.[provider + ":" + model] ?? modelPricing()[provider]?.[model];
    if (state.paused) throw new SpendingError(state.message);
    const invocation = budgetedInput(input);
    const { max, pricing } = quote(invocation, price);
    const scopes = [...new Set([attempt === "answer" ? "response" : "consensus", ...features])];
    const { data: id, error } = await db.rpc("founder_reserve", {
      p_request: request, p_user: user, p_provider: provider, p_model: model,
      p_attempt: attempt, p_features: scopes, p_max: max, p_pricing: pricing,
    });
    if (error || !id) {
      if (error?.message.includes("SERVICE_DISABLED")) throw new SpendingError(state.message);
      if (error?.message.includes("DAILY_USAGE_BUDGET")) throw new AccountBudgetError("daily");
      if (error?.message.includes("MONTHLY_USAGE_BUDGET")) throw new AccountBudgetError("monthly");
      if (error?.message.includes("DAILY_LIMIT")) throw new SpendingError("Daily request limit reached. Try again after midnight UTC.");
      if (error?.message.includes("SPENDING_LIMIT")) throw new SpendingError("This request exceeds a Merune spending limit. Try fewer models or a lower-cost model.");
      throw new SpendingError("Merune could not reserve usage for this request. Try again later.");
    }
    const abort = new AbortController();
    let polling = false;
    const check = async () => {
      if (polling) return;
      polling = true;
      try {
        const state = await serviceState(db);
        if (state.paused || (state.low_cost && !price?.economy) ||
            state.disabled.some(key => [provider, "model:" + model, ...scopes].includes(key))) abort.abort();
      } catch { abort.abort(); }
      finally { polling = false; }
    };
    const timer = setInterval(check, 2000);
    const combined = AbortSignal.any([signal, abort.signal]);
    const started = Date.now();
    let usage: TokenUsage | undefined;
    let category: string | null = null;
    let dispatched = false;
    try {
      await check();
      combined.throwIfAborted();
      dispatched = true;
      const result = await run({ ...invocation, signal: combined });
      usage = result.usage;
      validate?.(result);
      combined.throwIfAborted();
      return result;
    } catch (error) {
      if (error instanceof ProviderResponseError) usage = error.result.usage;
      category = combined.aborted ? "cancelled" : error instanceof Error && /timeout|timed out/i.test(error.message)
        ? "timeout" : error instanceof ProviderResponseError && error.message.includes("incomplete question batch") ? "incomplete_batch"
        : error instanceof ProviderResponseError ? "empty_response" : error instanceof Error && "status" in error && error.status === 429 ? "rate_limit" : "provider";
      throw error;
    } finally {
      clearInterval(timer);
      const actualRate = usage?.inputTokens != null ? ratesForInput(model, price!, usage.inputTokens) : pricing;
      const outcome = {
        p_id: id, p_status: category === "cancelled" ? "cancelled" : category ? "failed" : "success",
        p_cost: usage ? usageCost(actualRate, usage) : dispatched ? null : 0,
        p_input: usage?.inputTokens ?? null, p_output: usage?.outputTokens ?? null,
        p_cached: usage?.cachedInputTokens ?? null, p_reasoning: usage?.reasoningTokens ?? null,
        p_latency: Date.now() - started, p_category: category,
      };
      let { error: failed } = await db.rpc("founder_finish", {
        ...outcome, p_cache_write: usage?.cacheCreationInputTokens ?? null,
      });
      // Older deployments expose only the original signature.
      if (failed?.code === "PGRST202") {
        const legacy = await db.rpc("founder_finish", outcome);
        failed = legacy.error;
      }
      if (failed) throw new Error("Cost reconciliation pending.");
    }
  };
}
