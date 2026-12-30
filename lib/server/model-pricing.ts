import "server-only";
import { TEXT_RATES } from "../model-defaults";

export type ProviderName = "GPT" | "Gemini" | "Claude";
export type ProviderPrice = {
  economy?: boolean;
  source?: string;
  verifiedAt?: string;
  maxImageTokens?: number;
  maxReasoningTokens?: number;
  maxExtraMicros?: number;
  inputMicrosPerMillion: number;
  outputMicrosPerMillion: number;
  cachedInputMicrosPerMillion?: number;
  cacheWriteInputMicrosPerMillion?: number;
};
export type ModelPricing = Partial<Record<ProviderName, Record<string, ProviderPrice>>>;

export type TokenUsage = {
  reasoningTokens?: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  cachedInputTokens: number | null;
  cacheCreationInputTokens?: number | null;
};

// Standard direct API text rates. Use the higher tier for long-context models.
// Images require a separate operator-verified ceiling.
function textRates(model: string) {
  const [input, output] = TEXT_RATES[model];
  return { inputMicrosPerMillion: Math.round(input * 1e6), outputMicrosPerMillion: Math.round(output * 1e6) };
}

const standardRates: ModelPricing = {
  GPT: {
    "gpt-5-nano": {
      ...textRates("gpt-5-nano"), cachedInputMicrosPerMillion: 5000,
      source: "https://developers.openai.com/api/docs/models/gpt-5-nano",
      verifiedAt: "2026-12-25", economy: true, maxExtraMicros: 0,
    },
    "gpt-6-luna": {
      ...textRates("gpt-6-luna"), cachedInputMicrosPerMillion: 40000,
      source: "https://developers.openai.com/api/docs/pricing",
      verifiedAt: "2026-12-25", economy: true, maxExtraMicros: 0,
    },
  },
  Gemini: {
    "gemini-2.5-flash-lite": {
      ...textRates("gemini-2.5-flash-lite"), cachedInputMicrosPerMillion: 10000,
      source: "https://ai.google.dev/gemini-api/docs/pricing#gemini-2.5-flash-lite",
      verifiedAt: "2026-12-25", economy: true, maxExtraMicros: 0, maxReasoningTokens: 512,
    },
    "gemini-3.5-flash-lite": {
      ...textRates("gemini-3.5-flash-lite"), cachedInputMicrosPerMillion: 30000,
      source: "https://ai.google.dev/gemini-api/docs/pricing#gemini-3.5-flash-lite",
      verifiedAt: "2026-12-25", economy: true, maxExtraMicros: 0, maxReasoningTokens: 0,
    },
  },
  Claude: {
    "claude-sonnet-5-5": {
      ...textRates("claude-sonnet-5-5"), cachedInputMicrosPerMillion: 100000,
      cacheWriteInputMicrosPerMillion: 2500000, source: "https://platform.claude.com/docs/en/about-claude/pricing",
      verifiedAt: "2026-12-30", economy: false, maxExtraMicros: 0,
    },
    "claude-haiku-5-5": {
      inputMicrosPerMillion: 500000, outputMicrosPerMillion: 2500000, cachedInputMicrosPerMillion: 50000,
      cacheWriteInputMicrosPerMillion: 625000, source: "https://platform.claude.com/docs/en/about-claude/pricing",
      verifiedAt: "2026-12-30", economy: true, maxExtraMicros: 0,
    },
    "claude-haiku-4-5": {
      ...textRates("claude-haiku-4-5"), cachedInputMicrosPerMillion: 100000,
      cacheWriteInputMicrosPerMillion: 1250000, source: "https://platform.claude.com/docs/en/about-claude/pricing",
      verifiedAt: "2026-12-25", economy: false, maxExtraMicros: 0,
    },
  },
};

export function modelPricing(): ModelPricing {
  const raw = process.env.MODEL_PRICING_JSON;
  if (!raw) return standardRates;
  try {
    const parsed = JSON.parse(raw) as ModelPricing;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return {
      GPT: { ...standardRates.GPT, ...parsed.GPT },
      Gemini: { ...standardRates.Gemini, ...parsed.Gemini },
      Claude: { ...standardRates.Claude, ...parsed.Claude },
    };
  } catch {
    return {};
  }
}

// Reserve the higher tier unless the prompt bound fits the short tier. Settle using actual input.
export function ratesForInput(model: string, price: ProviderPrice, tokens: number): ProviderPrice {
  if (model !== "claude-haiku-5-5" || tokens > 100_000 || price !== standardRates.Claude![model]) return price;
  return { ...price, ...textRates(model), cachedInputMicrosPerMillion: 10000, cacheWriteInputMicrosPerMillion: 125000 };
}

export function estimateProviderCostMicros(provider: ProviderName, model: string, usage: TokenUsage): string | null {
  const price = modelPricing()[provider]?.[model];
  if (!price || usage.inputTokens === null || usage.outputTokens === null) return null;
  const rates = ratesForInput(model, price, usage.inputTokens);
  if (!Number.isSafeInteger(rates.inputMicrosPerMillion) || rates.inputMicrosPerMillion < 0
    || !Number.isSafeInteger(rates.outputMicrosPerMillion) || rates.outputMicrosPerMillion < 0) return null;

  const cachedTokens = usage.cachedInputTokens ?? 0;
  const cacheCreationTokens = usage.cacheCreationInputTokens ?? 0;
  if (cachedTokens > 0 && (!Number.isSafeInteger(rates.cachedInputMicrosPerMillion)
    || rates.cachedInputMicrosPerMillion! < 0)) return null;
  if (cacheCreationTokens > 0 && (!Number.isSafeInteger(rates.cacheWriteInputMicrosPerMillion)
    || rates.cacheWriteInputMicrosPerMillion! < 0)) return null;
  const regularInputTokens = Math.max(0, usage.inputTokens - cachedTokens - cacheCreationTokens);
  const totalMicros = BigInt(regularInputTokens) * BigInt(rates.inputMicrosPerMillion)
    + BigInt(cachedTokens) * BigInt(rates.cachedInputMicrosPerMillion ?? 0)
    + BigInt(cacheCreationTokens) * BigInt(rates.cacheWriteInputMicrosPerMillion ?? 0)
    + BigInt(usage.outputTokens) * BigInt(rates.outputMicrosPerMillion);
  return ((totalMicros + BigInt("500000")) / BigInt("1000000")).toString();
}
