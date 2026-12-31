import { reviewConflicts } from "./conflict-review";
import "server-only";
import { buildAnswerPrompt, CLAUDE_ANSWER_SYSTEM_PROMPT, comparisonEvidence, currentQuestion } from "../conversation-prompt";
import { batchOutputTokens, hasCompleteNumberedAnswers, numberedQuestionCount } from "../question-batch";

import { readSynthesis, consolidationPrompt, finalResponseErrors, repairComparison } from "./synthesis";
import { requestFingerprint } from "./request-fingerprint";
import { logProviderError, providerErrorDetails } from "./provider-diagnostics";

import { NextRequest, NextResponse } from "next/server";
import { recentChatContext, MAX_CONTEXT_MESSAGES, MAX_MESSAGE_CHARACTERS } from "@/lib/chat-context";
import { comparisonPrompt, type AnswerComparison } from "@/lib/answer-comparison";
import { enforceGuestLimits } from "./guest-limits";
import { authenticateRequest } from "./auth";
import { getBillingMode, resolveProviderCredential, type BillingMode } from "./credentials";
import { estimateProviderCostMicros, type ProviderName, type TokenUsage } from "./model-pricing";
import { ProviderResponseError, safeProviderError, type ProviderResult, type ImageAttachment } from "./providers";
import { AccountBudgetError, guardedProvider, serviceState, SpendingError } from "./spending";
import { getModelOptions } from "./model-policy";
import { applyModelPerspective, MODEL_PERSPECTIVE_LABELS, normalizeModelPerspective, perspectiveItemId, type ModelPerspective } from "../model-perspective";
import { normalizeCustomMode } from "../custom-mode";
import { CUSTOM_MODE_ITEM_ID, SMART_ROUTING_ITEM_ID } from "../shop";
import { classifySmartRoute, selectSmartModel, type ModelMeasurement } from "../smart-routing";
import { hasCurrentLegalAcceptance } from "./legal-acceptance";
import { hasFileAttachments, UPLOADS_REQUIRE_PREMIUM } from "../file-attachments";
import { modelLimit } from "../workspace-limits";

type ChatMessage = { role: string; content: string; images?: ImageAttachment[] };
type ProviderChoice = { enabled?: boolean; model?: string; perspective?: ModelPerspective };
type RequestSettings = Partial<Record<ProviderName, ProviderChoice>> & { smartRouting?: boolean };
type SafeProviderError = { provider: string; message: string };

const PROVIDERS: ProviderName[] = ["GPT", "Gemini", "Claude"];
const MAX_IMAGES = 4;
const MAX_TOTAL_IMAGE_BYTES = 3 * 1024 * 1024;


type ConsensusPayload = {
  consensus: string;
  agreementScore: number | null;
  summary: string;
  agreements: string[];
  disagreements: string[];
  confidenceNote: string;
  claims: never[];
  comparison?: AnswerComparison;
  attemptedProviderCount?: number;
  responses: Array<{ provider: ProviderName; content: string }>;
  errors: SafeProviderError[];
  requestId: string;
  budgetLimit?: "daily" | "monthly";
};

function safeErrorResponse(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

function premiumRequired(error: string) {
  return NextResponse.json({ error, upgradeRequired: true }, { status: 403 });
}

function mapDatabaseError(error: { message?: string; code?: string }): { message: string; status: number } {
  const message = error.message ?? "";
  if (message.includes("INVALID_RETRY")) return { message: "This free retry does not match an incomplete request. Send a new question instead.", status: 409 };
  if (message.includes("RETRY_ALREADY_USED")) return { message: "This response has already been retried. Please use the latest attempt.", status: 409 };
  if (message.includes("AUTH_REQUIRED") || error.code === "28000") return { message: "Sign in to use Merune.", status: 401 };
  if (message.includes("NO_CREDITS")) return { message: "You’ve reached your monthly limit. Add extra usage in Settings or wait for your allowance to reset.", status: 402 };
  if (message.includes("PLAN_LIMIT")) return { message: "This subscription is not active. Update your billing details to continue.", status: 402 };
  if (message.includes("RATE_LIMITED_5_SECONDS")) return { message: "Please wait 5 seconds between requests.", status: 429 };
  if (message.includes("RATE_LIMITED")) return { message: "Request limit reached. Wait a minute and try again.", status: 429 };
  if (message.includes("CONCURRENCY_LIMIT")) return { message: "You already have the maximum number of Merune requests processing. Wait for one to finish.", status: 429 };
  if (message.includes("REQUEST_IN_PROGRESS")) return { message: "This request is already processing. Wait for it to finish.", status: 409 };
  if (message.includes("REQUEST_ALREADY_PROCESSED")) return { message: "This request was already processed. Start a new request to try again.", status: 409 };
  return { message: "Billing is unavailable. Confirm that the latest Supabase migration was applied.", status: 503 };
}

export function cleanMessages(value: unknown): { messages: ChatMessage[]; error?: string } {
  if (!Array.isArray(value) || !value.length) return { messages: [], error: "Add a message before sending." };
  const recentValues = value.slice(-MAX_CONTEXT_MESSAGES);

  const messages: ChatMessage[] = [];
  let totalImages = 0;
  let totalImageBytes = 0;
  for (const item of recentValues) {
    if (!item || typeof item !== "object") return { messages: [], error: "Invalid message payload." };
    const role = item.role === "assistant" ? "assistant" : item.role === "user" ? "user" : "";
    if (!role || typeof item.content !== "string") return { messages: [], error: "Invalid message payload." };
    const content = item.content.trim();
    if (content.length > MAX_MESSAGE_CHARACTERS) return { messages: [], error: "The message and document text exceed 100,000 characters. Please shorten the upload." };
    const rawImages = Array.isArray(item.images)
      ? item.images
      : item.image && typeof item.image === "object"
        ? [item.image]
        : [];
    totalImages += rawImages.length;
    if (totalImages > MAX_IMAGES) return { messages: [], error: `Attach no more than ${MAX_IMAGES} images per request.` };
    const images: ImageAttachment[] = [];
    for (const image of rawImages) {
      if (typeof image?.dataUrl !== "string" || typeof image?.mimeType !== "string" || !image.dataUrl.startsWith(`data:${image.mimeType};base64,`)) {
        return { messages: [], error: "An attached image is invalid." };
      }
      const base64 = image.dataUrl.split(",", 2)[1] ?? "";
      totalImageBytes += Math.floor(base64.length * 3 / 4);
      if (!base64 || totalImageBytes > MAX_TOTAL_IMAGE_BYTES) return { messages: [], error: "Attached images must total less than 3 MB." };
      if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(image.mimeType)) return { messages: [], error: "Use a PNG, JPEG, WebP, or GIF image." };
      images.push({ dataUrl: image.dataUrl, mimeType: image.mimeType, ...(typeof image.name === "string" ? { name: image.name.slice(0, 200) } : {}) });
    }
    messages.push({ role, content, images });
  }
  return { messages: recentChatContext(messages) };
}


export function makeResponse(responses: Array<{ provider: ProviderName; content: string }>, errors: SafeProviderError[], requestId: string): ConsensusPayload {
  if (responses.length === 1) {
    return {
      consensus: responses[0].content,
      agreementScore: null,
      summary: "Single-model answer",
      agreements: [], disagreements: [], claims: [],
      confidenceNote: "One provider answered. No model comparison was performed.",
      responses, errors, requestId,
    };
  }
  return {
    consensus: "A consolidated answer could not be generated. You can review the individual answers below or retry.",
    agreementScore: null, summary: "Comparison unavailable",
    agreements: [], disagreements: [], claims: [],
    confidenceNote: "The answers have not been compared. Review the individual responses.",
    responses, errors, requestId,
  };
}

async function recordUsage(input: {
  context: NonNullable<Awaited<ReturnType<typeof authenticateRequest>>>;
  requestId: string;
  conversationId: string;
  billingMode: BillingMode;
  provider: ProviderName;
  model: string;
  callKind: "response" | "synthesis";
  status: "success" | "failed";
  usage?: TokenUsage;
  latencyMs: number;
  providerRequestId?: string | null;
}) {
  const usage = input.usage ?? { inputTokens: null, outputTokens: null, cachedInputTokens: null };
  const { error } = await input.context.adminClient!.from("usage_events").upsert({
    user_id: input.context.user.id,
    request_id: input.requestId,
    conversation_id: input.conversationId,
    provider: input.provider,
    model: input.model,
    billing_mode: input.billingMode,
    call_kind: input.callKind,
    input_tokens: usage.inputTokens,
    output_tokens: usage.outputTokens,
    cached_input_tokens: usage.cachedInputTokens,
    estimated_provider_cost_micros: input.billingMode === "managed"
      ? estimateProviderCostMicros(input.provider, input.model, usage)
      : null,
    credits_charged: 0,
    status: input.status,
    latency_ms: input.latencyMs,
    provider_request_id: input.providerRequestId ?? null,
  }, { onConflict: "request_id,provider,call_kind" });
  if (error) throw new Error("Usage ledger could not record this provider call.");
}

export async function processConsensusRequest(request: NextRequest, onPhase?: (phase: "providers" | "synthesis") => void, signal: AbortSignal = request.signal): Promise<NextResponse> {
  let context;
  try {
    context = await authenticateRequest(request);
  } catch (error) {
    console.error("generation_auth_failed", providerErrorDetails(error));
    return safeErrorResponse("Could not connect to your account. Please try again shortly.", 503);
  }
  if (!context) return safeErrorResponse("Sign in to use Merune.", 401);
  if (!context.adminClient) return safeErrorResponse("Server setup is incomplete: configure SUPABASE_SERVICE_ROLE_KEY before serving model requests.", 503);
  try {
    if (!await hasCurrentLegalAcceptance(context.adminClient, context.user.id)) {
      return safeErrorResponse("Accept the current Terms of Service before sending a message.", 403);
    }
  } catch (error) {
    console.error("legal_acceptance_lookup_failed", providerErrorDetails(error));
    return safeErrorResponse("Terms acceptance is temporarily unavailable. Please try again shortly.", 503);
  }
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 4_500_000) return safeErrorResponse("The request is too large. Reduce prompt or image size.", 413);

  let reservedRequestId: string | null = null;
  try {
    const body = await request.json().catch(() => ({}));
    const requestId = typeof body.requestId === "string" ? body.requestId : "";
    const retryOf = typeof body.retryOf === "string" ? body.retryOf : null;
    if (retryOf && !/^[0-9a-f-]{36}$/i.test(retryOf)) return safeErrorResponse("Invalid retry reference.", 400);
    const conversationId = typeof body.conversationId === "string" ? body.conversationId : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) return safeErrorResponse("A valid request ID is required.", 400);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(conversationId)) return safeErrorResponse("A valid conversation ID is required.", 400);
    const cleaned = cleanMessages(body.messages);
    if (cleaned.error) return safeErrorResponse(cleaned.error, 400);

    const requestSettings = body.settings && typeof body.settings === "object" ? body.settings as RequestSettings : {};
    const selectedProviders = PROVIDERS.filter((provider) => requestSettings[provider]?.enabled !== false);
    if (selectedProviders.length === 0) return safeErrorResponse("Choose at least one provider in Settings.", 400);
    const controls = await serviceState(context.adminClient);
    if (controls.paused || controls.disabled.includes("user:" + context.user.id) ||
        (context.user.is_anonymous && controls.disabled.includes("guest"))) return safeErrorResponse(controls.message, 503);

    const smartRouting = requestSettings.smartRouting === true;
    const uploads = hasFileAttachments(cleaned.messages);
    const routedModels: Partial<Record<ProviderName, string>> = {};
    const selectedPerspectives = selectedProviders.map(provider => normalizeModelPerspective(requestSettings[provider]?.perspective));
    const { data: workspace, error: workspaceError } = await context.userClient.rpc("workspace_status", { p_conversation: conversationId });
    if (workspaceError || !workspace) return safeErrorResponse("Workspace access is temporarily unavailable.", 503);
    if (!workspace.canChat) return premiumRequired("This chat is outside your plan limit. Open an available chat or upgrade to Premium.");
    const premium = !context.user.is_anonymous && workspace.premium === true;
    const limit = modelLimit(premium);
    if (selectedProviders.length > limit) {
      return premiumRequired(`Free includes up to ${limit} models per question. Upgrade to Premium to compare all three.`);
    }
    if (!premium) {
      if (uploads) return premiumRequired(UPLOADS_REQUIRE_PREMIUM);
      if (smartRouting) return premiumRequired("Smart Routing requires an active Premium subscription.");
      if (selectedPerspectives.some(mode => mode !== "standard")) {
        return premiumRequired("Custom perspectives require an active Premium subscription. Choose Standard to continue.");
      }
    }
    const billingMode = await getBillingMode(context);
    const { models: modelAllowlist, defaults } = await getModelOptions(context, billingMode);
    if (smartRouting) {
      const ownership = await context.adminClient.from("shop_purchases").select("item_id")
        .eq("user_id", context.user.id).eq("item_id", SMART_ROUTING_ITEM_ID).maybeSingle();
      if (ownership.error || !ownership.data) return safeErrorResponse("Unlock Smart Routing in Rewards before using it.", 403);
      const history = await context.adminClient.from("usage_events").select("provider, model, status, latency_ms")
        .eq("user_id", context.user.id).eq("call_kind", "response").order("created_at", { ascending: false }).limit(300);
      if (history.error) return safeErrorResponse("Smart Routing performance history is temporarily unavailable.", 503);
      const routeKind = classifySmartRoute(currentQuestion(cleaned.messages));
      for (const provider of selectedProviders) {
        const available = modelAllowlist?.[provider] ?? [defaults[provider]];
        const measurements = (history.data ?? []).filter(row => row.provider === provider && (row.status === "success" || row.status === "failed"))
          .map(row => ({ model: row.model, status: row.status, latencyMs: row.latency_ms } as ModelMeasurement));
        routedModels[provider] = selectSmartModel(available, routeKind, measurements);
      }
    }
    for (const provider of selectedProviders) {
      const selectedModel = routedModels[provider] ?? (typeof requestSettings[provider]?.model === "string"
        ? requestSettings[provider]!.model!
        : defaults[provider]);
      if (modelAllowlist && !modelAllowlist[provider]?.includes(selectedModel)) {
        return safeErrorResponse(`${selectedModel} is unavailable. Open Models and choose an available version for ${provider}.`, 403);
      }
      if (controls.disabled.includes(provider) || controls.disabled.includes("model:" + selectedModel)) {
        return safeErrorResponse(controls.message, 503);
      }
    }
    const features = [
      ...(selectedProviders.length > 1 ? ["consensus"] : []),
      ...(selectedPerspectives.some(mode => mode !== "standard") ? ["perspective"] : []),
      ...(uploads ? ["uploads"] : []),
      ...(retryOf ? ["retry"] : []),
    ];
    if (features.some(feature => controls.disabled.includes(feature))) return safeErrorResponse(controls.message, 503);
    const invokeProvider = guardedProvider(context.adminClient, context.user.id, requestId, signal, features);
    const requiredModeItems = [...new Set(selectedPerspectives.map(perspectiveItemId).filter((item): item is string => Boolean(item)))];
    if (requiredModeItems.length) {
      const ownership = await context.adminClient.from("shop_purchases").select("item_id").eq("user_id", context.user.id).in("item_id", requiredModeItems);
      if (ownership.error) return safeErrorResponse("Mode access is temporarily unavailable.", 503);
      const owned = new Set((ownership.data ?? []).map(item => item.item_id));
      const missingPerspective = selectedPerspectives.find(perspective => {
        const itemId = perspectiveItemId(perspective);
        return itemId && !owned.has(itemId);
      });
      if (missingPerspective) return safeErrorResponse(`Unlock ${MODEL_PERSPECTIVE_LABELS[missingPerspective]} mode in Rewards before using it.`, 403);
    }
    let customModeInstruction: string | undefined;
    if (requiredModeItems.includes(CUSTOM_MODE_ITEM_ID)) {
      const configured = await context.adminClient.from("shop_custom_modes").select("name, instruction").eq("user_id", context.user.id).maybeSingle();
      if (configured.error) return safeErrorResponse("Custom mode access is temporarily unavailable.", 503);
      const customMode = normalizeCustomMode(configured.data);
      if (!customMode) return safeErrorResponse("Configure your Custom mode in Settings before using it.", 400);
      customModeInstruction = customMode.instruction;
    }
    const guestLimit = await enforceGuestLimits(request, context);
    if (guestLimit === "limited") return safeErrorResponse("Free guest access has reached a temporary limit. Try again later, or sign in to continue with your account allowance.", 429);
    if (guestLimit === "unavailable") return safeErrorResponse("Guest access is temporarily unavailable. Please try again later or sign in.", 503);
    const { data: reservation, error: reserveError } = await context.adminClient.rpc("reserve_chat_request", { p_user_id: context.user.id, p_request_id: requestId, p_fingerprint: requestFingerprint(conversationId, cleaned.messages), p_retry_of: retryOf });
    if (reserveError) {
      const mapped = mapDatabaseError(reserveError);
      return safeErrorResponse(mapped.message, mapped.status);
    }
    if (reservation?.cachedResponse) return NextResponse.json(reservation.cachedResponse);
    reservedRequestId = requestId;

    const userMessages = cleaned.messages.filter((message) => message.role === "user");
    const prompt = buildAnswerPrompt(cleaned.messages);
    const expectedQuestionCount = numberedQuestionCount(currentQuestion(cleaned.messages));
    const answerOutputTokens = expectedQuestionCount ? batchOutputTokens(expectedQuestionCount) : undefined;
    const latestImages = userMessages[userMessages.length - 1]?.images ?? [];
    const errors: SafeProviderError[] = [];
    let budgetLimit: AccountBudgetError["period"] | undefined;
    signal.throwIfAborted();
    onPhase?.("providers");
    const outcomes = await Promise.all(selectedProviders.map(async (provider) => {
      const model = routedModels[provider] ?? (typeof requestSettings[provider]?.model === "string" && requestSettings[provider]!.model!.length <= 160
        ? requestSettings[provider]!.model!
        : defaults[provider]);
      const perspective = normalizeModelPerspective(requestSettings[provider]?.perspective);
      const startedAt = Date.now();
      let result: ProviderResult | undefined;
      try {
        const credential = await resolveProviderCredential(context, provider, billingMode);
        result = await invokeProvider({
          provider,
          apiKey: credential.apiKey,
          model,
          prompt: applyModelPerspective(prompt, perspective, customModeInstruction),
          images: latestImages,
          maxOutputTokens: answerOutputTokens,
          ...(provider === "Claude" ? {
            claudeSystemPrompt: applyModelPerspective(CLAUDE_ANSWER_SYSTEM_PROMPT, perspective, customModeInstruction),
            claudeConversation: cleaned.messages.map(message => ({
              role: message.role as "user" | "assistant",
              content: message.content,
              images: message.images,
            })),
          } : {}),
        }, "answer", answer => {
          if (!answer.text.trim()) throw new ProviderResponseError("Provider returned no response text.", answer);
          if (expectedQuestionCount && !hasCompleteNumberedAnswers(answer.text, expectedQuestionCount)) {
            throw new ProviderResponseError("Provider returned an incomplete question batch.", answer);
          }
        });
        await recordUsage({ context, requestId, conversationId, billingMode, provider, model, callKind: "response", status: "success", usage: result.usage, latencyMs: result.latencyMs, providerRequestId: result.providerRequestId });
        return { provider, model, result };
      } catch (error) {
        if (error instanceof AccountBudgetError) budgetLimit = error.period;
        if (error instanceof ProviderResponseError) result = error.result;
        logProviderError(error, { provider, model, requestId, callKind: "response" });
        const message = error instanceof SpendingError || error instanceof Error && error.name === "CredentialResolutionError"
          ? error.message
          : error instanceof Error && error.message.startsWith("Provider returned an incomplete question batch")
            ? "The provider did not answer every question in the list. No partial batch was accepted."
            : safeProviderError(error);
        errors.push({ provider, message });
        await recordUsage({ context, requestId, conversationId, billingMode, provider, model, callKind: "response", status: "failed", usage: result?.usage, providerRequestId: result?.providerRequestId, latencyMs: result?.latencyMs ?? Date.now() - startedAt });
        return null;
      }
    }));

    const successful = outcomes.filter((outcome): outcome is NonNullable<typeof outcome> => outcome !== null);
    const providerResponses = successful.map(({ provider, result }) => ({ provider, content: result.text }));
    if (successful.length === 0) {
      const { error: finishError } = await context.adminClient.rpc("finish_chat_request", { p_user_id: context.user.id, p_request_id: requestId, p_response: null, p_had_errors: true });
      if (finishError) throw new Error("Could not finalize failed request.");
      reservedRequestId = null;
      return NextResponse.json({
        error: budgetLimit ? new AccountBudgetError(budgetLimit).message : "No models could answer. No usage was charged.",
        budgetLimit,
        errors,
        requestId,
        retryable: true,
      }, { status: budgetLimit ? 402 : 502 });
    }

    signal.throwIfAborted();
    if (successful.length > 1) onPhase?.("synthesis");
    const consensus = makeResponse(providerResponses, errors, requestId);
    consensus.attemptedProviderCount = selectedProviders.length;

    // A single selected provider is already the final answer. Return it directly so
    // comparison, consolidation, and conflict-review calls cannot consume tokens.
    if (selectedProviders.length === 1) {
      signal.throwIfAborted();
      const { data: completed, error: completeError } = await context.adminClient.rpc("finish_chat_request", {
        p_user_id: context.user.id, p_request_id: requestId, p_response: consensus, p_had_errors: false,
      });
      if (completeError || !completed) throw new Error("Could not safely finalize this request.");
      reservedRequestId = null;
      return NextResponse.json(completed);
    }

    let hasConsolidatedAnswer = successful.length === 1;
    const { conversation, includeImages } = comparisonEvidence(cleaned.messages);
    const images = includeImages ? latestImages : [];
    const candidates = successful.length > 1 ? successful : [];

    async function synthesize(candidate: typeof successful[number], prompt: string, attempt: string, maxOutputTokens: number) {
      const { provider, model } = candidate;
      const event = { context: context!, requestId, conversationId, billingMode, provider, model, callKind: "synthesis" as const };
      const startedAt = Date.now();
      let result: ProviderResult;
      try {
        result = await invokeProvider({
          provider, model, prompt, maxOutputTokens,
          apiKey: (await resolveProviderCredential(context!, provider, billingMode)).apiKey,
          images: attempt === "comparison" || attempt === "fallback" ? images : [],
          adaptiveTokenFloor: maxOutputTokens,
        }, attempt, response => {
          if (!response.text.trim()) throw new ProviderResponseError("Provider returned no response text.", response);
          if (attempt === "fallback" && expectedQuestionCount && !hasCompleteNumberedAnswers(response.text, expectedQuestionCount)) {
            throw new ProviderResponseError("Provider returned an incomplete question batch.", response);
          }
        });
      } catch (error) {
        if (error instanceof AccountBudgetError) budgetLimit = error.period;
        const failed = error instanceof ProviderResponseError ? error.result : undefined;
        await recordUsage({ ...event, status: "failed", usage: failed?.usage, providerRequestId: failed?.providerRequestId,
          latencyMs: failed?.latencyMs ?? Date.now() - startedAt });
        throw error;
      }
      await recordUsage({ ...event, status: "success", usage: result.usage, latencyMs: result.latencyMs, providerRequestId: result.providerRequestId });
      return result.text;
    }

    for (const candidate of candidates) {
      try {
        const text = await synthesize(candidate, comparisonPrompt(conversation, providerResponses, expectedQuestionCount ?? undefined),
          "comparison", expectedQuestionCount ? batchOutputTokens(expectedQuestionCount) : 4096);
        const comparison = readSynthesis(text, providerResponses, expectedQuestionCount ?? undefined);
        if (!comparison.answer || comparison.error?.message.includes("selectively attributes")) {
          throw comparison.error ?? new Error("Missing consolidated answer");
        }
        consensus.consensus = comparison.answer;
        hasConsolidatedAnswer = true;
        consensus.comparison = comparison.comparison;
        if (comparison.summary) consensus.summary = comparison.summary;
        if (comparison.error) {
          const reviewer = candidates.find(item => item.provider !== candidate.provider) ?? candidate;
          try {
            const repaired = await repairComparison(comparison.answer, comparison.comparison, conversation, providerResponses,
              prompt => synthesize(reviewer, prompt, "repair", expectedQuestionCount ? batchOutputTokens(expectedQuestionCount) : 2048));
            if (repaired) {
              consensus.comparison = repaired.comparison;
              consensus.summary = repaired.summary;
            }
          } catch (error) {
            logProviderError(error, { provider: reviewer.provider, model: reviewer.model, requestId, callKind: "synthesis" });
          }
        }
        if (consensus.comparison) {
          consensus.confidenceNote = "AI comparison of the responding models, supported by excerpts. Agreement does not establish correctness.";
        }
        break;
      } catch (error) {
        logProviderError(error, { provider: candidate.provider, model: candidate.model, requestId, callKind: "synthesis" });
      }
    }
    if (!hasConsolidatedAnswer) {
      for (const candidate of candidates) {
        try {
          const text = await synthesize(candidate, consolidationPrompt(conversation, providerResponses),
            "fallback", expectedQuestionCount ? batchOutputTokens(expectedQuestionCount) : 1024);
          consensus.consensus = text.trim();
          hasConsolidatedAnswer = true;
          break;
        } catch (error) {
          logProviderError(error, { provider: candidate.provider, model: candidate.model, requestId, callKind: "synthesis" });
        }
      }
    }
    if (consensus.comparison) {
      const reviewer = successful[1] ?? successful[0];
      consensus.comparison = await reviewConflicts(consensus.comparison, conversation, providerResponses,
        prompt => synthesize(reviewer, prompt, "review", 4096));
      if (consensus.comparison.kind === "open_ended") consensus.summary = consensus.comparison.issues?.length
        ? "Comparison partially available" : consensus.comparison.conflicts.length ? "Models disagree on specific points" : "No explicit conflicts found";
      if (consensus.comparison.kind === "multi_question") {
        consensus.consensus = (consensus.comparison.questions ?? []).map((q, index) =>
          `${index + 1}. ${q.answer.replace(/\n/g, "\n   ")}\n\n   *${q.summary}*`).join("\n\n");
      }
    }
    const comparisonComplete = Boolean(consensus.comparison) && !consensus.comparison?.issues?.length;
    const unresolvedComparison = successful.length > 1 && !comparisonComplete ? [{
      provider: "Comparison",
      message: hasConsolidatedAnswer
        ? "The consolidated answer is ready, but some comparison details could not be verified. No usage was charged."
        : "A consolidated answer and comparison could not be completed. No usage was charged.",
    }] : [];
    consensus.errors = finalResponseErrors(errors, unresolvedComparison, comparisonComplete);
    if (budgetLimit && consensus.errors.length) consensus.budgetLimit = budgetLimit;

    signal.throwIfAborted();
    const { data: completed, error: completeError } = await context.adminClient.rpc("finish_chat_request", {
      p_user_id: context.user.id, p_request_id: requestId, p_response: consensus, p_had_errors: consensus.errors.length > 0,
    });
    if (completeError || !completed) throw new Error("Could not safely finalize this request.");
    reservedRequestId = null;
    return NextResponse.json(completed);
  } catch (error) {
    let retryable = false;
    if (reservedRequestId) {
      const { error: finishError } = await context.adminClient.rpc("finish_chat_request", { p_user_id: context.user.id, p_request_id: reservedRequestId, p_response: null, p_had_errors: true });
      retryable = !finishError;
    }
    const message = error instanceof Error && error.name === "CredentialResolutionError"
      ? error.message
      : error instanceof Error && error.message === "Usage ledger could not record this provider call."
        ? error.message
        : "Merune request failed safely. Try again, or check billing and provider settings.";
    return NextResponse.json({ error: message, requestId: reservedRequestId, retryable }, { status: 500 });
  }
}
