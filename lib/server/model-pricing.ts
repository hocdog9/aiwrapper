import "server-only";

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
const standardRates: ModelPricing = {
  GPT: {
    "gpt-5-nano": {
      inputMicrosPerMillion: 50000, outputMicrosPerMillion: 400000, cachedInputMicrosPerMillion: 5000,
      source: "https://developers.openai.com/api/docs/models/gpt-5-nano",
      verifiedAt: "2026-12-25", economy: true, maxExtraMicros: 0,
    },
    "gpt-6-luna": {
      inputMicrosPerMillion: 400000, outputMicrosPerMillion: 1500000, cachedInputMicrosPerMillion: 40000,
      source: "https://developers.openai.com/api/docs/pricing",
      verifiedAt: "2026-12-25", economy: true, maxExtraMicros: 0,
    },
  },
  Gemini: {
    "gemini-2.5-flash-lite": {
      inputMicrosPerMillion: 100000, outputMicrosPerMillion: 400000, cachedInputMicrosPerMillion: 10000,
      source: "https://ai.google.dev/gemini-api/docs/pricing#gemini-2.5-flash-lite",
      verifiedAt: "2026-12-25", economy: true, maxExtraMicros: 0, maxReasoningTokens: 65536,
    },
    "gemini-3.5-flash-lite": {
      inputMicrosPerMillion: 300000, outputMicrosPerMillion: 2500000, cachedInputMicrosPerMillion: 30000,
      source: "https://ai.google.dev/gemini-api/docs/pricing#gemini-3.5-flash-lite",
      verifiedAt: "2026-12-25", economy: true, maxExtraMicros: 0, maxReasoningTokens: 65536,
    },
  },
  Claude: {
    "claude-haiku-5-5": {
      inputMicrosPerMillion: 500000, outputMicrosPerMillion: 2500000, cachedInputMicrosPerMillion: 50000,
      cacheWriteInputMicrosPerMillion: 625000, source: "https://platform.claude.com/docs/en/about-claude/pricing",
      verifiedAt: "2026-12-25", economy: true, maxExtraMicros: 0,
    },
    "claude-haiku-4-5": {
      inputMicrosPerMillion: 1000000, outputMicrosPerMillion: 5000000, cachedInputMicrosPerMillion: 100000,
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

export function estimateProviderCostMicros(provider: ProviderName, model: string, usage: TokenUsage): string | null {
  const rates = modelPricing()[provider]?.[model];
  if (!rates || usage.inputTokens === null || usage.outputTokens === null) return null;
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
