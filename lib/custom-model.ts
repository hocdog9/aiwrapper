import type { ProviderName } from "./server/model-pricing";

const SAFE_MODEL_ID = /^[A-Za-z0-9._:/-]{2,160}$/;

export function isCustomModelId(provider: ProviderName, model: string): boolean {
  if (!SAFE_MODEL_ID.test(model)) return false;
  if (provider === "GPT") return /^(?:gpt-|o[1-9](?:-|$)|chatgpt-|ft:(?:gpt-|o[1-9]))/i.test(model);
  if (provider === "Gemini") return /^(?:gemini-|tunedModels\/)/i.test(model);
  return /^claude-/i.test(model);
}

export function customModelHint(provider: ProviderName): string {
  if (provider === "GPT") return "gpt-… or ft:gpt-…";
  if (provider === "Gemini") return "gemini-… or tunedModels/…";
  return "claude-…";
}
