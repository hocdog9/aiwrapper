type Provider = "GPT" | "Gemini" | "Claude";
// Offline fallbacks only. Live catalogs determine which models are actually selectable.
export const ECONOMY_MODELS: Record<Provider, string> = {
  GPT: "gpt-5-nano", Gemini: "gemini-2.5-flash-lite", Claude: "claude-haiku-5-5",
};
// Standard USD / million text tokens, verified 2026-11-28 against provider pricing.
// https://developers.openai.com/api/docs/pricing
// https://ai.google.dev/gemini-api/docs/pricing
// https://platform.claude.com/docs/en/about-claude/pricing
// Equal input/output weighting is a default estimate, not a per-request cost guarantee.
export const TEXT_RATES: Record<string, [number, number]> = {
  "gpt-5-nano": [.05, .4], "gpt-6-luna": [.4, 1.5],
  "gpt-4o-mini": [.15, .6], "gpt-4.1-mini": [.4, 1.6],
  "gemini-2.5-flash-lite": [.1, .4], "gemini-3.5-flash-lite": [.3, 2.5],
  "claude-haiku-5-5": [.1, .5], "claude-sonnet-5-5": [2, 10], "claude-haiku-4-5": [1, 5],
};
export function defaultModelChoices(allowed: Partial<Record<Provider, string[]>>, costs: Record<string, number> = {}) {
  return Object.fromEntries((Object.keys(ECONOMY_MODELS) as Provider[]).map(provider => {
    const choices = allowed[provider] ?? [];
    const cost = (id: string) => {
      const base = id.replace(/-\d{4}-\d{2}-\d{2}$|-\d{8}$/, "");
      const rates = TEXT_RATES[base];
      if (costs[provider + ":" + id] !== undefined) return costs[provider + ":" + id];
      return rates ? rates[0] + rates[1] : Infinity;
    };
    const sorted = [...choices].sort((a, b) => cost(a) - cost(b) || a.localeCompare(b, undefined, { numeric: true }));
    return [provider, sorted[0] ?? ECONOMY_MODELS[provider]];
  })) as Record<Provider, string>;
}
