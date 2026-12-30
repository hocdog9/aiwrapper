import "server-only";

import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";
import type { ContentBlockParam, ImageBlockParam, MessageParam } from "@anthropic-ai/sdk/resources/messages";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import type { ProviderName, TokenUsage } from "./model-pricing";

export type ImageAttachment = { dataUrl: string; mimeType: string; name?: string };
export type ClaudeConversationMessage = { role: "user" | "assistant"; content: string; images?: ImageAttachment[] };
export type ProviderResult = {
  provider: ProviderName;
  model: string;
  text: string;
  usage: TokenUsage;
  latencyMs: number;
  providerRequestId: string | null;
};

export class ProviderResponseError extends Error {
  constructor(message: string, readonly result: ProviderResult) {
    super(message);
  }
}

const TIMEOUT_MS = 45_000;
const NON_TEXT_MODEL_TERMS = ["embedding", "moderation", "whisper", "tts", "transcribe", "realtime", "image", "audio", "live", "robotics", "computer-use", "deep-research", "codex", "search", "instruct", "customtools"];
const MODEL_MENU_LIMIT = 3;

export type ProviderInvocation = {
  signal?: AbortSignal;
  provider: ProviderName;
  apiKey: string;
  model: string;
  prompt: string;
  images?: ImageAttachment[];
  maxOutputTokens?: number;
  adaptiveTokenFloor?: number;
  claudeConversation?: ClaudeConversationMessage[];
  claudeSystemPrompt?: string;
};

function claudeContent(content: string, images: ImageAttachment[] = []): ContentBlockParam[] {
  const supportedImageTypes = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
  const anthropicImages: ImageBlockParam[] = images.map((image): ImageBlockParam => {
    if (!supportedImageTypes.includes(image.mimeType as typeof supportedImageTypes[number])) {
      throw new Error("Unsupported image type for Claude.");
    }
    return {
      type: "image" as const,
      source: {
        type: "base64" as const,
        media_type: image.mimeType as typeof supportedImageTypes[number],
        data: image.dataUrl.split(",")[1],
      },
    };
  });
  return [...anthropicImages, { type: "text", text: content.trim() || "Review the attached material." }];
}

export function buildClaudeRequest(input: Omit<ProviderInvocation, "provider" | "apiKey">) {
  const usesAdaptiveThinking = /^claude-(?:sonnet|haiku|opus)-(?:[5-9]|[1-9]\d)(?:-|$)/.test(input.model);
  const messages: MessageParam[] = input.claudeConversation?.length
    ? input.claudeConversation.map(message => ({
        role: message.role,
        content: claudeContent(message.content, message.images),
      }))
    : [{ role: "user", content: claudeContent(input.prompt, input.images) }];
  return {
    model: input.model,
    // Claude 5 models use adaptive thinking by default. Thinking counts against
    // max_tokens and can otherwise consume a small budget before any text is emitted.
    max_tokens: usesAdaptiveThinking ? Math.max(input.maxOutputTokens ?? 0, input.adaptiveTokenFloor ?? 16_000) : input.maxOutputTokens ?? 1024,
    stream: false as const,
    ...(usesAdaptiveThinking ? { output_config: { effort: "low" as const } } : {}),
    ...(input.claudeConversation?.length ? {
      cache_control: { type: "ephemeral" as const },
      system: input.claudeSystemPrompt,
    } : {}),
    messages,
  };
}

type ListedModel = { id: string; createdAt?: number };

function versionParts(id: string): number[] {
  const withoutDate = id.replace(/-\d{4}-\d{2}-\d{2}$|-\d{8}$/, "");
  return [...withoutDate.matchAll(/\d+(?:\.\d+)?/g)].flatMap(match => match[0].split(".").map(Number));
}

function undatedModelId(id: string): string {
  return id.replace(/-\d{4}-\d{2}-\d{2}$|-\d{8}$/, "");
}

/** Keep a compact menu of current models, preferring provider timestamps then model versions. */
export function selectRecentModels(entries: ListedModel[], limit = MODEL_MENU_LIMIT): string[] {
  const unique = [...new Map(entries.map(entry => [entry.id, entry])).values()];
  const ids = new Set(unique.map(entry => entry.id));
  const withoutDuplicateSnapshots = unique.filter(entry => {
    const alias = undatedModelId(entry.id);
    return alias === entry.id || !ids.has(alias);
  });
  return withoutDuplicateSnapshots.sort((left, right) => {
    if (left.createdAt && right.createdAt && left.createdAt !== right.createdAt) return right.createdAt - left.createdAt;
    const leftParts = versionParts(left.id);
    const rightParts = versionParts(right.id);
    for (let index = 0; index < Math.max(leftParts.length, rightParts.length); index += 1) {
      const difference = (rightParts[index] ?? 0) - (leftParts[index] ?? 0);
      if (difference) return difference;
    }
    const previewDifference = Number(left.id.includes("preview")) - Number(right.id.includes("preview"));
    return previewDifference || left.id.localeCompare(right.id);
  }).slice(0, limit).map(entry => entry.id);
}

export function safeProviderError(error: unknown): string {
  const candidate = error as { status?: number; statusCode?: number; name?: string; message?: string } | null;
  const status = candidate?.status ?? candidate?.statusCode;
  if (candidate?.message?.startsWith("Claude returned no text")) {
    return "Claude returned an empty response. Try again or choose another model.";
  }
  if (candidate?.message?.startsWith("Gemini returned no text")) {
    if (candidate.message.includes("finish_reason=MAX_TOKENS")) return "Gemini used its output allowance before producing an answer. Try again with a lower-thinking model.";
    if (candidate.message.includes("finish_reason=SAFETY") || !candidate.message.includes("block_reason=none")) return "Gemini did not return an answer because its safety filter stopped the response.";
    return "Gemini returned an empty response. Try again or choose another model.";
  }
  if (status === 401 || status === 403) return "The provider rejected this credential. Check or replace the configured key.";
  if (status === 404) return "The selected model is unavailable to this provider account. Choose another model in Settings.";
  if (status === 503) return "This model is busy. Choose another model in Settings or try again later.";
  if (status === 429) return "The provider rate limit or account quota was reached. Try again later or check provider billing.";
  if (candidate?.name === "AbortError" || candidate?.name === "TimeoutError") return "The provider request timed out. Try again.";
  return "The provider could not complete this request. Try again or check the provider status.";
}

export function geminiThinkingConfig(model: string): { thinkingLevel: ThinkingLevel } | { thinkingBudget: number } | undefined {
  if (model === "gemini-2.5-flash-lite") return { thinkingBudget: 512 };
  const major = Number(model.match(/^gemini-(\d+)/i)?.[1]);
  return major >= 3 ? { thinkingLevel: ThinkingLevel.LOW } : undefined;
}

export function geminiOutputLimit(input: Pick<ProviderInvocation, "maxOutputTokens">) {
  return Math.max(4096, input.maxOutputTokens ?? 0);
}

export function describeGeminiEmptyResponse(response: {
  candidates?: Array<{ finishReason?: string }>;
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { thoughtsTokenCount?: number; candidatesTokenCount?: number };
}): Error {
  const finishReason = response.candidates?.[0]?.finishReason ?? "none";
  const blockReason = response.promptFeedback?.blockReason ?? "none";
  const thoughts = response.usageMetadata?.thoughtsTokenCount ?? 0;
  const candidates = response.usageMetadata?.candidatesTokenCount ?? 0;
  return new Error(`Gemini returned no text (finish_reason=${finishReason}, block_reason=${blockReason}, thoughts_tokens=${thoughts}, candidate_tokens=${candidates})`);
}

export function extractClaudeText(content: ReadonlyArray<{ type: string; text?: string }>): string {
  return content
    .filter((block) => block.type === "text")
    .map((block) => block.text?.trim() ?? "")
    .filter(Boolean)
    .join("\n")
    .trim();
}

export function describeClaudeEmptyResponse(
  content: ReadonlyArray<{ type: string }>,
  stopReason: string | null,
): Error {
  const contentTypes = content.map((block) => block.type).join(",") || "none";
  return new Error(`Claude returned no text (stop_reason=${stopReason ?? "unknown"}, content_types=${contentTypes})`);
}

export async function invokeProvider(input: ProviderInvocation): Promise<ProviderResult> {
  const start = Date.now();
  const images = input.images ?? [];
  if (input.provider === "GPT") {
    const client = new OpenAI({ apiKey: input.apiKey, timeout: TIMEOUT_MS, maxRetries: 0 });
    const response = await client.responses.create({
      model: input.model,
      max_output_tokens: input.maxOutputTokens ?? 1024,
      input: images.length
        ? [{ role: "user", content: [{ type: "input_text", text: input.prompt }, ...images.map((image) => ({ type: "input_image" as const, image_url: image.dataUrl, detail: "low" as const }))] }]
        : input.prompt,
      ...(/^(gpt-5|gpt-6|o[1-9])/.test(input.model) ? {} : { temperature: 0.4 }),
    }, { signal: input.signal });
    return {
      provider: input.provider, model: input.model, text: response.output_text || "",
      usage: { inputTokens: response.usage?.input_tokens ?? null, outputTokens: response.usage?.output_tokens ?? null, cachedInputTokens: response.usage?.input_tokens_details?.cached_tokens ?? null, reasoningTokens: response.usage?.output_tokens_details?.reasoning_tokens ?? null },
      latencyMs: Date.now() - start, providerRequestId: response.id ?? null,
    };
  }

  if (input.provider === "Gemini") {
    const client = new GoogleGenAI({ apiKey: input.apiKey, httpOptions: { timeout: TIMEOUT_MS, retryOptions: { attempts: 1 } } });
    const response = await client.models.generateContent({
      model: input.model,
      contents: [{ role: "user", parts: [{ text: input.prompt }, ...images.map((image) => ({ inlineData: { mimeType: image.mimeType, data: image.dataUrl.split(",")[1] } }))] }],
      config: {
        abortSignal: input.signal,
        maxOutputTokens: geminiOutputLimit(input),
        temperature: 0.4,
        ...(geminiThinkingConfig(input.model) ? { thinkingConfig: geminiThinkingConfig(input.model) } : {}),
      },
    });
    const text = response.text || "";
    if (!text.trim()) throw describeGeminiEmptyResponse(response);
    return {
      provider: input.provider, model: input.model, text,
      usage: { inputTokens: response.usageMetadata?.promptTokenCount ?? null, outputTokens: response.usageMetadata?.candidatesTokenCount == null ? null : response.usageMetadata.candidatesTokenCount + (response.usageMetadata.thoughtsTokenCount ?? 0), cachedInputTokens: response.usageMetadata?.cachedContentTokenCount ?? null, reasoningTokens: response.usageMetadata?.thoughtsTokenCount ?? null },
      latencyMs: Date.now() - start, providerRequestId: response.responseId ?? null,
    };
  }

  const client = new Anthropic({ apiKey: input.apiKey, timeout: TIMEOUT_MS, maxRetries: 0 });
  const response = await client.messages.create(buildClaudeRequest(input), { signal: input.signal });
  const cacheReadTokens = response.usage.cache_read_input_tokens ?? 0;
  const cacheCreationTokens = response.usage.cache_creation_input_tokens ?? 0;
  const text = extractClaudeText(response.content);
  const result: ProviderResult = {
    provider: input.provider,
    model: input.model,
    text,
    usage: {
      inputTokens: response.usage.input_tokens + cacheReadTokens + cacheCreationTokens,
      outputTokens: response.usage.output_tokens,
      cachedInputTokens: cacheReadTokens,
      cacheCreationInputTokens: cacheCreationTokens,
    },
    latencyMs: Date.now() - start, providerRequestId: response.id ?? null,
  };
  if (!text) {
    throw new ProviderResponseError(describeClaudeEmptyResponse(response.content, response.stop_reason).message, result);
  }
  return result;
}

export async function listTextModels(provider: ProviderName, apiKey: string): Promise<string[]> {
  const models: ListedModel[] = [];
  if (provider === "GPT") {
    const client = new OpenAI({ apiKey, timeout: 10_000, maxRetries: 0 });
    for await (const model of client.models.list()) {
      if (/^(gpt-|o[1-9](?:-|$)|chatgpt-)/i.test(model.id) && !NON_TEXT_MODEL_TERMS.some((term) => model.id.toLowerCase().includes(term))) models.push({ id: model.id, createdAt: model.created });
    }
  } else if (provider === "Gemini") {
    const client = new GoogleGenAI({ apiKey, httpOptions: { timeout: 10_000, retryOptions: { attempts: 1 } } });
    for await (const model of await client.models.list()) {
      const modelId = model.name?.replace(/^models\//, "");
      if (modelId?.startsWith("gemini-") && !NON_TEXT_MODEL_TERMS.some(term => modelId.toLowerCase().includes(term)) && model.supportedActions?.includes("generateContent")) models.push({ id: modelId });
    }
  } else {
    const client = new Anthropic({ apiKey, timeout: 10_000, maxRetries: 0 });
    for await (const model of client.models.list()) {
      if (model.id.startsWith("claude-") && !NON_TEXT_MODEL_TERMS.some((term) => model.id.toLowerCase().includes(term))) models.push({ id: model.id, createdAt: Date.parse(model.created_at) });
    }
  }
  return selectRecentModels(models, models.length);
}
