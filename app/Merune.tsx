"use client";

import { type CSSProperties, type ReactNode, FormEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { generationDots, generationLabel, readGenerationResponse, type GenerationPhase } from "@/lib/generation-progress";
import { normalizeMarkdown } from "@/lib/markdown-format";
import { generatedArtwork } from "@/lib/generated-artwork";
import { ECONOMY_MODELS } from "@/lib/model-defaults";
import { type BillingInterval } from "@/lib/billing-plans";
import { BillingRecords, PurchaseReview } from "./components/PurchaseReview";
import { purchaseDetails, type Purchase } from "@/lib/purchase";
import { TOPUP_AMOUNT, TOPUP_MICROS } from "@/lib/billing-topup";
import { hydrateLatestResult } from "@/lib/conversation-prompt";
import { withReplyContext, type MessageReply } from "@/lib/message-reply";
import { MODEL_PERSPECTIVES, MODEL_PERSPECTIVE_LABELS, normalizeModelPerspective, perspectiveItemId, type ModelPerspective } from "@/lib/model-perspective";
import { normalizeCustomMode, type CustomMode } from "@/lib/custom-mode";
import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkMath from "remark-math";
import { FILE_ACCEPT, classifyFile, attachmentPrompt, UPLOADS_REQUIRE_PREMIUM, validateAttachments, type AttachedDocument } from "@/lib/file-attachments";
import type { PdfReference } from "@/lib/pdf-context";
import { messageDisplay } from "@/lib/message-display";
import { comparisonStatus } from "@/lib/comparison-status";
import { isValidatedConflict, conflictDifference } from "@/lib/conflict-validation";
import type { AnswerComparison } from "@/lib/answer-comparison";
import { prepareProjectMessages, projectForChat, type Project, type ProjectFile } from "@/lib/project-context";
import { sortChatsByPinAndActivity } from "@/lib/chat-order";
import { CUSTOM_LOADER_ITEM_ID, CUSTOM_MODE_ITEM_ID, SHOP_ITEMS, SMART_ROUTING_ITEM_ID } from "@/lib/shop";
import { signupCallback, supabase } from "@/lib/supabase";
import { inspectBackground, inspectLoaderPng } from "@/lib/appearance-images";
import { requestCaptchaToken } from "@/lib/turnstile";
import styles from "./page.module.css";
import SettingsTabs from "./components/SettingsTabs";
import Shop from "./components/Shop";
import Pricing from "./components/Pricing";
import AccountUsage from "./components/AccountUsage";
import { FREE_MODEL_LIMIT, getWorkspaceLimits, modelLimit } from "@/lib/workspace-limits";
import { answerVotes } from "@/lib/share-card";
import { GuestInitializationError, guestFailureCode, guestFailureMessage, restoreBrowserSession, type GuestInitializationPhase } from "@/lib/guest-session";
import { COMPOSER_EXAMPLE_PROMPTS, nextComposerPromptIndex } from "@/lib/composer-prompts";
import { BUSINESS_DETAILS, CURRENT_PRIVACY_VERSION, CURRENT_TERMS_VERSION } from "@/lib/legal";
import { OperatorFooter } from "./components/OperatorFooter";

const THEME_KEY = "consensus-ai-theme";
const SIDEBAR_COLLAPSED_KEY = "merune-sidebar-collapsed";

type ModelResponse = {
  provider: "GPT" | "Gemini" | "Claude";
  content: string;
};

type ConsensusClaim = {
  claim: string;
  supportCount: number;
  totalModels: number;
  status: "full" | "majority" | "disputed" | "unique";
  notes?: string;
};

type ChatTurn = {
  replyTo?: MessageReply;
  referenceDocuments?: PdfReference[];
  displayContent?: string;
  attachedFileNames?: string[];
  role: "user" | "assistant";
  content: string;
  image?: {
    dataUrl: string;
    mimeType: string;
  };
  images?: Array<{ dataUrl: string; mimeType: string; name?: string }>;
  result?: ResponsePayload;
};

type ResponsePayload = {
  attemptedProviderCount?: number;
  comparison?: AnswerComparison;
  consensus: string;
  agreementScore: number | null;
  summary: string;
  agreements: string[];
  disagreements: string[];
  confidenceNote: string;
  claims: ConsensusClaim[];
  responses: ModelResponse[];
  errors: { provider: string; message: string }[];
  requestId: string;
  retryable?: boolean;
  budgetLimit?: "daily" | "monthly";
};

type ChatSession = {
  project_id?: string | null;
  pinned?: boolean;
  id: string;
  title: string;
  chat: ChatTurn[];
  result: ResponsePayload | null;
  updated_at: string;
};

type ProviderName = "GPT" | "Gemini" | "Claude";
const PROVIDERS: ProviderName[] = ["GPT", "Gemini", "Claude"];
type ModelCatalog = Record<ProviderName, string[]>;
type UsageSummary = {
  plan: "free" | "premium";
  subscriptionStatus: string;
  workspace: { premium: boolean; lockedChats: number; lockedProjects: number; canChat: boolean };
  billingInterval?: BillingInterval;
  subscriptionPeriodEnd?: string;
  hasBillingAccount: boolean;
  hasSubscription?: boolean;
  founderPremium?: boolean;
  periodStart: string;
  periodEnd: string;
  packMicros: number;
  topupAvailable?: boolean;
  dailyLimitReached?: boolean;
  monthlyLimitReached?: boolean;

  dailyResetAt?: string;
  questionsAsked?: number | null;
  usageHistory?: Array<{ date: string; count: number }>;
  usageHistoryAvailable?: boolean;
  currentStreak?: number | null;
  longestStreak?: number | null;
};

type ProviderSettings = {
  manualModel?: boolean;
  enabled: boolean;
  model: string;
  perspective: ModelPerspective;
};

type AppSettings = Record<ProviderName, ProviderSettings> & {
  consensusDropdownDefaultOpen: boolean;
  economyDefaultsApplied?: boolean;
  smartRouting: boolean;
};

type QueuedPrompt = {
  id: string;
  sessionId: string;
  userTurn: ChatTurn;
  settings: AppSettings;
  title: string;
};

const CHAT_HISTORY_KEY = "consensus-ai-chat-history";
const LEGACY_SETTINGS_KEY = "consensus-ai-settings";
const LEGACY_PROFILES_KEY = "consensus-ai-profiles";
const REFERRAL_CODE_KEY = "merune-referral-code";
const VERIFICATION_COOLDOWN_MS = 5 * 60 * 1000;
const VERIFICATION_REDIRECT = "https://www.askmerune.com/";
const EMPTY_CHAT: ChatTurn[] = [];

function readImageDataUrl(file: File, mimeType: string) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(new Blob([file], { type: mimeType }));
  });
}

function initialReferralCode() {
  if (typeof window === "undefined") return "";
  const incoming = new URL(window.location.href).searchParams.get("ref")?.trim() ?? "";
  return /^[A-Za-z0-9_-]{12,32}$/.test(incoming) ? incoming : window.localStorage.getItem(REFERRAL_CODE_KEY) || "";
}

let pendingSignupCallback = signupCallback;
let browserSessionPromise: Promise<string | null> | null = null;

async function ensureBrowserSession() {
  if (browserSessionPromise) return browserSessionPromise;
  browserSessionPromise = (async () => {
    const fromSignup = pendingSignupCallback;
    pendingSignupCallback = false;
    const session = await restoreBrowserSession(supabase.auth, fromSignup);
    if (session) return fromSignup ? session.user.id : null;
    const captchaToken = await requestCaptchaToken("guest-verification");
    // A visitor may have signed in while the challenge was running.
    if ((await supabase.auth.getSession()).data.session) return null;
    const result = await supabase.auth.signInAnonymously({ options: { captchaToken } });
    if (result.error || !result.data.session) throw new GuestInitializationError(guestFailureCode(result.error));
    return null;
  })();
  try {
    return await browserSessionPromise;
  } finally { browserSessionPromise = null; }
}

async function authenticatedFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const { data } = await supabase.auth.getSession();
  const accessToken = data.session?.access_token;
  if (!accessToken) throw new Error("Sign in to continue.");
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetch(path, { ...init, headers });
}

function TrashIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7" />
                </svg>
  );
}

function PinIcon({ filled = false }: { filled?: boolean }) {
  return <svg width="15" height="15" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 5h12v2l-3 3 1 7H8l1-7-3-3V5ZM12 17v5" />
  </svg>;
}

function UploadIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function FeatureLockIcon({ unlocked }: { unlocked: boolean }) {
  return <svg className={styles.featureLockIcon} data-unlocked={unlocked} width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label={unlocked ? "Unlocked" : "Locked"}>
    {unlocked ? <><rect x="5" y="10" width="14" height="10" rx="2" /><path d="M9 10V7a4 4 0 0 1 7.4-2.1" /></> : <><rect x="5" y="10" width="14" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>}
    <path d="M12 14v2" />
  </svg>;
}

function Artwork({ answer, responses }: { answer: string; responses: ModelResponse[] }) {
  return generatedArtwork(answer, responses).map(({ url, provider }) => (
    <figure className={styles.generatedArtwork} key={url}>
      <Image unoptimized src={url} width={480} height={320} alt={`Artwork generated by ${provider}`} />
      <figcaption>{provider} · SVG preview</figcaption>
    </figure>
  ));
}

function FormattedMarkdown({ children }: { children: string }) {
  const normalized = normalizeMarkdown(children);

  return (
    <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>
      {normalized}
    </ReactMarkdown>
  );
}

const defaultSettings: AppSettings = {
  GPT: { enabled: true, model: ECONOMY_MODELS.GPT, perspective: "standard" },
  Gemini: { enabled: true, model: ECONOMY_MODELS.Gemini, perspective: "standard" },
  Claude: { enabled: false, model: ECONOMY_MODELS.Claude, perspective: "standard" },
  consensusDropdownDefaultOpen: false,
  economyDefaultsApplied: true,
  smartRouting: false,
};

const fallbackModels: ModelCatalog = {
  GPT: [ECONOMY_MODELS.GPT],
  Gemini: [ECONOMY_MODELS.Gemini],
  Claude: [ECONOMY_MODELS.Claude],
};

function createChatSession(): ChatSession {
  return {
    id: crypto.randomUUID(),
    title: "New chat",
    chat: [],
    result: null,
    pinned: false,
    updated_at: new Date().toISOString(),
  };
}

function freeSettings(settings: AppSettings): AppSettings {
  const standard = { ...settings, smartRouting: false };
  // Keep saved Premium choices intact until the user changes the selection.
  const selected = PROVIDERS.filter(provider => settings[provider].enabled).slice(0, FREE_MODEL_LIMIT);
  for (const provider of PROVIDERS) {
    standard[provider] = { ...settings[provider], enabled: selected.includes(provider), perspective: "standard" };
  }
  return standard;
}

function normalizeSettings(settings: Partial<AppSettings>): AppSettings {
  const stored = settings as Partial<AppSettings> & Record<ProviderName, { enabled?: boolean; model?: string; apiKey?: string }>;
  return {
    GPT: {
      enabled: stored.GPT?.enabled !== false,
      model: stored.GPT?.model || defaultSettings.GPT.model,
      manualModel: settings.GPT?.manualModel === true,
      perspective: normalizeModelPerspective(settings.GPT?.perspective),
    },
    Gemini: {
      enabled: stored.Gemini?.enabled !== false,
      model: stored.Gemini?.model || defaultSettings.Gemini.model,
      manualModel: settings.Gemini?.manualModel === true,
      perspective: normalizeModelPerspective(settings.Gemini?.perspective),
    },
    Claude: {
      enabled: stored.Claude?.enabled === true,
      model: stored.Claude?.model || defaultSettings.Claude.model,
      manualModel: settings.Claude?.manualModel === true,
      perspective: normalizeModelPerspective(settings.Claude?.perspective),
    },
    consensusDropdownDefaultOpen: settings.consensusDropdownDefaultOpen === true,
    economyDefaultsApplied: settings.economyDefaultsApplied === true,
    smartRouting: settings.smartRouting === true,
  };
}

function ProviderCheckbox({ provider, settings, disabled, onChange, onUpgrade }: {
  provider: ProviderName;
  settings: AppSettings;
  disabled: boolean;
  onChange: (settings: AppSettings) => void;
  onUpgrade?: () => void;
}) {
  const hintId = useId();
  const enabled = settings[provider].enabled;
  const count = PROVIDERS.filter(name => settings[name].enabled).length;
  const atLimit = !enabled && !!onUpgrade && count >= FREE_MODEL_LIMIT;
  const hint = atLimit ? `Free allows ${FREE_MODEL_LIMIT} models. Upgrade to compare all three.` : undefined;
  return <label className={styles.providerCheck} data-tooltip={hint}>
    <input type="checkbox" checked={enabled} disabled={disabled || (enabled && count === 1)}
      aria-describedby={hint ? hintId : undefined}
      onChange={event => {
        if (atLimit) return onUpgrade?.();
        onChange({ ...settings, [provider]: { ...settings[provider], enabled: event.target.checked } });
      }} />
    {provider}
    {hint && <span id={hintId} hidden>{hint}</span>}
  </label>;
}

function getEnabledProviderLabel(settings: AppSettings): string {
  const providers = PROVIDERS.filter(provider => settings[provider].enabled);
  return providers.length ? providers.join(", ") : "selected models";
}

function perspectiveOptions(customModeName: string, ownedItemIds: string[]) {
  return MODEL_PERSPECTIVES.filter(mode => mode === "standard" || ownedItemIds.includes(perspectiveItemId(mode) ?? "")).map(mode => ({
    value: mode,
    label: mode === "custom" ? customModeName || MODEL_PERSPECTIVE_LABELS.custom : MODEL_PERSPECTIVE_LABELS[mode],
  }));
}

function hydrateSessionResults(session: ChatSession): ChatSession {
  return {
    ...session,
    chat: hydrateLatestResult(session.chat, session.result),
    pinned: session.pinned === true,
    updated_at: session.updated_at || new Date(0).toISOString(),
  };
}

function ComparisonBreakdown({ comparison, summary }: { comparison: AnswerComparison; summary?: string }) {
  const conflicts = comparison.conflicts.filter(isValidatedConflict);
  const unverified = comparison.conflicts.filter(c => !isValidatedConflict(c));
  const differences = [...comparison.reasoningDifferences, ...unverified.map(conflictDifference)];
  if (comparison.kind === "multi_question") {
    return <div className={styles.questionBreakdowns}>
      {comparison.questions?.map((question, index) => (
        <section key={index}>
          <h4>{index + 1}. {question.question}</h4>
          <ComparisonBreakdown comparison={question.comparison} summary={question.summary} />
        </section>
      ))}
    </div>;
  }
  return <>
            {comparison.kind === "multiple_choice" && <div className={styles.metaCard}>
              <h4>Answer choices</h4>
              <ul>{comparison.votes.map(vote => <li key={vote.provider}>
                <strong>{vote.provider}: {vote.choice ?? "No clear selection"}</strong>
                {vote.quote && <blockquote>{vote.quote}</blockquote>}
              </li>)}</ul>
            </div>}
            <details className={`${styles.metaCard} ${styles.providerCard} ${styles.reasoningDisclosure}`}>
              <summary>Reasoning breakdown</summary>
              <div className={`${styles.providerContent} ${styles.reasoningSections}`}>
                {comparison.issues?.length ? <p className={styles.settingsNote}>Some comparison details could not be verified. The available evidence is shown below.</p> : null}
                {summary && <div className={styles.metaCard}>
                  <h4>Summary</h4>
                  <p>{summary}</p>
                </div>}
                <div className={styles.metaGrid}>
                  <div className={styles.metaCard}>
                    <h4>Shared reasoning</h4>
                  {comparison.sharedReasoning.length ? comparison.sharedReasoning.map((point, index) => <div key={index}>
                    <FormattedMarkdown>{point.point}</FormattedMarkdown>
                    {point.evidence.map(e => <blockquote key={e.provider}><strong>{e.provider}:</strong> {e.quote}</blockquote>)}
                  </div>) : <p>No shared reasoning identified. This does not imply disagreement.</p>}
                  </div>
                  <div className={styles.metaCard}>
                    <h4>Conflicting claims</h4>
                    {conflicts.length ? conflicts.map((conflict, index) => <div key={index}>
                      <FormattedMarkdown>{conflict.validation!.contradiction}</FormattedMarkdown>
                      {conflict.positions.map((position, i) => <div key={i}>
                        <FormattedMarkdown>{position.claim}</FormattedMarkdown>
                        {position.evidence.map(e => <blockquote key={e.provider}><strong>{e.provider}:</strong> {e.quote}</blockquote>)}
                      </div>)}
                    </div>) : <p>{(comparison.issues?.length || unverified.length) ? "The conflict check is incomplete. Do not interpret this as agreement." : "No explicit conflicts identified in the responding models’ answers."}</p>}
                  </div>
                </div>
                {differences.length > 0 && <div className={styles.metaCard}>
                  <h4>Different explanations, not disagreements</h4>
                  <ul>{differences.map((item, index) => <li key={index}><FormattedMarkdown>{item}</FormattedMarkdown></li>)}</ul>
                </div>}
              </div>
            </details>
  </>;
}

function ConsensusDetails({
  result,
  onRetry,
  disabled,
  settings,
  modelCatalog,
  modelDiscoveryErrors,
  onPickerOpen,
  question,
  isGuest,
  onRequireAccount,
  onAddUsage,
  onUpgrade,
  customModeName,
  ownedModeItemIds,
  defaultOpen = false,
  children,
}: {
  result: ResponsePayload;
  onRetry: (settings: AppSettings) => void;
  disabled: boolean;
  settings: AppSettings;
  modelCatalog: ModelCatalog;
  modelDiscoveryErrors: Partial<Record<ProviderName, string>>;
  onPickerOpen: () => void;
  question: string;
  isGuest: boolean;
  onRequireAccount: () => void;
  onAddUsage: () => void;
  onUpgrade?: () => void;
  customModeName: string;
  ownedModeItemIds: string[];
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const comparison = result.comparison;
  const [open, setOpen] = useState(defaultOpen);
  const [rerunOpen, setRerunOpen] = useState(false);
  const [rerunChoices, setRerunSettings] = useState<AppSettings>(() => normalizeSettings(settings));
  const rerunSettings = onUpgrade ? freeSettings(rerunChoices) : rerunChoices;
  function upgradeFromRerun() {
    setRerunOpen(false);
    onUpgrade?.();
  }
  const [shareOpen, setShareOpen] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareError, setShareError] = useState("");
  const [shareId, setShareId] = useState("");
  const [sharePath, setSharePath] = useState("");
  const panelId = useId();
  const rerunPickerRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!rerunOpen) return;
    const dismiss = (event: Event) => {
      if (event.target instanceof Node && !rerunPickerRef.current?.contains(event.target)) setRerunOpen(false);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setRerunOpen(false); };
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", dismiss, true); document.removeEventListener("keydown", escape); };
  }, [rerunOpen]);

  function openRerunPicker() {
    if (rerunOpen) {
      setRerunOpen(false);
      return;
    }
    setRerunSettings(normalizeSettings(settings));
    setRerunOpen(true);
    onPickerOpen();
  }

  async function publishShare() {
    if (isGuest) { onRequireAccount(); return; }
    setShareBusy(true); setShareError("");
    try {
      const response = await authenticatedFetch("/api/shares", { method: "POST", body: JSON.stringify({ requestId: result.requestId, question }) });
      const payload = await response.json() as { id?: string; path?: string; error?: string };
      if (!response.ok || !payload.id || !payload.path) throw new Error(payload.error ?? "Could not publish this card.");
      setShareId(payload.id); setSharePath(payload.path);
    } catch (error) { setShareError(error instanceof Error ? error.message : "Could not publish this card."); }
    finally { setShareBusy(false); }
  }

  async function disableShare() {
    if (!shareId) return;
    setShareBusy(true); setShareError("");
    try {
      const response = await authenticatedFetch("/api/shares", { method: "DELETE", body: JSON.stringify({ id: shareId }) });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not disable this link.");
      setShareId(""); setSharePath(""); setShareOpen(false);
    } catch (error) { setShareError(error instanceof Error ? error.message : "Could not disable this link."); }
    finally { setShareBusy(false); }
  }

  const shareVotes = answerVotes(comparison ?? null);

  return (
    <div className={styles.consensusDetailsWrap}>
      {result.errors.some(item => item.provider !== "Comparison") && (
        <div className={styles.partialProviderWarning} role="status">
          Incomplete response. {result.errors.filter(item => item.provider !== "Comparison").map((item) => `${item.provider}: ${item.message}`).join(" ")}
          <button type="button" className={styles.profileButton} disabled={disabled} onClick={openRerunPicker}>Change models</button>
        </div>
      )}
      {result.budgetLimit && !disabled && (
        <div className={styles.partialProviderWarning} role="status">
          This comparison exceeded your remaining {result.budgetLimit} budget. Try fewer models or wait for the reset.
          <button type="button" className={styles.profileButton} onClick={onAddUsage}>
            {isGuest ? "Sign in to add usage" : "Add usage · C$3.00"}
          </button>
        </div>
      )}
      <div className={styles.answerStatusRow}>
        <p className={styles.comparisonStatus}>{comparisonStatus(result)}</p>
        <div className={styles.answerActions}>
        <button type="button" className={`${styles.consensusSummary} ${styles.compareButton}`}
          aria-expanded={open} aria-controls={panelId} aria-label="Compare models" title="Compare models" data-tooltip="Compare models" onClick={() => setOpen(value => !value)}>
          <span className={styles.actionLabel}>Compare models</span>
        </button>
      <div ref={rerunPickerRef} className={styles.rerunPicker}>
        <button type="button" className={styles.regenerateButton} onClick={openRerunPicker} disabled={disabled}
          aria-haspopup="dialog" aria-expanded={rerunOpen} aria-label="Choose models and rerun" title="Rerun with different models" data-tooltip="Rerun with different models">
          <span aria-hidden="true">↻</span><span className={styles.actionLabel}>Rerun with different models</span>
        </button>
        {rerunOpen && <div className={styles.rerunPickerMenu} role="dialog" aria-label="Choose models for this rerun">
          <div className={styles.modelPickerHeader}>
            <p className={styles.modelPickerTitle}>Models for this rerun</p>
            <button type="button" className={styles.settingsCloseButton} aria-label="Close rerun model picker" title="Close" onClick={() => setRerunOpen(false)}>×</button>
          </div>
          {PROVIDERS.map(provider => {
            const options = modelCatalog[provider];
            return <div key={provider}>
              <div className={styles.modelPickerRow}>
                <ProviderCheckbox provider={provider} settings={rerunSettings} disabled={!options.length}
                  onChange={setRerunSettings} onUpgrade={onUpgrade && upgradeFromRerun} />
                <span className={styles.selectWrap}><select className={styles.settingsInput} value={rerunSettings[provider].model}
                  aria-label={`${provider} model for this rerun`} disabled={!rerunSettings[provider].enabled || rerunSettings.smartRouting}
                  onChange={event => setRerunSettings(current => ({ ...current, [provider]: { ...current[provider], model: event.target.value, manualModel: true } }))}>
                  {options.map(modelId => <option key={modelId} value={modelId}>{modelId}</option>)}
                </select></span>
                <span className={styles.selectWrap}><select className={styles.settingsInput} value={rerunSettings[provider].perspective}
                  aria-label={`${provider} perspective for this rerun`} disabled={!rerunSettings[provider].enabled}
                  onChange={event => setRerunSettings(current => ({ ...current, [provider]: { ...current[provider], perspective: normalizeModelPerspective(event.target.value) } }))}>
                  {perspectiveOptions(customModeName, ownedModeItemIds).map(mode => <option key={mode.value} value={mode.value}>{mode.label}</option>)}
                </select></span>
              </div>
              {modelDiscoveryErrors[provider] && <p className={styles.authError}>{modelDiscoveryErrors[provider]}</p>}
            </div>;
          })}
          {ownedModeItemIds.includes(SMART_ROUTING_ITEM_ID) && <label className={styles.smartRoutingPickerRow}>
            <span>
              <input type="checkbox" checked={rerunSettings.smartRouting}
                onChange={event => setRerunSettings(current => ({ ...current, smartRouting: event.target.checked }))} />
              <span className={styles.smartRoutingPickerTitle}>Smart Routing</span>
            </span>
            <small>Choose each selected provider’s model automatically.</small>
          </label>}
          {onUpgrade && <button type="button" className={`${styles.profileButton} ${styles.upgradeButton}`} data-tooltip="Free allows two models and Standard mode." onClick={upgradeFromRerun}>Upgrade for 3 models, Premium modes and Smart Routing</button>}
          <div className={styles.rerunPickerFooter}>
            <button type="button" className={`${styles.profileButton} ${styles.purchaseButton}`} onClick={() => { setRerunOpen(false); onRetry(rerunSettings); }}>
              <span aria-hidden="true">↻</span> Rerun
            </button>
          </div>
        </div>}
      </div>
        {children}
        <button type="button" className={`${styles.folderAction} ${styles.replyAction}`} onClick={() => { setShareOpen(value => !value); setShareError(""); }} aria-expanded={shareOpen} aria-label="Share answer" title="Share answer" data-tooltip="Share answer">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4"/></svg>
          <span className={styles.actionLabel}>Share</span>
        </button>
      </div>
      </div>
      {shareOpen && <div className={styles.shareDialog} role="dialog" aria-label="Preview public answer card">
        <div className={styles.historyHeader}><strong>Public answer preview</strong><button type="button" className={styles.settingsCloseButton} aria-label="Close share preview" onClick={() => setShareOpen(false)}>×</button></div>
        <p className={styles.settingsNote}>Only this question, consolidated answer, response status, model votes, and comparison breakdown will be public. Your account, chat, files, project, and raw model responses stay private.</p>
        <article className={styles.sharePreview}>
          <span className={styles.messageRole}>Question</span><h4>{question}</h4>
          <FormattedMarkdown>{result.consensus}</FormattedMarkdown>
          <p className={styles.comparisonStatus}>{comparisonStatus(result)}</p>
          {shareVotes.length ? <ul>{shareVotes.map((vote, index) => <li key={`${vote.question}-${vote.provider}-${index}`}><span>{vote.question ? `${vote.question} · ` : ""}{vote.provider}</span><strong>{vote.choice}</strong></li>)}</ul> : null}
          {comparison && <details className={styles.sharePreviewBreakdown}>
            <summary className={styles.sharePreviewLink}>Compare the reasoning</summary>
            <ComparisonBreakdown comparison={comparison} />
          </details>}
        </article>
        {sharePath ? <div className={styles.shareLinkRow}><input className={styles.settingsInput} readOnly aria-label="Public share link" value={`${window.location.origin}${sharePath}`} /><button type="button" className={styles.profileButton} onClick={() => void navigator.clipboard.writeText(`${window.location.origin}${sharePath}`)}>Copy</button></div> : null}
        {shareError && <p className={styles.authError} role="alert">{shareError}</p>}
        <div className={styles.shareActions}>
          {sharePath ? <><a className={styles.profileButton} href={sharePath} target="_blank" rel="noreferrer">Open public card</a><button type="button" className={`${styles.profileButton} ${styles.dangerAction}`} disabled={shareBusy} onClick={() => void disableShare()}>Disable link</button></> :
            <button type="button" className={`${styles.profileButton} ${styles.purchaseButton}`} disabled={shareBusy} onClick={() => void publishShare()}>{shareBusy ? "Publishing…" : isGuest ? "Sign in to publish" : "Publish public link"}</button>}
        </div>
      </div>}
      <div id={panelId} className={styles.consensusDetails} hidden={!open}>
        <div className={styles.consensusBody}>
          {comparison ? <ComparisonBreakdown comparison={comparison} /> :
            <p>Detailed comparison is unavailable for this answer. Review the individual answers below or retry.</p>}

          <div className={styles.providerPanel}>
            <h4>View individual answers</h4>
            {result.responses.map((response) => (
              <details key={response.provider} className={styles.providerCard}>
                <summary>{response.provider}</summary>
                <div className={styles.providerContent}><FormattedMarkdown>{response.content}</FormattedMarkdown></div>
              </details>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function ResendVerificationButton({ resendAt, busy, onResend }: {
  resendAt: number;
  busy: boolean;
  onResend: () => void;
}) {
  const [seconds, setSeconds] = useState(VERIFICATION_COOLDOWN_MS / 1000);
  useEffect(() => {
    const update = () => {
      const remaining = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
      setSeconds(remaining);
      if (remaining === 0) window.clearInterval(timer);
    };
    const timer = window.setInterval(update, 1000);
    update();
    return () => window.clearInterval(timer);
  }, [resendAt]);

  const countdown = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <button type="button" className={styles.profileButton} disabled={busy || seconds > 0} onClick={onResend}>
      {busy ? "Sending…" : seconds > 0 ? `Resend verification email in ${countdown}` : "Resend verification email"}
    </button>
  );
}

export default function Home() {
  const [input, setInput] = useState("");
  const [composerPromptIndex, setComposerPromptIndex] = useState(0);
  const [replyTo, setReplyTo] = useState<MessageReply | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectReady, setProjectReady] = useState(false);
  const [projectError, setProjectError] = useState("");
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [expandedFolders, setExpandedFolders] = useState<string[]>([]);
  const [draggedChat, setDraggedChat] = useState<string | null>(null);
  const [dropFolder, setDropFolder] = useState<string | null>(null);
  const [chatMenuPosition, setChatMenuPosition] = useState({ left: 16, top: 120 });
  const [chatMenu, setChatMenu] = useState<string | null>(null);
  const chatMenuRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => { if (chatMenu) chatMenuRef.current?.querySelector<HTMLButtonElement>("button")?.focus(); }, [chatMenu]);
  const [projectBusy, setProjectBusy] = useState(false);
  const projectFileInputRef = useRef<HTMLInputElement | null>(null);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const sessionsRef = useRef<ChatSession[]>([]);
  const chatSaves = useRef(new Map<string, { latest: ChatSession; saved: boolean; pending: Promise<void> }>());
  const [activeChatId, setActiveChatIdState] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [processingSessionId, setProcessingSessionId] = useState<string | null>(null);
  const requestQueueActiveRef = useRef(false);
  const [queuedPrompts, setQueuedPrompts] = useState<QueuedPrompt[]>([]);
  const queuedPromptsRef = useRef<QueuedPrompt[]>([]);
  const queueDelayController = useRef<AbortController | null>(null);
  const [generationPhase, setGenerationPhase] = useState<GenerationPhase>("providers");
  const [generationModelCount, setGenerationModelCount] = useState(1);
  const generationController = useRef<AbortController | null>(null);
  useEffect(() => { sessionsRef.current = sessions; }, [sessions]);
  useEffect(() => () => {
    generationController.current?.abort();
    queueDelayController.current?.abort();
  }, []);
  const [, setStatusText] = useState("Ready to compare model responses.");
  const [error, setError] = useState<string | null>(null);
  const [isDark, setIsDark] = useState(true);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [attachedDocuments, setAttachedDocuments] = useState<AttachedDocument[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [isReadingFiles, setIsReadingFiles] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const readingFilesRef = useRef(false);
  const draftGeneration = useRef(0);
  const dragDepth = useRef(0);
  const [pastedImages, setPastedImages] = useState<NonNullable<ChatTurn["images"]>>([]);
  const [savedSettings, setSettings] = useState<AppSettings>(defaultSettings);
  const [usageSummary, setUsageSummary] = useState<UsageSummary | null>(null);
  const [usageError, setUsageError] = useState(false);
  const [budgetLimit, setBudgetLimit] = useState<"daily" | "monthly">();
  const usageRequest = useRef<AbortController | null>(null);
  const [billingBusy, setBillingBusy] = useState(false);
  const billingPending = useRef(false);
  const checkoutAttempt = useRef("");
  const [billingError, setBillingError] = useState("");
  const billingAlert = useRef<HTMLParagraphElement>(null);
  const signupEmail = useRef<HTMLInputElement>(null);
  const verificationNotice = useRef<HTMLDivElement>(null);
  const [review, setReview] = useState<Purchase | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authNotice, setAuthNotice] = useState("");
  const [resendAt, setResendAt] = useState(0);
  const [modelCatalog, setModelCatalog] = useState<ModelCatalog>(fallbackModels);
  const [modelDiscoveryErrors, setModelDiscoveryErrors] = useState<Partial<Record<ProviderName, string>>>({});
  const [settingsRecord, setSettingsRecord] = useState<{ userId: string; id: string; loaded: AppSettings } | null>(null);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [isGuest, setIsGuest] = useState(true);
  const [showAccountForm, setShowAccountForm] = useState(false);
  const [guestError, setGuestError] = useState("");
  const [verifiedUserId, setVerifiedUserId] = useState("");
  const [guestPhase, setGuestPhase] = useState<GuestInitializationPhase>("loading");
  const [guestRetryNonce, setGuestRetryNonce] = useState(0);
  const [userEmail, setUserEmail] = useState("");
  const [userId, setUserId] = useState("");
  const [usageOwner, setUsageOwner] = useState("");
  if (usageOwner !== userId) {
    setBudgetLimit(undefined);
    setUsageOwner(userId);
    setUsageSummary(null);
    setUsageError(false);
  }
  const [authChecked, setAuthChecked] = useState(false);
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const confirmPassword = useRef<HTMLInputElement>(null);
  const [passwordMismatch, setPasswordMismatch] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "signup" | "verify">("login");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [legalAccepted, setLegalAccepted] = useState(false);
  const [legalAcceptanceChecked, setLegalAcceptanceChecked] = useState(false);
  const [legalAcceptanceBusy, setLegalAcceptanceBusy] = useState(false);
  const [legalAcceptanceError, setLegalAcceptanceError] = useState("");
  const [pendingLegalAcceptance, setPendingLegalAcceptance] = useState(false);
  const [authError, setAuthError] = useState("");
  const [profileSyncError, setProfileSyncError] = useState("");
  const [browserDataNotice, setBrowserDataNotice] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState(0);
  const accountOpen = showSettings && settingsTab === 1;
  const focusPlans = useRef(false);
  useEffect(() => {
    if (!accountOpen || !focusPlans.current) return;
    focusPlans.current = false;
    const plans = document.getElementById("plans-title");
    plans?.focus({ preventScroll: true });
    plans?.scrollIntoView({ block: "start" });
  }, [accountOpen]);
  const verifiedPlan = usageError || !usageSummary ? undefined : usageSummary.workspace?.premium ? "premium" : "free";
  const refreshUsageSummary = useCallback(async () => {
    usageRequest.current?.abort();
    const controller = new AbortController();
    usageRequest.current = controller;
    try {
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
      const response = await authenticatedFetch(`/api/usage?timeZone=${encodeURIComponent(timeZone)}`, { signal: controller.signal });
      if (!response.ok) throw new Error();
      const usage = await response.json() as UsageSummary;
      if (!controller.signal.aborted) {
        setUsageSummary(usage);
        setUsageError(false);
      }
    } catch {
      if (!controller.signal.aborted) setUsageError(true);
    }
  }, []);
  useEffect(() => {
    if (!userId) return;
    const timer = window.setTimeout(refreshUsageSummary, 0);
    return () => {
      window.clearTimeout(timer);
      usageRequest.current?.abort();
    };
  }, [accountOpen, userId, refreshUsageSummary]);
  const [founderAccess, setFounderAccess] = useState<{ userId: string; status: "allowed" | "denied" | "unavailable" }>();
  useEffect(() => {
    if (!userId || isGuest || !accountOpen) return;
    const controller = new AbortController();
    void authenticatedFetch("/api/admin/session", { method: "POST", signal: controller.signal })
      .then(result => {
        if (!controller.signal.aborted) setFounderAccess({ userId, status: result.ok ? "allowed" : result.status === 403 ? "denied" : "unavailable" });
      }).catch(() => {
        if (!controller.signal.aborted) setFounderAccess({ userId, status: "unavailable" });
      });
    return () => controller.abort();
  }, [userId, isGuest, accountOpen]);
  const [reviewOwner, setReviewOwner] = useState("");
  useEffect(() => {
    if (billingError) billingAlert.current?.focus();
  }, [billingError]);
  useEffect(() => {
    function restoreBilling(event: PageTransitionEvent) {
      if (!event.persisted) return;
      billingPending.current = false;
      setBillingBusy(false);
    }
    window.addEventListener("pageshow", restoreBilling);
    return () => window.removeEventListener("pageshow", restoreBilling);
  }, []);
  useEffect(() => {
    if (showAccountForm && showSettings && settingsTab === 1) {
      if (authMode === "verify") verificationNotice.current?.focus();
      else signupEmail.current?.focus();
    }
  }, [showAccountForm, showSettings, settingsTab, authMode]);
  if (review && (reviewOwner !== userId || !showSettings || settingsTab !== 1)) setReview(null);
  if (billingError && (!showSettings || settingsTab !== 1)) setBillingError("");
  const [modelRefresh, setModelRefresh] = useState(0);
  const [customMode, setCustomMode] = useState<CustomMode | null>(null);
  const [customModeNameDraft, setCustomModeNameDraft] = useState("");
  const [customModeInstructionDraft, setCustomModeInstructionDraft] = useState("");
  const [pendingReferralCode, setPendingReferralCode] = useState(initialReferralCode);
  const [customLoaderUrl, setCustomLoaderUrl] = useState("");
  const [ownedCosmetics, setOwnedCosmetics] = useState<string[]>([]);
  const [equippedLoadingItemId, setEquippedLoadingItemId] = useState<string | null>(null);
  const [customAccentColor, setCustomAccentColor] = useState("");
  const [accentDraft, setAccentDraft] = useState("#818CF8");
  const [equippedAccentColor, setEquippedAccentColor] = useState<string | null>(null);
  const [customTextColor, setCustomTextColor] = useState("");
  const [textColorDraft, setTextColorDraft] = useState("#D1D5DB");
  const [equippedBodyTextColor, setEquippedBodyTextColor] = useState<string | null>(null);
  const [cleanMode, setCleanMode] = useState(true);
  const [customBackground, setCustomBackground] = useState<{ kind: "color" | "image"; value: string; mimeType: string | null } | null>(null);
  const [backgroundEnabled, setBackgroundEnabled] = useState(false);
  const [backgroundColorDraft, setBackgroundColorDraft] = useState("#0F172A");
  const [colorEditor, setColorEditor] = useState<"accent" | "text" | "background" | null>(null);
  const [cosmeticBusy, setCosmeticBusy] = useState(false);
  const [cosmeticError, setCosmeticError] = useState("");
  const cosmeticFileInputRef = useRef<HTMLInputElement | null>(null);
  const backgroundFileInputRef = useRef<HTMLInputElement | null>(null);
  const modelPickerRef = useRef<HTMLDetailsElement | null>(null);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("settings") !== "account") return;
    const timer = window.setTimeout(() => { setSettingsTab(1); setShowSettings(true); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!userId || isGuest) return;
    const controller = new AbortController();
    void authenticatedFetch("/api/shop/cosmetics", { signal: controller.signal }).then(async response => {
      const payload = await response.json() as { customLoader?: { imageDataUrl: string } | null; customAccent?: { color: string } | null; customTextColor?: { color: string } | null; equippedLoadingItemId?: string | null; equippedAccentColor?: string | null; equippedBodyTextColor?: string | null; cleanMode?: boolean; customBackground?: { kind: "color" | "image"; value: string; mimeType: string | null } | null; customMode?: CustomMode | null; backgroundEnabled?: boolean; ownedItemIds?: string[]; error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not load cosmetic settings.");
      if (!controller.signal.aborted) {
        setCustomLoaderUrl(payload.customLoader?.imageDataUrl ?? "");
        setEquippedLoadingItemId(payload.equippedLoadingItemId ?? null);
        setCustomAccentColor(payload.customAccent?.color ?? "");
        setAccentDraft(payload.customAccent?.color ?? "#818CF8");
        setEquippedAccentColor(payload.equippedAccentColor ?? null);
        setCustomTextColor(payload.customTextColor?.color ?? "");
        setTextColorDraft(payload.customTextColor?.color ?? "#D1D5DB");
        setEquippedBodyTextColor(payload.equippedBodyTextColor ?? null);
        setCleanMode(payload.cleanMode !== false);
        setCustomBackground(payload.customBackground ?? null);
        const loadedMode = normalizeCustomMode(payload.customMode);
        setCustomMode(loadedMode);
        setCustomModeNameDraft(loadedMode?.name ?? "");
        setCustomModeInstructionDraft(loadedMode?.instruction ?? "");
        setBackgroundEnabled(payload.backgroundEnabled === true);
        if (payload.customBackground?.kind === "color") setBackgroundColorDraft(payload.customBackground.value);
        setOwnedCosmetics(Array.isArray(payload.ownedItemIds) ? payload.ownedItemIds : []);
      }
    }).catch(error => {
      if (!controller.signal.aborted) setCosmeticError(error instanceof Error ? error.message : "Could not load cosmetic settings.");
    });
    return () => controller.abort();
  }, [userId, isGuest]);

  async function uploadCustomLoader(file: File) {
    if (cosmeticBusy) return;
    setCosmeticBusy(true); setCosmeticError("");
    try {
      if (isGuest) {
        await inspectLoaderPng(file);
        setCustomLoaderUrl(await readImageDataUrl(file, "image/png"));
        setEquippedLoadingItemId(CUSTOM_LOADER_ITEM_ID);
        return;
      }
      const form = new FormData(); form.set("file", file);
      const response = await authenticatedFetch("/api/shop/cosmetics", { method: "POST", body: form });
      const payload = await response.json() as { imageDataUrl?: string; equippedLoadingItemId?: string | null; error?: string };
      if (!response.ok || !payload.imageDataUrl) throw new Error(payload.error ?? "Could not upload the loading icon.");
      setCustomLoaderUrl(payload.imageDataUrl);
      setEquippedLoadingItemId(payload.equippedLoadingItemId ?? CUSTOM_LOADER_ITEM_ID);
    } catch (uploadError) { setCosmeticError(uploadError instanceof Error ? uploadError.message : "Could not upload the loading icon."); }
    finally { setCosmeticBusy(false); }
  }

  async function equipLoadingItem(itemId: string | null) {
    if (isGuest) { setEquippedLoadingItemId(itemId); return; }
    if (cosmeticBusy) return;
    setCosmeticBusy(true); setCosmeticError("");
    try {
      const response = await authenticatedFetch("/api/shop/cosmetics", { method: "PUT", body: JSON.stringify({ loadingItemId: itemId }) });
      const payload = await response.json() as { equippedLoadingItemId?: string | null; error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not change the loading icon.");
      setEquippedLoadingItemId(payload.equippedLoadingItemId ?? null);
    } catch (equipError) { setCosmeticError(equipError instanceof Error ? equipError.message : "Could not change the loading icon."); }
    finally { setCosmeticBusy(false); }
  }

  async function saveCustomAccent(color: string) {
    if (isGuest) {
      setCustomAccentColor(color);
      setEquippedAccentColor(color);
      setColorEditor(null);
      return;
    }
    if (cosmeticBusy) return;
    setCosmeticBusy(true); setCosmeticError("");
    try {
      const response = await authenticatedFetch("/api/shop/cosmetics/accent", { method: "POST", body: JSON.stringify({ color }) });
      const payload = await response.json() as { color?: string; equippedAccentColor?: string | null; error?: string };
      if (!response.ok || !payload.color) throw new Error(payload.error ?? "Could not save the accent color.");
      setCustomAccentColor(payload.color);
      setAccentDraft(payload.color);
      setEquippedAccentColor(payload.equippedAccentColor ?? payload.color);
      setColorEditor(null);
    } catch (accentError) { setCosmeticError(accentError instanceof Error ? accentError.message : "Could not save the accent color."); }
    finally { setCosmeticBusy(false); }
  }

  async function equipAccent(color: string | null) {
    if (isGuest) { setEquippedAccentColor(color); return; }
    if (cosmeticBusy) return;
    setCosmeticBusy(true); setCosmeticError("");
    try {
      const response = await authenticatedFetch("/api/shop/cosmetics/accent", { method: "PUT", body: JSON.stringify({ color }) });
      const payload = await response.json() as { equippedAccentColor?: string | null; error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not change the accent color.");
      setEquippedAccentColor(payload.equippedAccentColor ?? null);
    } catch (accentError) { setCosmeticError(accentError instanceof Error ? accentError.message : "Could not change the accent color."); }
    finally { setCosmeticBusy(false); }
  }

  async function saveCustomTextColor(color: string) {
    if (isGuest) {
      setCustomTextColor(color);
      setEquippedBodyTextColor(color);
      setColorEditor(null);
      return;
    }
    if (cosmeticBusy) return;
    setCosmeticBusy(true); setCosmeticError("");
    try {
      const response = await authenticatedFetch("/api/shop/cosmetics/text", { method: "POST", body: JSON.stringify({ color }) });
      const payload = await response.json() as { color?: string; equippedBodyTextColor?: string | null; error?: string };
      if (!response.ok || !payload.color) throw new Error(payload.error ?? "Could not save the text color.");
      setCustomTextColor(payload.color);
      setTextColorDraft(payload.color);
      setEquippedBodyTextColor(payload.equippedBodyTextColor ?? payload.color);
      setColorEditor(null);
    } catch (textError) { setCosmeticError(textError instanceof Error ? textError.message : "Could not save the text color."); }
    finally { setCosmeticBusy(false); }
  }

  async function equipBodyTextColor(color: string | null) {
    if (isGuest) { setEquippedBodyTextColor(color); return; }
    if (cosmeticBusy) return;
    setCosmeticBusy(true); setCosmeticError("");
    try {
      const response = await authenticatedFetch("/api/shop/cosmetics/text", { method: "PUT", body: JSON.stringify({ color }) });
      const payload = await response.json() as { equippedBodyTextColor?: string | null; error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not change the text color.");
      setEquippedBodyTextColor(payload.equippedBodyTextColor ?? null);
    } catch (textError) { setCosmeticError(textError instanceof Error ? textError.message : "Could not change the text color."); }
    finally { setCosmeticBusy(false); }
  }

  async function equipCleanMode(enabled: boolean) {
    if (isGuest) {
      setCleanMode(enabled);
      return;
    }
    if (cosmeticBusy) return;
    setCosmeticBusy(true); setCosmeticError("");
    try {
      const response = await authenticatedFetch("/api/shop/cosmetics/clean", { method: "PUT", body: JSON.stringify({ enabled }) });
      const payload = await response.json() as { cleanMode?: boolean; error?: string };
      if (!response.ok || typeof payload.cleanMode !== "boolean") throw new Error(payload.error ?? "Could not change Clean mode.");
      setCleanMode(payload.cleanMode);
    } catch (cleanError) { setCosmeticError(cleanError instanceof Error ? cleanError.message : "Could not change Clean mode."); }
    finally { setCosmeticBusy(false); }
  }

  async function saveBackgroundColor(color: string) {
    if (isGuest) {
      setCustomBackground({ kind: "color", value: color, mimeType: null });
      setBackgroundEnabled(true);
      setColorEditor(null);
      return;
    }
    if (cosmeticBusy) return;
    setCosmeticBusy(true); setCosmeticError("");
    try {
      const response = await authenticatedFetch("/api/shop/cosmetics/background", { method: "POST", body: JSON.stringify({ color }) });
      const payload = await response.json() as { background?: { kind: "color"; value: string; mimeType: null }; enabled?: boolean; error?: string };
      if (!response.ok || !payload.background) throw new Error(payload.error ?? "Could not save the background color.");
      setCustomBackground(payload.background); setBackgroundEnabled(payload.enabled === true); setBackgroundColorDraft(payload.background.value);
      setColorEditor(null);
    } catch (backgroundError) { setCosmeticError(backgroundError instanceof Error ? backgroundError.message : "Could not save the background color."); }
    finally { setCosmeticBusy(false); }
  }

  async function uploadCustomBackground(file: File) {
    if (cosmeticBusy) return;
    setCosmeticBusy(true); setCosmeticError("");
    try {
      if (isGuest) {
        const { mimeType } = await inspectBackground(file);
        setCustomBackground({ kind: "image", value: await readImageDataUrl(file, mimeType), mimeType });
        setBackgroundEnabled(true);
        return;
      }
      const form = new FormData(); form.set("file", file);
      const response = await authenticatedFetch("/api/shop/cosmetics/background", { method: "POST", body: form });
      const payload = await response.json() as { background?: { kind: "image"; value: string; mimeType: string }; enabled?: boolean; error?: string };
      if (!response.ok || !payload.background) throw new Error(payload.error ?? "Could not upload the background.");
      setCustomBackground(payload.background); setBackgroundEnabled(payload.enabled === true);
    } catch (backgroundError) { setCosmeticError(backgroundError instanceof Error ? backgroundError.message : "Could not upload the background."); }
    finally { setCosmeticBusy(false); }
  }

  async function equipCustomBackground(enabled: boolean) {
    if (isGuest) { setBackgroundEnabled(enabled); return; }
    if (cosmeticBusy) return;
    setCosmeticBusy(true); setCosmeticError("");
    try {
      const response = await authenticatedFetch("/api/shop/cosmetics/background", { method: "PUT", body: JSON.stringify({ enabled }) });
      const payload = await response.json() as { enabled?: boolean; error?: string };
      if (!response.ok || typeof payload.enabled !== "boolean") throw new Error(payload.error ?? "Could not change the background.");
      setBackgroundEnabled(payload.enabled);
    } catch (backgroundError) { setCosmeticError(backgroundError instanceof Error ? backgroundError.message : "Could not change the background."); }
    finally { setCosmeticBusy(false); }
  }

  function closeColorEditor() {
    setAccentDraft(customAccentColor || "#818CF8");
    setTextColorDraft(customTextColor || "#D1D5DB");
    if (customBackground?.kind === "color") setBackgroundColorDraft(customBackground.value);
    setColorEditor(null);
  }

  async function resetDisplayDefaults() {
    if (cosmeticBusy) return;
    setCosmeticBusy(true); setCosmeticError("");
    try {
      if (!isGuest) {
        const responses = await Promise.all([
          authenticatedFetch("/api/shop/cosmetics", { method: "PUT", body: JSON.stringify({ loadingItemId: null }) }),
          authenticatedFetch("/api/shop/cosmetics/accent", { method: "PUT", body: JSON.stringify({ color: null }) }),
          authenticatedFetch("/api/shop/cosmetics/text", { method: "PUT", body: JSON.stringify({ color: null }) }),
          authenticatedFetch("/api/shop/cosmetics/clean", { method: "PUT", body: JSON.stringify({ enabled: true }) }),
          authenticatedFetch("/api/shop/cosmetics/background", { method: "PUT", body: JSON.stringify({ enabled: false }) }),
        ]);
        if (responses.some(response => !response.ok)) throw new Error("Could not reset every display preference.");
      }
      setEquippedLoadingItemId(null);
      setEquippedAccentColor(null);
      setEquippedBodyTextColor(null);
      setCleanMode(true);
      setBackgroundEnabled(false);
      changeTheme(window.matchMedia("(prefers-color-scheme: dark)").matches);
      setSettings(current => ({ ...current, consensusDropdownDefaultOpen: false }));
      closeColorEditor();
    } catch (resetError) { setCosmeticError(resetError instanceof Error ? resetError.message : "Could not reset display preferences."); }
    finally { setCosmeticBusy(false); }
  }

  useEffect(() => {
    const url = new URL(window.location.href);
    const incoming = url.searchParams.get("ref")?.trim() ?? "";
    const validIncoming = /^[A-Za-z0-9_-]{12,32}$/.test(incoming) ? incoming : "";
    if (validIncoming) window.localStorage.setItem(REFERRAL_CODE_KEY, validIncoming);
    if (url.searchParams.has("ref")) {
      url.searchParams.delete("ref");
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    }
  }, []);

  useEffect(() => {
    if (!pendingReferralCode || !userId || isGuest) return;
    let active = true;
    void authenticatedFetch("/api/shop/referral", {
      method: "POST",
      body: JSON.stringify({ code: pendingReferralCode }),
    }).then((response) => {
      if (!active || response.status >= 500) return;
      window.localStorage.removeItem(REFERRAL_CODE_KEY);
      setPendingReferralCode("");
    }).catch(() => { /* Keep the referral code so a later authenticated session can retry. */ });
    return () => { active = false; };
  }, [pendingReferralCode, userId, isGuest]);

  useEffect(() => {
    const dismissOutside = (event: Event) => {
      const picker = modelPickerRef.current;
      if (picker?.open && event.target instanceof Node && !picker.contains(event.target)) {
        picker.open = false;
      }
    };
    document.addEventListener("pointerdown", dismissOutside, true);
    document.addEventListener("focusin", dismissOutside);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside, true);
      document.removeEventListener("focusin", dismissOutside);
    };
  }, []);

  useEffect(() => {
    if (showSettings && modelPickerRef.current) modelPickerRef.current.open = false;
  }, [showSettings]);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const field = composerRef.current;
    if (!field) return;
    const maximumHeight = window.matchMedia("(max-width: 600px)").matches ? 112 : 180;
    field.style.height = "auto";
    field.style.overflowY = "hidden";
    if (!input) {
      field.scrollTop = 0;
      return;
    }
    // scrollHeight includes padding, but not the border-box borders.
    const borderHeight = field.offsetHeight - field.clientHeight;
    const height = field.scrollHeight + borderHeight;
    field.style.height = `${Math.min(height, maximumHeight)}px`;
    field.style.overflowY = height > maximumHeight ? "auto" : "hidden";
  }, [input]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setComposerPromptIndex(current => nextComposerPromptIndex(current));
    }, 10_000);
    return () => window.clearInterval(interval);
  }, []);
  function setActiveChatId(id: string) {
    // Discard a pending read when switching chats; attachments belong to a draft.
    setActiveChatIdState(id);
    setReplyTo(null);
    draftGeneration.current += 1;
    setPastedImages([]);
    setAttachedDocuments([]);
    setAttachmentError(null);
    setIsDraggingFiles(false);
    dragDepth.current = 0;
  }

  const [lastRequest, setLastRequest] = useState<{ messages: ChatTurn[]; userTurn: ChatTurn; sessionId: string; requestId: string; retryable?: boolean } | null>(null);
  const activeSession = sessions.find((session) => session.id === activeChatId) ?? sessions[0];
  // Project context belongs to the chat. A stale folder selection must never
  // expose shared project files to a personal chat.
  const activeProject = projectForChat(projects, activeSession);
  const workspace = usageSummary?.workspace;
  const dailyBlocked = usageSummary?.dailyLimitReached;
  const topupKind = "budget_topup";
  const topupPrice = (TOPUP_AMOUNT / 100).toFixed(2);
  const topupLabel = `Add US$${(TOPUP_MICROS / 1e6).toFixed(2)} of usage · C$${topupPrice}`;
  const offerTopup = !usageError && (usageSummary?.topupAvailable || budgetLimit);
  const premium = !isGuest && !usageError && workspace?.premium === true;
  const workspaceLimits = getWorkspaceLimits(premium ? "premium" : "free", usageSummary?.subscriptionStatus, ownedCosmetics);
  const activeModeItems = premium ? ownedCosmetics : [];
  const settings = useMemo(() => premium ? savedSettings : freeSettings(savedSettings), [premium, savedSettings]);
  const canUpload = premium && (usageSummary?.founderPremium ||
    Date.parse(usageSummary?.subscriptionPeriodEnd ?? usageSummary?.periodEnd ?? "") > Date.now());
  const uploadLabel = canUpload ? "Upload files" : UPLOADS_REQUIRE_PREMIUM;
  const chatLimitReached = sessions.length + (workspace?.lockedChats ?? 0) >= workspaceLimits.chatLimit;
  const projectLimitReached = projects.length + (workspace?.lockedProjects ?? 0) >= workspaceLimits.projectLimit;
  const workspaceLimitLabel = workspaceLimits.premium ? "Premium" : "Free";
  const chatHint = !chatLimitReached ? "New chat" : premium ? "Premium chat limit reached" :
    `Free allows ${workspaceLimits.chatLimit} chats. Upgrade for more.`;
  const projectHint = !projectLimitReached ? "New project folder" : premium ? "Premium project limit reached" :
    `Free allows ${workspaceLimits.projectLimit} project. Upgrade for more.`;
  const uploadHint = canUpload ? "Upload files" : "File uploads require Premium.";
  const formatWorkspaceLimit = (value: number) => Number.isFinite(value) ? value.toString() : "unlimited";

  const previousAccess = useRef<{ userId: string; premium: boolean } | null>(null);
  useEffect(() => {
    if (!userId || !workspace || !authChecked || usageError) return;
    const previous = previousAccess.current;
    if (previous?.userId === userId && previous.premium !== premium) {
      if (isLoading) return;
      const timer = window.setTimeout(() => {
        previousAccess.current = { userId, premium };
        setAuthChecked(false);
        setGuestRetryNonce(value => value + 1);
      }, 0);
      return () => window.clearTimeout(timer);
    }
    previousAccess.current = { userId, premium };
  }, [userId, workspace, authChecked, usageError, premium, isLoading]);

  useEffect(() => {
    if (!userId) return;
    const refresh = () => { if (document.visibilityState === "visible") void refreshUsageSummary(); };
    document.addEventListener("visibilitychange", refresh);
    const nextReset = dailyBlocked ? usageSummary?.dailyResetAt : usageSummary?.subscriptionPeriodEnd ?? usageSummary?.periodEnd;
    const remaining = Date.parse(nextReset ?? "") - Date.now();
    const timer = (premium || dailyBlocked) && remaining > 0
      ? window.setTimeout(refresh, Math.min(remaining + 1000, 2_147_483_647)) : undefined;
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.clearTimeout(timer);
    };
  }, [userId, premium, dailyBlocked, usageSummary, refreshUsageSummary]);

  const chat = activeSession?.chat ?? EMPTY_CHAT;
  const result = activeSession?.result ?? null;
  const activeQueuedPrompts = queuedPrompts.filter(prompt => prompt.sessionId === activeChatId);
  const activeQueuedPromptCount = activeQueuedPrompts.length;

  useEffect(() => {
    let active = true;
    let loadVersion = 0;
    async function loadAccount() {
      const version = ++loadVersion;
      const isCurrent = () => active && loadVersion === version;
      setGuestPhase("loading");
      setGuestError("");
      setProjectReady(false);
      setProjects([]);
      chatSaves.current.clear();
      setSessions([]);
      window.localStorage.removeItem(CHAT_HISTORY_KEY);
      let confirmedId: string | null;
      try { confirmedId = await ensureBrowserSession(); }
      catch (guestFailure) {
        if (isCurrent()) {
          const code = guestFailure instanceof GuestInitializationError ? guestFailure.code : guestFailureCode(guestFailure);
          if (code === "signup_link") {
            window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
          }
          setGuestError(guestFailureMessage(code));
          setGuestPhase("failed");
          setUserId("");
          setAuthChecked(true);
        }
        return;
      }
      const { data, error: authError } = await supabase.auth.getUser();
      if (!isCurrent()) return;
      if (!data.user) {
        setUserEmail("");
        setUserId("");
        setAuthChecked(true);
        setGuestPhase("failed");
        setGuestError(guestFailureMessage(guestFailureCode(authError)));
        return;
      }
      if (data.user.is_anonymous) {
        try {
          const statusResponse = await authenticatedFetch("/api/guest/status", { headers: { "Cache-Control": "no-store" } });
          const status = await statusResponse.json() as { ready?: boolean; code?: string };
          if (!isCurrent()) return;
          if (!statusResponse.ok || !status.ready) throw new GuestInitializationError(guestFailureCode({ status: statusResponse.status, code: status.code }));
        } catch (guestFailure) {
          if (isCurrent()) {
            const code = guestFailure instanceof GuestInitializationError ? guestFailure.code : guestFailureCode(guestFailure);
            setGuestError(guestFailureMessage(code));
            setGuestPhase("failed");
            setUserId("");
            setAuthChecked(true);
          }
          return;
        }
      }
      setGuestError("");
      setGuestPhase("ready");
      setIsGuest(data.user.is_anonymous === true);
      setUserEmail(data.user.is_anonymous ? "" : data.user.email ?? "");
      setUserId(data.user.id);
      if (confirmedId === data.user.id && !data.user.is_anonymous) setVerifiedUserId(confirmedId);
      setLegalAcceptanceChecked(false);
      setLegalAcceptanceError("");
      try {
        const legalResponse = await authenticatedFetch("/api/legal/acceptance", { headers: { "Cache-Control": "no-store" } });
        const legalPayload = await legalResponse.json() as { accepted?: boolean; error?: string };
        if (!isCurrent()) return;
        if (!legalResponse.ok) throw new Error(legalPayload.error ?? "Legal acceptance is unavailable.");
        setLegalAccepted(legalPayload.accepted === true);
      } catch (legalError) {
        if (!isCurrent()) return;
        setLegalAccepted(false);
        setLegalAcceptanceError(legalError instanceof Error ? legalError.message : "Legal acceptance is unavailable.");
      } finally {
        if (isCurrent()) setLegalAcceptanceChecked(true);
      }
      if (!data.user.is_anonymous) {
        try {
          const profileResponse = await authenticatedFetch("/api/settings/profiles");
          const profilePayload = await profileResponse.json() as { current?: { id: string; settings: Partial<AppSettings> }; error?: string };
          if (!isCurrent()) return;
          if (!profileResponse.ok) throw new Error(profilePayload.error ?? "Could not load settings.");
          const record = profilePayload.current;
          const loaded = record ? normalizeSettings(record.settings) : defaultSettings;
          setSettingsRecord({ userId: data.user.id, id: record?.id ?? crypto.randomUUID(), loaded });
          setSettings(loaded);
          setProfileSyncError("");
        } catch (loadError) {
          if (!isCurrent()) return;
          setSettingsRecord(null);
          setProfileSyncError(loadError instanceof Error ? loadError.message : "Settings storage error.");
          setSettingsLoaded(true);
          setAuthChecked(true);
          return;
        }
      }
      const { data: remoteProjects, error: projectsError } = await supabase.from("projects").select("id, name, files").order("created_at");
      if (!isCurrent()) return;
      setProjects((remoteProjects ?? []) as Project[]);
      setProjectReady(!projectsError);
      setProjectError(projectsError ? "Projects need setup: run supabase/projects_migration.sql in your Supabase SQL Editor." : "");
      const { data: remoteChats, error: chatError } = await supabase
        .from("chat_sessions")
        .select("*")
        .order("updated_at", { ascending: false });
      if (!isCurrent()) return;
      if (chatError) {
        setProfileSyncError(`Chat history error: ${chatError.message}`);
      } else if (remoteChats?.length) {
        const nextSessions = sortChatsByPinAndActivity((remoteChats as ChatSession[]).map(hydrateSessionResults));
        for (const session of nextSessions) {
          chatSaves.current.set(session.id, { latest: session, saved: true, pending: Promise.resolve() });
        }
        setSessions(nextSessions);
        setActiveChatId(nextSessions[0].id);
        setSelectedProjectId(nextSessions[0].project_id ?? null);
        setExpandedFolders(nextSessions[0].project_id ? [nextSessions[0].project_id] : []);
      } else {
        const firstSession = createChatSession();
        setSessions([firstSession]);
        setActiveChatId(firstSession.id);
        setSelectedProjectId(null);
      }
      setSettingsLoaded(true);
      setAuthChecked(true);
    }
    loadAccount();
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      // The initial load already handles an empty session by starting guest sign-in.
      if (event === "INITIAL_SESSION" && !session) return;
      if (session?.user) {
        if (browserSessionPromise) return;
        setAuthChecked(false);
        setIsGuest(session.user.is_anonymous === true);
        setUserEmail(session.user.is_anonymous ? "" : session.user.email ?? "");
        setUserId(session.user.id);
        loadVersion++;
        window.setTimeout(() => { if (active) void loadAccount(); }, 0);
      } else {
        loadVersion++;
        setVerifiedUserId("");
        setUserEmail("");
        setUserId("");
        setIsGuest(true);
        setLegalAccepted(false);
        setLegalAcceptanceChecked(false);
        setPendingLegalAcceptance(false);
        setLegalAcceptanceError("");
        setGuestPhase("loading");
        setAuthChecked(true);
      }
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [guestRetryNonce]);

  function retryGuestInitialization() {
    setGuestError("");
    setGuestPhase("loading");
    setAuthChecked(false);
    setGuestRetryNonce(value => value + 1);
  }

  async function acceptCurrentLegalTerms(context: "guest" | "signup" | "account" | "checkout", confirmed = pendingLegalAcceptance) {
    if (legalAcceptanceBusy || !confirmed) return false;
    setLegalAcceptanceBusy(true);
    setLegalAcceptanceError("");
    try {
      const response = await authenticatedFetch("/api/legal/acceptance", { method: "POST", body: JSON.stringify({
        termsVersion: CURRENT_TERMS_VERSION, privacyVersion: CURRENT_PRIVACY_VERSION, context,
      }) });
      const payload = await response.json() as { accepted?: boolean; error?: string };
      if (!response.ok || !payload.accepted) throw new Error(payload.error ?? "Could not record acceptance.");
      setLegalAccepted(true);
      return true;
    } catch (acceptanceError) {
      setLegalAcceptanceError(acceptanceError instanceof Error ? acceptanceError.message : "Could not record acceptance.");
      return false;
    } finally {
      setLegalAcceptanceBusy(false);
    }
  }

  useEffect(() => {
    if (!settingsLoaded || !authChecked || isGuest) return;
    if (!userId) {
      window.localStorage.removeItem(LEGACY_PROFILES_KEY);
      window.localStorage.removeItem(LEGACY_SETTINGS_KEY);
      return;
    }
    window.localStorage.removeItem(LEGACY_PROFILES_KEY);
    if (settingsRecord?.userId !== userId || savedSettings === settingsRecord.loaded) return;
    const controller = new AbortController();
    authenticatedFetch("/api/settings/profiles", {
      method: "PUT",
      signal: controller.signal,
      body: JSON.stringify({ id: settingsRecord.id, name: "Settings", settings: savedSettings }),
    }).then(async (response) => {
      const payload = await response.json() as { current?: { id: string; settings: Partial<AppSettings> }; error?: string };
      if (controller.signal.aborted) return;
      if (response.status === 409 && payload.current) {
        const loaded = normalizeSettings(payload.current.settings);
        setSettingsRecord({ userId, id: payload.current.id, loaded });
        setSettings(loaded);
        setProfileSyncError("");
      } else if (!response.ok) {
        setProfileSyncError(payload.error ?? "Settings save error.");
      } else {
        setProfileSyncError("");
      }
    }).catch(() => {
      if (!controller.signal.aborted) setProfileSyncError("Settings save error. Check your connection.");
    });
    return () => controller.abort();
  }, [savedSettings, settingsRecord, settingsLoaded, userId, authChecked, isGuest]);

  useEffect(() => {
    if (!authChecked || !userId || !projectReady) return;
    const saves = chatSaves.current;
    for (const session of sessions) {
      const previous = saves.get(session.id);
      if (previous?.latest === session) continue;
      const save = previous ?? { latest: session, saved: false, pending: Promise.resolve() };
      save.latest = session;
      saves.set(session.id, save);

      // A new ID is invisible to the Active chats policy until its insert commits.
      // Serialize writes for this chat so a fast first message follows the insert.
      save.pending = save.pending.then(async () => {
        if (saves.get(session.id) !== save || save.latest !== session) return;
        const values = {
          title: session.title,
          pinned: session.pinned === true,
          project_id: session.project_id ?? null,
          chat: session.chat,
          result: session.result,
          updated_at: session.updated_at,
        };
        const table = supabase.from("chat_sessions");
        const result = save.saved
          ? await table.update(values).eq("id", session.id).eq("user_id", userId).select("id")
          : await table.insert({ ...values, id: session.id, user_id: userId });
        if (saves.get(session.id) !== save) return;
        if (!result.error && (!save.saved || result.data?.length)) {
          save.saved = true;
          setProfileSyncError(current => current.startsWith("Chat history save error:") ? "" : current);
        } else if (result.error && /(?:FREE|WORKSPACE)_CHAT_LIMIT/.test(result.error.message)) {
          // A concurrent save can fill the last available slot.
          setProfileSyncError(current => current.startsWith("Chat history save error:") ? "" : current);
        } else if (result.error?.message.includes("PREMIUM_UPLOAD_REQUIRED")) {
          setAttachmentError(UPLOADS_REQUIRE_PREMIUM);
        } else {
          setProfileSyncError("Chat history save error: This chat could not be saved. Check your connection and plan.");
        }
      });
    }
  }, [authChecked, sessions, userId, projectReady]);

  useEffect(() => {
    const storedTheme = window.localStorage.getItem(THEME_KEY);
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const nextTheme = storedTheme ? storedTheme === "dark" : prefersDark;
    const frame = window.requestAnimationFrame(() => setIsDark(nextTheme));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  function changeTheme(dark: boolean) {
    setIsDark(dark);
    if (!isGuest) window.localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
  }

  useEffect(() => {
    const storedSidebarState = window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
    const collapsed = storedSidebarState === null
      ? window.matchMedia("(max-width: 840px)").matches
      : storedSidebarState === "true";
    const frame = window.requestAnimationFrame(() => setSidebarCollapsed(collapsed));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  function setSidebarVisibility(collapsed: boolean) {
    setSidebarCollapsed(collapsed);
    window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(collapsed));
  }

  useEffect(() => {
    if (viewportRef.current) {
      viewportRef.current.scrollTop = viewportRef.current.scrollHeight;
    }
  }, [chat, result, isLoading]);

  useEffect(() => {
    if (!userId) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setModelDiscoveryErrors({});
      try {
        const response = await authenticatedFetch("/api/models", {
          method: "POST",
          signal: controller.signal,
          // Opening a model picker requests the provider's latest account-scoped
          // catalog instead of waiting for the normal one-hour server cache.
          body: JSON.stringify({ refresh: modelRefresh > 0 }),
        });
        const payload = await response.json() as {
          models?: ModelCatalog;
          defaults?: Record<ProviderName, string>;
          useEconomyDefaults?: boolean;
          loaded?: Record<ProviderName, boolean>;
          errors?: Partial<Record<ProviderName, string>>;
        };
        if (controller.signal.aborted) return;
        if (!response.ok) throw new Error("Models unavailable");
        if (payload.models) {
          setModelCatalog(payload.models);
          setSettings((current) => {
            const applyEconomy = payload.useEconomyDefaults && !current.economyDefaultsApplied;
            const nextSettings = { ...current, economyDefaultsApplied: true };
            for (const provider of PROVIDERS) {
              const available = payload.models?.[provider] ?? [];
              if (!payload.loaded?.[provider]) continue;
              if (!available.length) {
                nextSettings[provider] = { ...current[provider], enabled: false };
                continue;
              }
              if (!applyEconomy && current[provider].manualModel && available.includes(current[provider].model)) continue;
              const preferred = payload.defaults?.[provider] ?? available[0];
              nextSettings[provider] = { ...current[provider], model: preferred };
            }
            if (!PROVIDERS.some(provider => nextSettings[provider].enabled)) {
              const first = PROVIDERS.find(provider => payload.models?.[provider].length);
              if (first) nextSettings[first] = { ...nextSettings[first], enabled: true };
            }
            return nextSettings;
          });
        }
        setModelDiscoveryErrors(payload.errors ?? {});
      } catch {
        if (!controller.signal.aborted) {
          setModelDiscoveryErrors({
            GPT: "Could not refresh models. Please try again shortly.",
            Gemini: "Could not refresh models. Please try again shortly.",
            Claude: "Could not refresh models. Please try again shortly.",
          });
        }
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [userId, showSettings, modelRefresh]);

  useEffect(() => {
    const billingReturn = new URLSearchParams(window.location.search).get("billing");
    if (!userId || (billingReturn !== "return" && billingReturn !== "topup")) return;
    const openTimer = window.setTimeout(() => { setSettingsTab(1); setShowSettings(true); }, 0);
    let attempts = 0;
    const timer = window.setInterval(async () => {
      attempts += 1;
      if (attempts >= 10) window.clearInterval(timer);
      try {
        const response = await authenticatedFetch("/api/usage");
        if (!response.ok) return;
        const usage = await response.json() as UsageSummary;
        setUsageSummary(usage);
        if (billingReturn === "topup" ? usage.packMicros > 0 : usage.plan === "premium") {
          window.clearInterval(timer);
          window.history.replaceState(null, "", window.location.pathname);
        }
      } catch { /* The normal usage refresh can retry later. */ }
    }, 2000);
    return () => { window.clearTimeout(openTimer); window.clearInterval(timer); };
  }, [userId]);

  async function runRequest(requestMessages: ChatTurn[], sessionId: string, requestId: string, requestSettings: AppSettings = settings, retryOf?: string): Promise<ChatTurn[]> {
    const controller = new AbortController();
    generationController.current = controller;
    if (!premium) requestSettings = freeSettings(requestSettings);
    setGenerationPhase("providers");
    setGenerationModelCount(PROVIDERS.filter(p => requestSettings[p].enabled).length);
    try {
      const response = await authenticatedFetch("/api/chat", {
        signal: controller.signal,
        headers: { Accept: "application/x-ndjson" },
        method: "POST",
        body: JSON.stringify({ messages: prepareProjectMessages(requestMessages, projectForChat(projects, sessions.find(session => session.id === sessionId))?.files, canUpload), settings: requestSettings, requestId, conversationId: sessionId, retryOf }),
      });

      const { payload, ok } = await readGenerationResponse<ResponsePayload & { error?: string; upgradeRequired?: boolean }>(response, phase => {
        if (!controller.signal.aborted && generationController.current === controller) setGenerationPhase(phase);
      });
      if (controller.signal.aborted || generationController.current !== controller) return requestMessages;
      setLastRequest((current) => current?.requestId === requestId
        ? (!ok && !payload.requestId && retryOf
          ? { ...current, requestId: retryOf, retryable: true }
          : { ...current, retryable: payload.retryable === true }) : current);

      setBudgetLimit(payload.budgetLimit);
      if (!ok) {
        await refreshUsageSummary();
        if (payload.upgradeRequired) openUpgrade();
        const providerErrors = payload.errors?.length
          ? `\n${payload.errors.map((item) => `${item.provider}: ${item.message}`).join("\n")}`
          : "";
        throw new Error(`${payload.error ?? "Unable to fetch consensus."}${providerErrors}`);
      }

      void refreshUsageSummary();
      setStatusText(payload.responses.length === 1 ? `Answer ready from ${payload.responses[0].provider}.` : payload.errors?.length ? "Merune ready with provider errors." : "Merune ready.");
      const completedMessages = [...requestMessages, {
        role: "assistant" as const,
        content: payload.consensus || "Here is the synthesized consensus.",
        result: payload,
      }];
      setSessions((current) => current.map((session) => {
        if (session.id !== sessionId) return session;
        return { ...session, chat: completedMessages, result: payload, updated_at: new Date().toISOString() };
      }));
      return completedMessages;
    } catch (submitError) {
      if (controller.signal.aborted || generationController.current !== controller) return requestMessages;
      setError(submitError instanceof Error ? submitError.message : "Something went wrong.");
      setStatusText("The request failed. Please try again.");
      return requestMessages;
    } finally {
      if (generationController.current === controller) generationController.current = null;
    }
  }

  function enqueuePrompt(prompt: QueuedPrompt) {
    queuedPromptsRef.current = [...queuedPromptsRef.current, prompt];
    setQueuedPrompts(queuedPromptsRef.current);
  }

  function clearQueuedPrompts(sessionId?: string) {
    queuedPromptsRef.current = sessionId
      ? queuedPromptsRef.current.filter(prompt => prompt.sessionId !== sessionId)
      : [];
    setQueuedPrompts(queuedPromptsRef.current);
  }

  function takeQueuedPrompt() {
    const prompt = queuedPromptsRef.current[0];
    if (!prompt) return null;
    queuedPromptsRef.current = queuedPromptsRef.current.slice(1);
    setQueuedPrompts(queuedPromptsRef.current);
    return prompt;
  }

  async function waitForQueuedRequestSlot(previousRequestStartedAt: number) {
    const remaining = Math.max(0, 5000 - (Date.now() - previousRequestStartedAt));
    if (!remaining) return true;
    const controller = new AbortController();
    queueDelayController.current = controller;
    await new Promise<void>((resolve) => {
      const timer = window.setTimeout(resolve, remaining);
      controller.signal.addEventListener("abort", () => {
        window.clearTimeout(timer);
        resolve();
      }, { once: true });
    });
    if (queueDelayController.current === controller) queueDelayController.current = null;
    return !controller.signal.aborted;
  }

  async function runRequestQueue(initialMessages: ChatTurn[], sessionId: string, requestId: string, requestSettings: AppSettings, retryOf?: string) {
    requestQueueActiveRef.current = true;
    setIsLoading(true);
    setProcessingSessionId(sessionId);
    try {
      const messagesBySession = new Map<string, ChatTurn[]>();
      let previousRequestStartedAt = Date.now();
      let messages = await runRequest(initialMessages, sessionId, requestId, requestSettings, retryOf);
      messagesBySession.set(sessionId, messages);
      let queued = takeQueuedPrompt();
      while (queued) {
        if (!await waitForQueuedRequestSlot(previousRequestStartedAt)) break;
        const prompt = queued;
        const baseMessages = messagesBySession.get(prompt.sessionId)
          ?? sessionsRef.current.find(session => session.id === prompt.sessionId)?.chat
          ?? [];
        const queuedMessages = [...baseMessages, prompt.userTurn];
        const queuedRequestId = crypto.randomUUID();
        setProcessingSessionId(prompt.sessionId);
        setLastRequest({ messages: queuedMessages, userTurn: prompt.userTurn, sessionId: prompt.sessionId, requestId: queuedRequestId });
        setSessions(current => current.map(session => session.id === prompt.sessionId ? {
          ...session,
          chat: queuedMessages,
          result: null,
          title: session.title === "New chat" ? prompt.title : session.title,
          updated_at: new Date().toISOString(),
        } : session));
        setError(null);
        setStatusText(`Asking ${getEnabledProviderLabel(prompt.settings)}…`);
        previousRequestStartedAt = Date.now();
        messages = await runRequest(queuedMessages, prompt.sessionId, queuedRequestId, prompt.settings);
        messagesBySession.set(prompt.sessionId, messages);
        queued = takeQueuedPrompt();
      }
    } finally {
      requestQueueActiveRef.current = false;
      setIsLoading(false);
      setProcessingSessionId(null);
    }
  }

  function changeProviders(next: AppSettings) {
    if (premium) return setSettings(next);
    setSettings(current => {
      const updated = { ...current };
      for (const provider of PROVIDERS) {
        updated[provider] = { ...current[provider], enabled: next[provider].enabled };
      }
      return updated;
    });
  }

  function openUpgrade() {
    focusPlans.current = true;
    setChatMenu(null);
    setSettingsTab(1);
    setShowSettings(true);
  }

  function openFilePicker(picker: HTMLInputElement | null) {
    if (!canUpload) return openUpgrade();
    picker?.click();
  }

  async function attachFiles(files: File[], projectId?: string) {
    if (!files.length || readingFilesRef.current) return;
    if (!canUpload) return openUpgrade();
    readingFilesRef.current = true;
    setIsReadingFiles(true);
    setAttachmentError(null);
    const generation = draftGeneration.current;
    try {
      const project = projectId ? projects.find(p => p.id === projectId) : undefined;
      if (projectId && !project) throw new Error("Project not found.");
      const images = project ? project.files.flatMap(file => file.images) : [...pastedImages];
      const documents = project ? project.files.flatMap(file => file.documents) : [...attachedDocuments];
      const newProjectFiles: ProjectFile[] = [];
      if (files.length + images.length + documents.length > 8) throw new Error("Attach up to 4 images and 4 documents.");
      for (const file of files) {
        const imageStart = images.length;
        const documentStart = documents.length;
        const type = classifyFile(file);
        if (type.kind === "office") {
          const { readOfficeFile } = await import("@/lib/office-attachments");
          documents.push({ name: file.name, text: await readOfficeFile(file) });
        } else if (type.kind === "pdf") {
          const { renderPdf } = await import("@/lib/pdf-attachments");
          const pdf = await renderPdf(file, 4 - images.length, () => generation !== draftGeneration.current);
          images.push(...pdf.images);
          if (pdf.reference) documents.push({ ...pdf.reference, text: "" });
        } else if (type.kind === "image") {
          const dataUrl = await readImageDataUrl(file, type.mimeType);
          images.push({ dataUrl, mimeType: type.mimeType, name: file.name });
        } else {
          const text = await file.text();
          if (!text.trim() || text.includes("\0")) throw new Error(`${file.name} does not contain readable text.`);
          documents.push({ name: file.name, text });
        }
        if (project) newProjectFiles.push({ id: crypto.randomUUID(), name: file.name, images: images.slice(imageStart), documents: documents.slice(documentStart) });
      }
      validateAttachments(project ? "" : input, images, documents);
      if (project) {
        const nextFiles = [...project.files, ...newProjectFiles];
        prepareProjectMessages([{ role: "user", content: "Reference these project files" }], nextFiles);
        await saveProjectFiles(project.id, nextFiles);
        return;
      }
      if (generation !== draftGeneration.current) return;
      setPastedImages(images);
      setAttachedDocuments(documents);
    } catch (error) {
      if (generation === draftGeneration.current) setAttachmentError(error instanceof Error ? error.message : "Unable to read files.");
    } finally {
      readingFilesRef.current = false;
      setIsReadingFiles(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!userId || guestPhase !== "ready") return;
    if (!legalAccepted) { setLegalAcceptanceError("Accept the current Terms of Service before sending a message."); return; }
    const trimmed = input.trim();
    const replyContent = withReplyContext(trimmed, replyTo);
    if ((!trimmed && !pastedImages.length && !attachedDocuments.length) || readingFilesRef.current || !activeSession) return;
    try {
      validateAttachments(replyContent, pastedImages, attachedDocuments);
      prepareProjectMessages([...chat, { role: "user", content: attachmentPrompt(replyContent, attachedDocuments), images: pastedImages, referenceDocuments: attachedDocuments.filter(file => file.pages).map(file => ({ name: file.name, pages: file.pages! })) }], activeProject?.files, canUpload);
    }
    catch (error) {
      if (error instanceof Error && error.message === UPLOADS_REQUIRE_PREMIUM) return openUpgrade();
      setAttachmentError(error instanceof Error ? error.message : "Invalid attachments.");
      return;
    }

    const userTurn: ChatTurn = { ...(replyTo ? { replyTo } : {}), role: "user", content: attachmentPrompt(replyContent, attachedDocuments), displayContent: trimmed, attachedFileNames: attachedDocuments.map(file => file.name), images: pastedImages, referenceDocuments: attachedDocuments.filter(file => file.pages).map(file => ({ name: file.name, pages: file.pages! })) };
    const title = (trimmed || attachedDocuments[0]?.name || pastedImages[0]?.name || "Image question").slice(0, 42);
    const requestSettings = normalizeSettings(settings);
    if (requestQueueActiveRef.current) {
      enqueuePrompt({ id: crypto.randomUUID(), sessionId: activeSession.id, userTurn, settings: requestSettings, title });
      setInput("");
      setReplyTo(null);
      setPastedImages([]);
      setAttachedDocuments([]);
      setAttachmentError(null);
      draftGeneration.current += 1;
      composerRef.current?.focus();
      return;
    }
    const requestMessages = [...chat, userTurn];
    const requestId = crypto.randomUUID();
    setLastRequest({ messages: requestMessages, userTurn, sessionId: activeSession.id, requestId });

    setSessions((current) => current.map((session) => session.id === activeSession.id
      ? {
          ...session,
          chat: [...session.chat, userTurn],
          result: null,
          title: session.title === "New chat" ? title : session.title,
          updated_at: new Date().toISOString(),
        }
      : session));
    setInput("");
    setReplyTo(null);
    setPastedImages([]);
    setAttachedDocuments([]);
    setAttachmentError(null);
    draftGeneration.current += 1;
    setError(null);
    setStatusText(`Asking ${getEnabledProviderLabel(settings)}…`);
    await runRequestQueue(requestMessages, activeSession.id, requestId, requestSettings);
  }

  async function retryLastRequest() {
    if (!lastRequest || lastRequest.sessionId !== activeChatId || isLoading) return;
    const requestId = crypto.randomUUID();
    setLastRequest({ ...lastRequest, requestId, retryable: false });
    setError(null);
    setStatusText("Trying again…");
    await runRequestQueue(lastRequest.messages, lastRequest.sessionId, requestId, normalizeSettings(settings), lastRequest.retryable ? lastRequest.requestId : undefined);
  }

  function changeModel(provider: ProviderName, model: string) {
    setSettings(current => ({ ...current, [provider]: { ...current[provider], model, manualModel: true } }));
  }

  async function saveCustomMode() {
    if (cosmeticBusy) return;
    const mode = normalizeCustomMode({ name: customModeNameDraft, instruction: customModeInstructionDraft });
    if (!mode) { setCosmeticError("Enter a name up to 40 characters and instructions between 10 and 1,000 characters."); return; }
    setCosmeticBusy(true); setCosmeticError("");
    try {
      const response = await authenticatedFetch("/api/shop/cosmetics/mode", { method: "POST", body: JSON.stringify(mode) });
      const payload = await response.json() as { customMode?: CustomMode; error?: string };
      const saved = normalizeCustomMode(payload.customMode);
      if (!response.ok || !saved) throw new Error(payload.error ?? "Could not save the custom mode.");
      setCustomMode(saved); setCustomModeNameDraft(saved.name); setCustomModeInstructionDraft(saved.instruction);
    } catch (error) { setCosmeticError(error instanceof Error ? error.message : "Could not save the custom mode."); }
    finally { setCosmeticBusy(false); }
  }

  async function rerunAnswer(answerIndex: number, rerunSettings: AppSettings) {
    if (isLoading || !activeSession) return;
    const answer = chat[answerIndex];
    const messages = chat.slice(0, answerIndex);
    const userTurn = messages[messages.length - 1];
    if (!answer?.result || userTurn?.role !== "user") return;
    const requestId = crypto.randomUUID();
    setSettings(rerunSettings);
    setLastRequest({ messages, userTurn, sessionId: activeSession.id, requestId, retryable: false });
    setError(null);
    setStatusText(`Asking ${getEnabledProviderLabel(rerunSettings)}…`);
    await runRequestQueue(messages, activeSession.id, requestId, normalizeSettings(rerunSettings),
      answer.result.retryable ? answer.result.requestId : undefined);
  }

  function openProject(projectId: string | null) {
    const existing = sessions.find(session => (session.project_id ?? null) === projectId);
    if (existing) setActiveChatId(existing.id);
    else {
      if (chatLimitReached) {
        if (!premium) return openUpgrade();
        setProjectError(`${workspaceLimitLabel} includes ${formatWorkspaceLimit(workspaceLimits.chatLimit)} chats. ${workspaceLimits.premium ? "Unlock Unlimited chats in Rewards." : "Upgrade to Premium to create more."}`);
        return;
      }
      const session = { ...createChatSession(), project_id: projectId };
      setSessions(current => [session, ...current]);
      setActiveChatId(session.id);
    }
    setSelectedProjectId(projectId);
    setLastRequest(null);
    setInput("");
    setError(null);
  }

  async function createProject(chatToMove?: string) {
    if (projectBusy || isLoading || isReadingFiles) return;
    if (projectLimitReached) {
      if (!premium) return openUpgrade();
      setProjectError(`${workspaceLimitLabel} includes ${formatWorkspaceLimit(workspaceLimits.projectLimit)} project${workspaceLimits.projectLimit === 1 ? "" : "s"}. ${workspaceLimits.premium ? "Unlock Unlimited projects in Rewards." : "Upgrade to Premium to create more."}`);
      return;
    }
    if (!chatToMove && chatLimitReached) {
      if (!premium) return openUpgrade();
      setProjectError(`${workspaceLimitLabel} includes ${formatWorkspaceLimit(workspaceLimits.chatLimit)} chats. Move an existing chat into the new project${workspaceLimits.premium ? ", or unlock Unlimited chats in Rewards." : ", or upgrade to Premium."}`);
      return;
    }
    const name = window.prompt("Project name")?.trim().slice(0, 100);
    if (!name || !userId || !projectReady) return;
    setProjectBusy(true);
    const project: Project = { id: crypto.randomUUID(), name, files: [] };
    const { error } = await supabase.from("projects").insert({ ...project, user_id: userId });
    setProjectBusy(false);
    if (error) { setProjectError(error.message); return; }
    setProjects(current => [...current, project]);
    setProjectError("");
    setExpandedFolders(current => [...current, project.id]);
    if (chatToMove) {
      setSessions(current => current.map(session => session.id === chatToMove ? { ...session, project_id: project.id } : session));
      if (chatToMove === activeChatId) {
        setSelectedProjectId(project.id);
        setLastRequest(null);
      }
      setChatMenu(null);
    } else {
      openProject(project.id);
    }
  }

  async function renameProject(project: Project) {
    const name = window.prompt("Project name", project.name)?.trim().slice(0, 100);
    if (!name) return;
    setProjectBusy(true);
    const { error } = await supabase.from("projects").update({ name, updated_at: new Date().toISOString() }).eq("id", project.id).eq("user_id", userId);
    setProjectBusy(false);
    if (error) { setProjectError(error.message); return; }
    setProjects(current => current.map(p => p.id === project.id ? { ...p, name } : p));
  }

  function refreshUnlockedItems() {
    if (!workspace?.lockedChats && !workspace?.lockedProjects) return;
    setAuthChecked(false);
    setGuestRetryNonce(value => value + 1);
    void refreshUsageSummary();
  }

  async function deleteProject(project: Project) {
    if (projectBusy || isLoading || isReadingFiles || !userId || !projectReady) return;
    if (!window.confirm(`Delete project "${project.name}"? Its chats will move to Chats. Shared project files will be removed.`)) return;
    setProjectBusy(true);
    setProjectError("");
    try {
      // The foreign key moves all project chats to the root atomically, including chats on other devices.
      const { data, error } = await supabase.from("projects").delete().eq("id", project.id).eq("user_id", userId).select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("Project was not deleted. Refresh and try again.");
      refreshUnlockedItems();
      setProjects(current => current.filter(p => p.id !== project.id));
      setSessions(current => current.map(session => session.project_id === project.id ? { ...session, project_id: null } : session));
      setExpandedFolders(current => current.filter(id => id !== project.id));
      if (selectedProjectId === project.id) {
        setSelectedProjectId(null);
        setLastRequest(null);
      }
    } catch (error) {
      setProjectError(error instanceof Error ? error.message : "Could not delete project. Please try again.");
    } finally {
      setProjectBusy(false);
    }
  }

  async function saveProjectFiles(projectId: string, files: ProjectFile[]) {
    const { error } = await supabase.from("projects").update({ files, updated_at: new Date().toISOString() }).eq("id", projectId).eq("user_id", userId);
    if (error?.message.includes("PREMIUM_UPLOAD_REQUIRED")) throw new Error(UPLOADS_REQUIRE_PREMIUM);
    if (error) throw new Error(`Project files could not be saved: ${error.message}`);
    setProjects(current => current.map(p => p.id === projectId ? { ...p, files } : p));
    setProjectError("");
  }

  async function removeProjectFile(id: string) {
    if (!activeProject || !window.confirm("Remove this shared file from the project? Future messages in all its chats will no longer use it.")) return;
    setProjectBusy(true);
    try { await saveProjectFiles(activeProject.id, activeProject.files.filter(file => file.id !== id)); }
    catch (error) { setProjectError(error instanceof Error ? error.message : "Could not remove file."); }
    finally { setProjectBusy(false); }
  }

  function startNewChat() {
    if (chatLimitReached) {
      if (!premium) return openUpgrade();
      setError(`${workspaceLimitLabel} includes ${formatWorkspaceLimit(workspaceLimits.chatLimit)} chats. ${workspaceLimits.premium ? "Unlock Unlimited chats in Rewards." : "Upgrade to Premium to create more."}`);
      return;
    }
    const newSession = { ...createChatSession(), project_id: null };
    setLastRequest(null);
    setSessions((current) => [newSession, ...current]);
    setActiveChatId(newSession.id);
    setSelectedProjectId(null);
    setInput("");
    setError(null);
    setStatusText("Ready to compare model responses.");
    if (window.matchMedia("(max-width: 840px)").matches) setSidebarVisibility(true);
  }

  function startProjectChat(projectId: string) {
    if (chatLimitReached) {
      if (!premium) return openUpgrade();
      setProjectError(`${workspaceLimitLabel} includes ${formatWorkspaceLimit(workspaceLimits.chatLimit)} chats. ${workspaceLimits.premium ? "Unlock Unlimited chats in Rewards." : "Upgrade to Premium to create more."}`);
      return;
    }
    const newSession = { ...createChatSession(), project_id: projectId };
    setLastRequest(null);
    setSessions(current => [newSession, ...current]);
    setActiveChatId(newSession.id);
    setSelectedProjectId(projectId);
    setExpandedFolders(current => current.includes(projectId) ? current : [...current, projectId]);
    setInput("");
    setError(null);
    setProjectError("");
    setStatusText("Ready to compare model responses.");
    if (window.matchMedia("(max-width: 840px)").matches) setSidebarVisibility(true);
  }

  function renameChat(session: ChatSession) {
    const nextTitle = window.prompt("Rename chat", session.title);
    if (!nextTitle?.trim()) return;
    setSessions((current) => current.map((item) => item.id === session.id ? { ...item, title: nextTitle.trim().slice(0, 60) } : item));
  }

  function toggleChatPin(session: ChatSession) {
    setSessions(current => current.map(item => item.id === session.id ? { ...item, pinned: item.pinned !== true } : item));
    setChatMenu(null);
  }

  function reviewPurchase(kind: Purchase) {
    if (billingPending.current) return;
    setBillingError("");
    if (isGuest || !userId) {
      setShowAccountForm(true);
      if (authMode === "verify") verificationNotice.current?.focus();
      else switchAuthMode(kind === "budget_topup" ? "login" : "signup");
      return;
    }
    checkoutAttempt.current = crypto.randomUUID();
    setReviewOwner(userId);
    setReview(kind);
  }

  function openTopup() {
    setSettingsTab(1);
    setShowSettings(true);
    reviewPurchase("budget_topup");
  }

  async function openBillingPage(purchase?: Purchase) {
    if (billingPending.current) return;
    billingPending.current = true;
    setBillingBusy(true);
    setBillingError("");
    let redirecting = false;
    const fallback = purchase ? "Could not open Stripe Checkout. Please try again." : "Could not open the billing portal. Please try again.";
    try {
      const response = await authenticatedFetch(purchase ? "/api/billing/checkout" : "/api/billing/portal", {
        method: "POST",
        body: JSON.stringify(purchase ? {
          consent: { ...purchaseDetails(purchase), accepted: true },
          attemptId: checkoutAttempt.current,
        } : {}),
      });
      const payload = await response.json().catch(() => null) as { url?: string; error?: string; restart?: boolean } | null;
      if (!response.ok || !payload?.url) {
        if (payload?.restart) checkoutAttempt.current = crypto.randomUUID();
        setBillingError(payload?.error || fallback);
        return;
      }
      window.location.assign(payload.url);
      redirecting = true;
    } catch (error) {
      setBillingError(error instanceof Error && error.message === "Sign in to continue." ? error.message : fallback);
    } finally {
      if (!redirecting) {
        billingPending.current = false;
        setBillingBusy(false);
      }
    }
  }

  function switchAuthMode(mode: "login" | "signup") {
    setAuthMode(mode);
    setAuthPassword("");
    setPasswordMismatch(false);
    setAuthError("");
    setAuthNotice("");
  }

  async function resendVerification() {
    if (authBusy || Date.now() < resendAt) return;
    setAuthBusy(true);
    setAuthError("");
    setAuthNotice("");
    try {
      const captchaToken = await requestCaptchaToken("account-verification");
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: authEmail,
        options: { captchaToken, emailRedirectTo: VERIFICATION_REDIRECT },
      });
      if (error) {
        setAuthError(error.status === 429
          ? "Too many email requests. Please wait a few minutes and try again."
          : "Could not resend the verification email. Please try again.");
        return;
      }
      setResendAt(Date.now() + VERIFICATION_COOLDOWN_MS);
      setAuthNotice("Verification email resent. Check your inbox for the latest link.");
    } catch {
      setAuthError("Could not resend the verification email. Please try again.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleAuth(event: FormEvent) {
    event.preventDefault();
    if (authBusy || authMode === "verify") return;
    if (authMode === "signup" && authPassword !== confirmPassword.current?.value) {
      setAuthError("");
      setAuthNotice("");
      setPasswordMismatch(true);
      confirmPassword.current?.focus();
      return;
    }
    if (authMode === "signup" && !acceptedTerms) {
      setAuthError("Agree to the Terms of Service and acknowledge the Privacy Policy to create an account.");
      return;
    }
    setAuthBusy(true);
    setAuthError("");
    setAuthNotice("");
    try {
      const captchaToken = await requestCaptchaToken("account-verification");
      const result = authMode === "login"
        ? await supabase.auth.signInWithPassword({ email: authEmail, password: authPassword, options: { captchaToken } })
        : await supabase.auth.signUp({
          email: authEmail,
          password: authPassword,
          options: {
            captchaToken,
            emailRedirectTo: VERIFICATION_REDIRECT,
            data: {
              terms_version_presented: CURRENT_TERMS_VERSION,
              privacy_version_presented: CURRENT_PRIVACY_VERSION,
              legal_presented_at: new Date().toISOString(),
            },
          },
        });
      const code = result.error?.code;
      // With email confirmation enabled, Supabase can return a masked user for a duplicate signup.
      const maskedSignup = !result.error && !result.data.session && result.data.user?.identities?.length === 0;
      if (authMode === "signup" && (code === "user_already_exists" || code === "email_exists" || maskedSignup)) {
        switchAuthMode("login");
        setAuthNotice("Sign in with your existing account to continue. If you haven’t verified your email yet, check your inbox.");
      } else if (result.error) {
        if (authMode === "login" && (code === "invalid_credentials" || code === "user_not_found")) {
          switchAuthMode("signup");
          setAuthNotice("Sign-in failed. New to Merune? Create a free account below. Already registered? Sign in again and check your email and password.");
        } else if (authMode === "login" && code === "email_not_confirmed") {
          setAuthError("Check your email for the Merune confirmation link, then sign in again.");
        } else {
          setAuthError(result.error.message);
        }
      } else {
        setAuthPassword("");
        if (confirmPassword.current) confirmPassword.current.value = "";
        if (result.data.session && !result.data.session.user.is_anonymous) {
          setPendingLegalAcceptance(acceptedTerms);
          if (acceptedTerms) await acceptCurrentLegalTerms("signup", true);
          setShowSettings(false); setShowAccountForm(false);
        }
        else {
          setResendAt(Date.now() + VERIFICATION_COOLDOWN_MS);
          setAuthMode("verify");
        }
      }
    } catch (error) {
      setAuthError(error instanceof GuestInitializationError ? error.message : "Could not connect. Please try again.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function signOut() {
    generationController.current?.abort();
    queueDelayController.current?.abort();
    clearQueuedPrompts();
    await supabase.auth.signOut();
    window.localStorage.removeItem(LEGACY_PROFILES_KEY);
    window.localStorage.removeItem(LEGACY_SETTINGS_KEY);
    setSettings(defaultSettings);
    setSettingsRecord(null);
    setOwnedCosmetics([]);
    setCustomMode(null);
    setCustomLoaderUrl("");
    setCustomAccentColor("");
    setAccentDraft("#818CF8");
    setCustomTextColor("");
    setTextColorDraft("#D1D5DB");
    setCustomBackground(null);
    setBackgroundColorDraft("#0F172A");
    setEquippedLoadingItemId(null);
    setEquippedAccentColor(null);
    setEquippedBodyTextColor(null);
    setCleanMode(true);
    setBackgroundEnabled(false);
    setCosmeticError("");
    setColorEditor(null);
    setUsageSummary(null);
    setProfileSyncError("");
    window.localStorage.removeItem(CHAT_HISTORY_KEY);
    const signedOutChat = createChatSession();
    setSessions([signedOutChat]);
    setActiveChatId(signedOutChat.id);
    setSelectedProjectId(null);
    setProjects([]);
    setProjectReady(false);
    setUserEmail("");
    setUserId("");
    setIsGuest(true);
    setShowSettings(false);
    retryGuestInitialization();
  }

  function clearBrowserData() {
    window.localStorage.removeItem(THEME_KEY);
    window.localStorage.removeItem(SIDEBAR_COLLAPSED_KEY);
    window.localStorage.removeItem(CHAT_HISTORY_KEY);
    window.localStorage.removeItem(REFERRAL_CODE_KEY);
    window.localStorage.removeItem(LEGACY_PROFILES_KEY);
    window.localStorage.removeItem(LEGACY_SETTINGS_KEY);
    setPendingReferralCode("");
    setBrowserDataNotice("Merune’s local theme, sidebar layout, chat cache, and pending referral data were cleared. Authentication remains active.");
  }

  async function deleteChat(session: ChatSession) {
    if (!window.confirm(`Delete "${session.title}"?`)) return;

    const save = chatSaves.current.get(session.id);
    if (userId && save) {
      setProjectBusy(true);
      await save.pending;
      if (chatSaves.current.get(session.id) !== save) {
        setProjectBusy(false);
        return;
      }
      const { error: deleteError } = await supabase.from("chat_sessions").delete().eq("id", session.id).eq("user_id", userId);
      setProjectBusy(false);
      if (deleteError) {
        setProfileSyncError("Could not delete this chat. Please try again.");
        return;
      }
      chatSaves.current.delete(session.id);
      refreshUnlockedItems();
    }

    const remaining = sessions.filter((item) => item.id !== session.id);
    if (!remaining.length && !workspace?.lockedChats) {
      const newSession = { ...createChatSession(), project_id: null };
      setSessions([newSession]);
      setActiveChatId(newSession.id);
      setSelectedProjectId(null);
    } else {
      setSessions(remaining);
      if (session.id === activeChatId && remaining.length) {
        setActiveChatId(remaining[0].id);
        setSelectedProjectId(remaining[0].project_id ?? null);
      }
    }
    setInput("");
                  setPastedImages([]);
                  setAttachedDocuments([]);
                  setAttachmentError(null);
                  draftGeneration.current += 1;
    setError(null);
    setStatusText("Ready to compare model responses.");
  }

  const navigationBusy = isReadingFiles || projectBusy;
  const chatMutationBusy = navigationBusy || isLoading;
  const sessionsByRecentActivity = sortChatsByPinAndActivity(sessions);
  const chatMenuSession = chatMenu ? sessions.find(session => session.id === chatMenu) : undefined;
  const folderIcon = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 7V5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" /></svg>;
  function moveChat(chatId: string, projectId: string | null) {
    if (chatMutationBusy || !projectReady || !sessions.some(s => s.id === chatId) || (projectId && !projects.some(p => p.id === projectId))) return;
    setSessions(current => current.map(session => session.id === chatId ? { ...session, project_id: projectId } : session));
    if (chatId === activeChatId) {
      setSelectedProjectId(projectId);
      setLastRequest(null);
    }
    if (projectId) setExpandedFolders(current => current.includes(projectId) ? current : [...current, projectId]);
    setChatMenu(null);
    setDropFolder(null);
    setDraggedChat(null);
  }
  function folderDropHandlers(projectId: string | null) {
    return {
      onDragOver: (event: React.DragEvent) => {
        if (!draggedChat || chatMutationBusy || !projectReady) return;
        event.preventDefault(); event.dataTransfer.dropEffect = "move";
        setDropFolder(projectId ?? "personal");
      },
      onDragLeave: () => setDropFolder(null),
      onDrop: (event: React.DragEvent) => {
        event.preventDefault();
        if (draggedChat && event.dataTransfer.getData("application/x-consensus-chat") === draggedChat) moveChat(draggedChat, projectId);
        setDropFolder(null);
      },
    };
  }
  function showChatMenu(id: string, x: number, y: number) {
    setChatMenuPosition({ left: Math.max(8, Math.min(x || 16, window.innerWidth - 276)), top: Math.max(8, Math.min(y || 120, window.innerHeight - 320)) });
    setChatMenu(id);
  }
  function renderChat(session: ChatSession) {
    return <div key={session.id} className={`${styles.historyItem} ${session.id === activeChatId ? styles.activeHistoryItem : ""}`}
      draggable={!chatMutationBusy && projectReady}
      onDragStart={event => { event.dataTransfer.setData("application/x-consensus-chat", session.id); event.dataTransfer.effectAllowed = "move"; setDraggedChat(session.id); }}
      onDragEnd={() => { setDraggedChat(null); setDropFolder(null); }}
      onContextMenu={event => { event.preventDefault(); if (!chatMutationBusy) showChatMenu(session.id, event.clientX, event.clientY); }}>
      <button type="button" className={styles.historySelect} disabled={navigationBusy} title={session.title} onClick={() => {
        setActiveChatId(session.id); setSelectedProjectId(session.project_id ?? null); setError(null); setInput("");
        if (window.matchMedia("(max-width: 840px)").matches) setSidebarVisibility(true);
      }}>{session.title}</button>
      {session.pinned && <span className={styles.pinnedChatIndicator} title="Pinned chat" role="img" aria-label="Pinned chat"><PinIcon filled /></span>}
      <button type="button" className={styles.folderAction} disabled={chatMutationBusy} aria-label={`Actions for ${session.title}`} title="Chat actions" onClick={event => showChatMenu(session.id, event.clientX, event.clientY)}>⋯</button>
    </div>;
  }

  return (
    <main className={`${styles.shell} ${isDark ? styles.dark : styles.light} ${cleanMode ? styles.cleanMode : ""} ${backgroundEnabled && customBackground?.kind === "image" ? styles.customBackgroundImage : ""} ${backgroundEnabled && customBackground?.kind === "color" ? styles.customBackgroundColor : ""}`}
      style={{ ...(equippedAccentColor ? { "--accent-color": equippedAccentColor } : {}), ...(equippedBodyTextColor ? { "--body-text-color": equippedBodyTextColor } : {}), ...(backgroundEnabled && customBackground?.kind === "image" ? { "--custom-background-image": `url("${customBackground.value}")` } : {}), ...(backgroundEnabled && customBackground?.kind === "color" ? { "--custom-background-color": customBackground.value } : {}) } as CSSProperties}>
      <aside className={`${styles.sidebar} ${sidebarCollapsed ? styles.sidebarCollapsed : ""}`} aria-label="Chat navigation">
        {sidebarCollapsed ? <>
          <button type="button" className={styles.sidebarToggle} onClick={() => setSidebarVisibility(false)} aria-label="Expand sidebar" title="Expand sidebar" data-tooltip="Expand sidebar">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          </button>
          <div className={styles.sidebarFooter}>
            <button type="button" className={styles.sidebarToggle} onClick={() => {
              if (!showSettings) setSettingsTab(0);
              setShowSettings((current) => !current);
            }} aria-label={showSettings ? "Close settings" : "Settings"} title={showSettings ? "Close settings" : "Settings"}
              data-tooltip={showSettings ? "Close settings" : "Settings"} aria-expanded={showSettings}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m9 3-.5 2-2 1L4.5 5.5l-2 3.5L4 10.5v3L2.5 15l2 3.5 2-.5 2 1 .5 2h6l.5-2 2-1 2 .5 2-3.5-1.5-1.5v-3L21.5 9l-2-3.5-2 .5-2-1-.5-2Z" /><circle cx="12" cy="12" r="3" />
              </svg>
            </button>
          </div>
        </> : <>
        <div className={styles.sidebarTop}>
          <div className={styles.brandWrap}>
            <div className={styles.brandIdentity}>
              <Image className={styles.brandLogo} src="/merune-symbol-transparent.png" alt="" width={42} height={42} priority />
              <h1>Merune</h1>
            </div>
            <button type="button" className={styles.sidebarToggle} onClick={() => setSidebarVisibility(true)} aria-label="Collapse sidebar" title="Collapse sidebar" data-tooltip="Collapse sidebar">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>
            </button>
          </div>
        </div>
        {(error || profileSyncError) && <div className={styles.sidebarCard} role="alert">
          <p className={styles.mutedLabel}>Error</p>
          <p className={styles.statusLine}>{error || profileSyncError}</p>
        </div>}
        <nav className={styles.folderTree} aria-label="Chats and project folders">
          <span hidden id="project-limit-hint">{projectHint}</span>
          <span hidden id="chat-limit-hint">{chatHint}</span>
          {workspace && (workspace.lockedChats > 0 || workspace.lockedProjects > 0) && (
            <button type="button" className={styles.profileButton} onClick={openUpgrade}>
              {workspace.lockedChats} locked {workspace.lockedChats === 1 ? "chat" : "chats"} · {workspace.lockedProjects} locked {workspace.lockedProjects === 1 ? "project" : "projects"}
              <br />View plans
            </button>
          )}
          <div className={styles.historyHeader}>
            <p className={styles.mutedLabel}>Projects</p>
            <button type="button" className={`${styles.folderAction} ${styles.addAction} ${styles.newProjectButton}`} data-tooltip={projectHint} aria-describedby={projectLimitReached ? "project-limit-hint" : undefined} aria-label="New project folder"
              disabled={!projectReady || projectBusy || isLoading || isReadingFiles || (premium && projectLimitReached)} onClick={() => void createProject()}>
              {folderIcon}<span aria-hidden="true">+</span>
            </button>
          </div>
          {projects.map(project => {
            const expanded = expandedFolders.includes(project.id);
            return <div key={project.id}>
              <div className={styles.folderHeading} {...folderDropHandlers(project.id)}>
              <button type="button" className={`${styles.folderRow} ${selectedProjectId === project.id ? styles.activeHistoryItem : ""} ${dropFolder === project.id ? styles.folderDrop : ""}`}
                aria-expanded={expanded} disabled={navigationBusy} title={project.name}
                onClick={() => {
                  setExpandedFolders(current => expanded ? current.filter(id => id !== project.id) : [...current, project.id]);
                  if (!expanded) openProject(project.id);
                }}>
                {folderIcon}<span>{project.name}</span><i className={styles.disclosureChevron} aria-hidden="true" />
              </button>
              <button type="button" className={`${styles.folderAction} ${styles.addAction}`} disabled={navigationBusy || !projectReady || (premium && chatLimitReached)}
                data-tooltip={chatLimitReached ? chatHint : "New chat in project"}
                aria-describedby={chatLimitReached ? "chat-limit-hint" : undefined}
                aria-label={`New chat in ${project.name}`} onClick={() => startProjectChat(project.id)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </button>
              <button type="button" className={styles.folderAction} disabled={chatMutationBusy} title="Rename folder" data-tooltip="Rename project" aria-label={`Rename folder ${project.name}`} onClick={() => void renameProject(project)}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m16 3 5 5L8 21H3v-5ZM14 5l5 5" />
                </svg>
              </button>
              <button type="button" className={`${styles.folderAction} ${styles.dangerAction}`} disabled={chatMutationBusy} title="Delete project" data-tooltip="Delete project" aria-label={`Delete project ${project.name}`} onClick={() => void deleteProject(project)}>
                <TrashIcon />
              </button>
              </div>
              {expanded && <div className={styles.folderContents}>
                {sessionsByRecentActivity.filter(session => session.project_id === project.id).map(renderChat)}
                {!sessions.some(session => session.project_id === project.id) && <p className={styles.settingsNote}>Start a chat here or drop an existing chat into the project.</p>}
                {activeProject?.id === project.id && <details className={styles.folderTools}>
                  <summary>Project files</summary>
                  <button type="button" className={`${styles.profileButton} ${styles.projectUploadButton}`} disabled={chatMutationBusy} onClick={() => openFilePicker(projectFileInputRef.current)} aria-label={uploadLabel} data-tooltip={uploadHint}><UploadIcon /></button>
                  {!canUpload && <p className={styles.settingsNote}>{UPLOADS_REQUIRE_PREMIUM}</p>}
                  <input hidden ref={projectFileInputRef} type="file" accept={FILE_ACCEPT} multiple onChange={event => {
                    void attachFiles(Array.from(event.target.files ?? []), project.id);
                    event.target.value = "";
                  }} />
                  <ul className={styles.projectFiles}>
                    {project.files.map(file => <li key={file.id}><span>{file.name}</span><button type="button" className={`${styles.folderAction} ${styles.dangerAction}`} disabled={chatMutationBusy} title="Remove shared file" aria-label={`Remove shared file ${file.name}`} onClick={() => void removeProjectFile(file.id)}><TrashIcon /></button></li>)}
                  </ul>
                </details>}
              </div>}
            </div>;
          })}
          {projectError && <p role="alert" className={styles.authError}>{projectError}</p>}
          <div className={`${styles.historyHeader} ${styles.personalChatsHeader} ${dropFolder === "personal" ? styles.folderDrop : ""}`}
            {...folderDropHandlers(null)}>
            <p className={styles.mutedLabel}>Chats</p>
            <button type="button" className={`${styles.folderAction} ${styles.addAction}`} disabled={premium && chatLimitReached} onClick={startNewChat} aria-label="New chat" data-tooltip={chatHint} aria-describedby={chatLimitReached ? "chat-limit-hint" : undefined}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>
          </div>
          {sessionsByRecentActivity.filter(session => !session.project_id).map(renderChat)}
        </nav>
        <div className={styles.sidebarFooter}>
          <button type="button" className={styles.sidebarToggle} onClick={() => {
            if (!showSettings) setSettingsTab(0);
            setShowSettings((current) => !current);
          }} aria-label={showSettings ? "Close settings" : "Settings"} title={showSettings ? "Close settings" : "Settings"} data-tooltip={showSettings ? "Close settings" : "Settings"} aria-expanded={showSettings}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m9 3-.5 2-2 1L4.5 5.5l-2 3.5L4 10.5v3L2.5 15l2 3.5 2-.5 2 1 .5 2h6l.5-2 2-1 2 .5 2-3.5-1.5-1.5v-3L21.5 9l-2-3.5-2 .5-2-1-.5-2Z" /><circle cx="12" cy="12" r="3" />
            </svg>
          </button>
          <OperatorFooter className={styles.operatorFooter} />
        </div>
        </>}
      </aside>
      {!sidebarCollapsed && <button type="button" className={styles.mobileSidebarBackdrop} aria-label="Close navigation" onClick={() => setSidebarVisibility(true)} />}

      {chatMenu && <div className={styles.chatMenuBackdrop} onClick={() => setChatMenu(null)} onKeyDown={event => {
        if (event.key === "Escape") { event.preventDefault(); setChatMenu(null); }
      }}>
        <div ref={chatMenuRef} className={styles.chatMenu} style={{ ...chatMenuPosition, maxHeight: `calc(100dvh - ${chatMenuPosition.top + 12}px)` }} role="dialog" aria-label="Chat actions" onClick={event => event.stopPropagation()}>
          <div className={styles.chatMenuTopRow}>
            <div className={styles.actionRow}>
              <button type="button" className={`${styles.folderAction} ${chatMenuSession?.pinned ? styles.pinnedChatAction : ""}`} disabled={chatMutationBusy || !chatMenuSession}
                data-tooltip={chatMenuSession?.pinned ? "Unpin chat" : "Pin chat"} aria-label={chatMenuSession?.pinned ? "Unpin chat" : "Pin chat"}
                onClick={() => { if (chatMenuSession) toggleChatPin(chatMenuSession); }}>
                <PinIcon filled={chatMenuSession?.pinned === true} />
              </button>
              <button type="button" className={styles.folderAction} disabled={chatMutationBusy} data-tooltip="Rename chat" aria-label="Rename chat" onClick={() => { const session = sessions.find(s => s.id === chatMenu); setChatMenu(null); if (session) renameChat(session); }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m16 3 5 5L8 21H3v-5ZM14 5l5 5" />
                </svg>
              </button>
              <button type="button" className={`${styles.folderAction} ${styles.dangerAction}`} disabled={chatMutationBusy} data-tooltip="Delete chat" aria-label="Delete chat" onClick={() => { const session = sessions.find(s => s.id === chatMenu); setChatMenu(null); if (session) void deleteChat(session); }}>
                <TrashIcon />
              </button>
            </div>
            <button type="button" className={styles.settingsCloseButton} aria-label="Close chat actions" onClick={() => setChatMenu(null)}>×</button>
          </div>
          <div className={styles.chatMenuSectionHeader}>
            <h2 className={styles.chatMenuTitle}>Move chat to</h2>
            <button type="button" className={`${styles.folderAction} ${styles.addAction} ${styles.newProjectButton}`} disabled={chatMutationBusy || !projectReady}
              aria-label="Create a new project and move this chat" data-tooltip={projectHint} aria-describedby={projectLimitReached ? "project-limit-hint" : undefined} onClick={() => void createProject(chatMenu)}>
              {folderIcon}<span aria-hidden="true">+</span>
            </button>
          </div>
          {[{ id: null, name: "Chats" }, ...projects].map(project => <button key={project.id ?? "personal"} type="button" className={styles.folderRow}
            disabled={chatMutationBusy || !projectReady || (sessions.find(s => s.id === chatMenu)?.project_id ?? null) === project.id}
            onClick={() => moveChat(chatMenu, project.id)}>{folderIcon}<span>{project.name}</span></button>)}
        </div>
      </div>}

      {showSettings && (
        <div className={styles.settingsBackdrop} onMouseDown={() => setShowSettings(false)}>
          <div className={styles.settingsPanel} role="dialog" aria-modal="true" aria-label="Settings, account, and rewards" onMouseDown={(event) => event.stopPropagation()}>
            <SettingsTabs
              onClose={() => setShowSettings(false)}
              selected={settingsTab}
              onSelect={setSettingsTab}
              shop={<Shop key={userId ?? "guest"} userId={userId} isGuest={isGuest} customModeOwned={ownedCosmetics.includes(CUSTOM_MODE_ITEM_ID)} ownedItemIds={ownedCosmetics} premium={premium} request={authenticatedFetch}
                onUpgrade={openUpgrade}
                onRequireAccount={() => { setShowAccountForm(true); if (authMode !== "verify") switchAuthMode("signup"); setSettingsTab(1); }}
                onPurchased={(itemId, _balance, openSettings) => {
                  setOwnedCosmetics(current => current.includes(itemId) ? current : [...current, itemId]);
                  if (openSettings) setSettingsTab(0);
                }} />}
              account={<div className={styles.accountPanel}>
                <section className={styles.accountSection} aria-labelledby="account-title">
                  <h3 id="account-title" className={styles.settingsSectionLabel}>Account</h3>
                  <p className={styles.settingsNote}>{userEmail ? "Your preferences and chats sync across browsers." : "Start chatting for free. No signup needed."}</p>
                  {profileSyncError && <p className={styles.authError}>{profileSyncError}</p>}
                  {userEmail ? (
                    <><div className={styles.accountRow}>
                      <span>{userEmail}</span>
                      {founderAccess?.userId === userId && founderAccess.status === "allowed" && <Link href="/admin" prefetch={false} className={styles.profileButton}>Founder dashboard</Link>}
                      <button type="button" className={`${styles.profileButton} ${styles.logoutButton}`} onClick={signOut}>Sign out</button>
                    </div>
                    {!isGuest && <details className={styles.settingsNote}>
                      <summary>Account details</summary>
                      <label>Account ID<input className={styles.settingsInput} readOnly value={userId} onFocus={event => event.target.select()} /></label>
                      <p role="status">{founderAccess?.userId !== userId ? "Checking dashboard access…" :
                        founderAccess.status === "allowed" ? "Founder dashboard access confirmed." :
                        founderAccess.status === "denied" ? "This account does not have founder access on this deployment." :
                        "Could not check dashboard access. Reopen Account to retry."}</p>
                    </details>}</>
                  ) : showAccountForm && authMode === "verify" ? (
                    <div className={styles.authForm}>
                      <div ref={verificationNotice} className={styles.verificationNotice} role="status" tabIndex={-1}>
                        <strong>Check your email to verify your account</strong>
                        <p>We sent a verification link to <strong>{authEmail}</strong>. Open it to confirm your account.</p>
                        <p>Check your spam folder if you can’t find it. If you already have an account, sign in below.</p>
                      </div>
                      <div id="account-verification" className={styles.verification} />
                      {authError && <p className={styles.authError} role="alert">{authError}</p>}
                      {authNotice && <p role="status">{authNotice}</p>}
                      <ResendVerificationButton resendAt={resendAt} busy={authBusy} onResend={resendVerification} />
                      <button type="button" className={`${styles.profileButton} ${styles.purchaseButton}`} disabled={authBusy} onClick={() => switchAuthMode("login")}>Sign in after verification</button>
                      <button type="button" className={styles.authSwitch} disabled={authBusy} onClick={() => switchAuthMode("signup")}>Change email address</button>
                      <button type="button" className={styles.authSwitch} disabled={authBusy} onClick={() => setShowAccountForm(false)}>Continue as guest</button>
                    </div>
                  ) : showAccountForm ? (
                    <form className={styles.authForm} onSubmit={handleAuth}>
                      <p className={styles.settingsNote}>An account is only needed for Premium or to access your chats on another device.</p>
                      <input ref={signupEmail} className={styles.settingsInput} type="email" value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} placeholder="Email" readOnly={authBusy} required />
                      <input
                        className={styles.settingsInput}
                        type="password"
                        autoComplete={authMode === "signup" ? "new-password" : "current-password"}
                        aria-label="Password"
                        value={authPassword}
                        readOnly={authBusy}
                        onChange={(event) => {
                          setAuthPassword(event.target.value);
                          setPasswordMismatch(false);
                        }}
                        placeholder="Password"
                        minLength={6}
                        required
                      />
                      {authMode === "signup" && <>
                        <input
                          ref={confirmPassword}
                          className={styles.settingsInput}
                          type="password"
                          autoComplete="new-password"
                          aria-label="Confirm password"
                          aria-invalid={passwordMismatch}
                          aria-describedby={passwordMismatch ? "password-mismatch" : undefined}
                          onChange={() => setPasswordMismatch(false)}
                          placeholder="Confirm password"
                          required
                        />
                        {passwordMismatch && <p id="password-mismatch" className={styles.authError} role="alert">
                          Passwords don’t match. Re-enter your password.
                        </p>}
                      </>}
                      {authMode === "signup" && <label className={styles.legalConsent}>
                        <input type="checkbox" checked={acceptedTerms} onChange={(event) => setAcceptedTerms(event.target.checked)} required />
                        <span>I agree to the <Link href="/terms">Terms of Service</Link> ({CURRENT_TERMS_VERSION}) and confirm that I have read the <Link href="/terms#privacy">Privacy Policy</Link> ({CURRENT_PRIVACY_VERSION}). I am at least 13 and, if I am below the age of majority where I live, my parent or legal guardian has authorized my use of Merune. Email is required for account access and billing. We do not send marketing messages.</span>
                      </label>}
                      <div id="account-verification" className={styles.verification} />
                      {authError && <p className={styles.authError}>{authError}</p>}
                      {authNotice && <p role="status">{authNotice}</p>}
                      <button type="submit" className={`${styles.profileButton} ${styles.purchaseButton}`} disabled={authBusy}>{authBusy ? "Please wait…" : authMode === "login" ? "Sign in" : "Create free account"}</button>
                      <button type="button" className={styles.authSwitch} disabled={authBusy} onClick={() => switchAuthMode(authMode === "login" ? "signup" : "login")}>
                        {authMode === "login" ? "Create an account" : "Already have an account? Sign in"}
                      </button>
                      <button type="button" className={styles.authSwitch} onClick={() => setShowAccountForm(false)}>Continue as guest</button>
                    </form>
                  ) : (
                    <div className={styles.accountRow}><span>Browsing as a guest</span><button type="button" className={styles.profileButton} onClick={() => { setShowAccountForm(true); switchAuthMode("login"); }}>Sign in</button></div>
                  )}
                </section>

                {usageSummary?.plan === "premium" && !["active", "trialing"].includes(usageSummary.subscriptionStatus) &&
                  <p className={styles.authError}>Update your payment details to resume Premium.</p>}

                {usageSummary && <AccountUsage
                  periodStart={usageSummary.periodStart}
                  questionsAsked={usageSummary.questionsAsked ?? null}
                  history={usageSummary.usageHistory ?? []}
                  historyAvailable={usageSummary.usageHistoryAvailable !== false}
                  currentStreak={usageSummary.currentStreak ?? null}
                  longestStreak={usageSummary.longestStreak ?? null}
                />}

                {userId && usageError && <p role="alert">Could not verify your current plan. <button type="button" className={styles.profileButton} onClick={() => { setUsageError(false); void refreshUsageSummary(); }}>Retry</button></p>}
                {userId && !usageSummary && !usageError && <p role="status">Checking your plan…</p>}
                {!isGuest && userId && <BillingRecords key={userId} request={authenticatedFetch} premium={verifiedPlan ? workspaceLimits.premium && !usageSummary?.founderPremium : undefined} />}
                {billingError && <p ref={billingAlert} tabIndex={-1} role="alert" className={styles.authError}>{billingError}</p>}
                {!review && usageSummary && offerTopup && <section className={styles.usageCard} aria-label="Additional usage">
                  <p>{budgetLimit && !usageSummary.topupAvailable ? `This question exceeds your remaining ${budgetLimit} budget. Try a shorter prompt or add usage.` :
                    dailyBlocked && usageSummary.monthlyLimitReached ?
                    `You’ve reached both limits. Your daily limit resets at midnight UTC and your monthly allowance resets on ${new Date(usageSummary.periodEnd).toLocaleDateString()}.` :
                    dailyBlocked ? "You’ve reached your daily limit. It resets at midnight UTC." :
                    `You’ve reached your monthly limit. It resets on ${new Date(usageSummary.periodEnd).toLocaleDateString()}.`}</p>
                  <button type="button" className={styles.profileButton} disabled={billingBusy} onClick={() => reviewPurchase(topupKind)}>
                    {isGuest ? "Sign in to add usage" : topupLabel}
                  </button>
                  <p className={styles.settingsNote}>C${topupPrice} CAD once, plus applicable tax. {purchaseDetails(topupKind).conditions} <Link href="/terms#refunds">Refund policy</Link></p>
                </section>}
                {review ? <PurchaseReview key={review} kind={review} busy={billingBusy} submit={() => void openBillingPage(review)} cancel={() => { setBillingError(""); setReview(null); }} /> : <Pricing
                  plan={isGuest ? "free" : verifiedPlan}
                  billingInterval={usageSummary?.billingInterval}
                  subscriptionActive={workspaceLimits.premium}
                  hasSubscription={usageSummary?.hasSubscription}
                  founderPremium={usageSummary?.founderPremium}
                  billingBusy={billingBusy}
                  hasBillingAccount={Boolean(usageSummary?.hasBillingAccount)}
                  onCheckout={reviewPurchase}
                  onManageSubscription={() => void openBillingPage()}
                />}


                <section className={styles.accountSection} aria-labelledby="policies-title">
                  <h3 id="policies-title" className={styles.settingsSectionLabel}>Terms &amp; privacy</h3>
                  <p className={styles.settingsNote}>Review the terms that govern your account, payments, data, and browser storage.</p>
                  <nav className={styles.policyLinks} aria-label="Policies">
                    <Link href="/terms">Terms of Service</Link><Link href="/terms#privacy">Privacy Policy</Link>
                    <Link href="/terms#refunds">Refund Policy</Link><Link href="/terms#cookies">Cookie &amp; storage policy</Link>
                  </nav>
                  <div className={styles.accountContacts}>
                    <p>General inquiries <a href={`mailto:${BUSINESS_DETAILS.generalContact}`}>{BUSINESS_DETAILS.generalContact}</a></p>
                    <p>Support, billing and refunds <a href={`mailto:${BUSINESS_DETAILS.supportContact}`}>{BUSINESS_DETAILS.supportContact}</a></p>
                    <p>Privacy and legal requests <a href={`mailto:${BUSINESS_DETAILS.privacyContact}`}>{BUSINESS_DETAILS.privacyContact}</a></p>
                  </div>
                  <div className={styles.browserDataRow}>
                    <div><strong>Browser data</strong><p className={styles.settingsNote}>No optional analytics or advertising tracking is active. Clear Merune&apos;s theme, sidebar layout, local chat cache, and pending referral data here.</p></div>
                    <button type="button" className={styles.profileButton} onClick={clearBrowserData}>Clear local data</button>
                  </div>
                  {browserDataNotice && <p className={styles.settingsNote} role="status">{browserDataNotice}</p>}
                </section>
              </div>}
            >
            <div className={styles.settingsContent}>
          {isGuest && <p className={styles.settingsNote}>Guest settings last until you reload this page. Sign in to save your preferences.</p>}
          <section className={styles.settingsContent} aria-labelledby="model-choices-title">
            <h3 id="model-choices-title" className={styles.settingsSectionLabel}>Models</h3>
          <p className={styles.settingsNote}>Choose up to {modelLimit(premium)} models per question. Standard stays neutral. Premium modes can change answer depth or apply a specialized viewpoint while remaining factual and balanced. Changes apply to your next message.</p>
          {PROVIDERS.map((provider) => {
            const modelIds = modelCatalog[provider];
            return (
            <div key={provider} className={styles.providerSetting}>
              <ProviderCheckbox provider={provider} settings={settings} disabled={!modelIds.length || isLoading}
                onChange={changeProviders} onUpgrade={premium ? undefined : openUpgrade} />
              <div className={styles.providerControls}>
              <span className={styles.selectWrap}>
              <select
                className={styles.settingsInput}
                value={settings[provider].model}
                onChange={(event) => void changeModel(provider, event.target.value)}
                aria-label={`${provider} model`}
                disabled={isLoading}
              >
                {modelIds.map((modelId) => <option key={modelId} value={modelId}>{modelId}</option>)}
              </select>
              </span>
              <span className={styles.selectWrap}>
              <select className={styles.settingsInput} value={settings[provider].perspective}
                onChange={event => setSettings(current => ({ ...current, [provider]: { ...current[provider], perspective: normalizeModelPerspective(event.target.value) } }))}
                aria-label={`${provider} perspective`} disabled={isLoading}>
                {perspectiveOptions(customMode?.name ?? "Custom", activeModeItems).map(mode => <option key={mode.value} value={mode.value}>{mode.label}</option>)}
              </select>
              </span>
              </div>
              {modelDiscoveryErrors[provider] && <p className={styles.authError}>{modelDiscoveryErrors[provider]}</p>}
            </div>
            );
          })}
          </section>
          <section className={styles.advancedSettings} aria-labelledby="display-preferences-title">
            <h3 id="display-preferences-title" className={styles.settingsSectionLabel}>Display preferences</h3>
            <div className={styles.settingsContent}>
          <label className={styles.providerCheck}>
            <input
              type="checkbox"
              checked={settings.consensusDropdownDefaultOpen}
              onChange={(event) => setSettings((current) => ({
                ...current,
                consensusDropdownDefaultOpen: event.target.checked,
              }))}
            />
            Open consensus dropdowns by default
          </label>
          <div className={styles.appearanceSetting}>
            <p className={styles.mutedLabel}>Appearance</p>
            <div className={styles.profileActions} role="group" aria-label="Color theme">
              <button type="button" className={`${styles.profileButton} ${!isDark ? styles.selectedPreference : ""}`}
                aria-pressed={!isDark} onClick={() => changeTheme(false)}>Light</button>
              <button type="button" className={`${styles.profileButton} ${isDark ? styles.selectedPreference : ""}`}
                aria-pressed={isDark} onClick={() => changeTheme(true)}>Dark</button>
            </div>
          </div>
          <div className={styles.loadingCosmeticSetting}>
            <p className={styles.mutedLabel}>Clean mode</p>
            <p className={styles.settingsNote}>Clean mode removes decorative dividers and gives controls softer edges while preserving cards and keyboard focus.</p>
            <div className={styles.profileActions} role="group" aria-label="Interface style">
              <button type="button" className={`${styles.profileButton} ${!cleanMode ? styles.selectedPreference : ""}`} disabled={cosmeticBusy}
                aria-pressed={!cleanMode} onClick={() => void equipCleanMode(false)}>Standard</button>
              <button type="button" className={`${styles.profileButton} ${cleanMode ? styles.selectedPreference : ""}`} disabled={cosmeticBusy}
                aria-pressed={cleanMode} onClick={() => void equipCleanMode(true)}>Clean</button>
            </div>
          </div>
          <h3 className={`${styles.settingsSectionLabel} ${styles.rewardsSettingsHeading}`}>Customization</h3>
          <div className={styles.loadingCosmeticSetting}>
            <p className={styles.mutedLabel}>Custom background</p>
              <p className={styles.settingsNote}>Use a solid color, PNG, JPG, or animated GIF behind your chats.</p>
              <div className={styles.colorPreferenceRow} role="group" aria-label="Custom background">
                <button type="button" className={`${styles.profileButton} ${!backgroundEnabled ? styles.selectedPreference : ""}`} disabled={cosmeticBusy}
                  aria-pressed={!backgroundEnabled} onClick={() => void equipCustomBackground(false)}>Standard</button>
                <button type="button" className={`${styles.profileButton} ${backgroundEnabled ? styles.selectedPreference : ""}`} disabled={cosmeticBusy}
                  aria-pressed={backgroundEnabled} onClick={() => setColorEditor("background")}>Custom</button>
                <button type="button" className={styles.colorSwatchButton} disabled={cosmeticBusy} onClick={() => setColorEditor("background")}
                  aria-label="Choose custom background color" title="Choose custom background color">
                  <span style={{ backgroundColor: backgroundColorDraft }} aria-hidden="true" />
                </button>
              </div>
              <div className={styles.backgroundControls}>
                <button type="button" className={styles.profileButton} disabled={cosmeticBusy} onClick={() => backgroundFileInputRef.current?.click()}>Upload PNG, JPG, or GIF</button>
                <input ref={backgroundFileInputRef} type="file" accept="image/png,image/jpeg,image/gif,.png,.jpg,.jpeg,.gif" hidden onChange={event => {
                  const file = event.target.files?.[0];
                  if (file) void uploadCustomBackground(file);
                  event.target.value = "";
                }} />
                <p className={styles.settingsNote}>Images can be up to 4096 × 4096 pixels and 2 MB. Uploading or saving replaces your previous custom background.</p>
              </div>
          </div>
          <div className={styles.loadingCosmeticSetting}>
            <p className={styles.mutedLabel}>Custom loading icon</p>
              <p className={styles.settingsNote}>{customLoaderUrl ? "Select Custom PNG to use it while answers generate, or replace it below." : "Upload a square PNG to activate your custom loading icon."}</p>
              {!customLoaderUrl && <button type="button" className={styles.profileButton} disabled={cosmeticBusy} onClick={() => cosmeticFileInputRef.current?.click()} aria-label="Upload custom loading icon">Upload PNG</button>}
              {customLoaderUrl && <>
              <div className={styles.customLoaderPreview}><span role="img" aria-label="Your custom loading icon" style={{ backgroundImage: `url(${customLoaderUrl})` }} /></div>
              <div className={styles.profileActions} role="group" aria-label="Loading icon">
                <button type="button" className={`${styles.profileButton} ${equippedLoadingItemId === null ? styles.selectedPreference : ""}`} disabled={cosmeticBusy}
                  aria-pressed={equippedLoadingItemId === null} onClick={() => void equipLoadingItem(null)}>Standard</button>
                <button type="button" className={`${styles.profileButton} ${equippedLoadingItemId === CUSTOM_LOADER_ITEM_ID ? styles.selectedPreference : ""}`} disabled={cosmeticBusy}
                  aria-pressed={equippedLoadingItemId === CUSTOM_LOADER_ITEM_ID} onClick={() => void equipLoadingItem(CUSTOM_LOADER_ITEM_ID)}>Custom PNG</button>
                <button type="button" className={styles.profileButton} disabled={cosmeticBusy} onClick={() => cosmeticFileInputRef.current?.click()}>Replace PNG</button>
              </div>
              </>}
              <input ref={cosmeticFileInputRef} type="file" accept="image/png,.png" hidden onChange={event => {
                const file = event.target.files?.[0];
                if (file) void uploadCustomLoader(file);
                event.target.value = "";
              }} />
              <p className={styles.settingsNote}>Use a square PNG up to 512 × 512 pixels and 500 KB. Transparent backgrounds work best.</p>
          </div>
          <div className={styles.loadingCosmeticSetting}>
            <p className={styles.mutedLabel}>Custom accent color</p>
              <p className={styles.settingsNote}>Choose a color for buttons and highlights.</p>
              <div className={styles.colorPreferenceRow} role="group" aria-label="Accent color">
                <button type="button" className={`${styles.profileButton} ${equippedAccentColor === null ? styles.selectedPreference : ""}`} disabled={cosmeticBusy}
                  aria-pressed={equippedAccentColor === null} onClick={() => void equipAccent(null)}>Standard</button>
                <button type="button" className={`${styles.profileButton} ${equippedAccentColor !== null ? styles.selectedPreference : ""}`} disabled={cosmeticBusy}
                  aria-pressed={equippedAccentColor !== null} onClick={() => setColorEditor("accent")}>Custom</button>
                <button type="button" className={styles.colorSwatchButton} disabled={cosmeticBusy} onClick={() => setColorEditor("accent")}
                  aria-label="Choose custom accent color" title="Choose custom accent color">
                  <span style={{ backgroundColor: accentDraft }} aria-hidden="true" />
                </button>
              </div>
          </div>
          <div className={styles.loadingCosmeticSetting}>
            <p className={styles.mutedLabel}>Custom text color</p>
              <p className={styles.settingsNote}>Choose a color for messages and chat names.</p>
              <div className={styles.colorPreferenceRow} role="group" aria-label="Body text color">
                <button type="button" className={`${styles.profileButton} ${equippedBodyTextColor === null ? styles.selectedPreference : ""}`} disabled={cosmeticBusy}
                  aria-pressed={equippedBodyTextColor === null} onClick={() => void equipBodyTextColor(null)}>Standard</button>
                <button type="button" className={`${styles.profileButton} ${equippedBodyTextColor !== null ? styles.selectedPreference : ""}`} disabled={cosmeticBusy}
                  aria-pressed={equippedBodyTextColor !== null} onClick={() => setColorEditor("text")}>Custom</button>
                <button type="button" className={styles.colorSwatchButton} disabled={cosmeticBusy} onClick={() => setColorEditor("text")}
                  aria-label="Choose custom body text color" title="Choose custom body text color">
                  <span style={{ backgroundColor: textColorDraft }} aria-hidden="true" />
                </button>
              </div>
          </div>
          <h3 className={`${styles.settingsSectionLabel} ${styles.rewardsSettingsHeading}`}>Performance upgrades</h3>
          <div className={styles.performanceSettingsGrid}>
          {SHOP_ITEMS.map(item => {
            const unlocked = !isGuest && !!userId && workspaceLimits.premium && ownedCosmetics.includes(item.id);
            const configurable = item.id === SMART_ROUTING_ITEM_ID || item.id === CUSTOM_MODE_ITEM_ID;
            return (
              <div key={item.id} className={`${styles.loadingCosmeticSetting} ${!unlocked ? styles.lockedFeature : configurable ? styles.expandedPerformanceSetting : ""}`}>
                {premium ? (
                  <p className={`${styles.mutedLabel} ${styles.featureLockHeading}`}>{item.name} <FeatureLockIcon unlocked={unlocked} /></p>
                ) : (
                  <button type="button" className={`${styles.mutedLabel} ${styles.featureLockHeading} ${styles.upgradeFeature}`}
                    onClick={openUpgrade} data-tooltip="This upgrade requires Premium." aria-label={`Upgrade to Premium for ${item.name}`}>
                    {item.name} <FeatureLockIcon unlocked={false} />
                  </button>
                )}
                {unlocked && item.id === SMART_ROUTING_ITEM_ID && <>
                  <p className={styles.settingsNote}>Automatically choose an available model version for each provider you select. Routing uses the question type plus your measured provider reliability; it never changes the selected providers.</p>
                  <label className={styles.providerCheck}>
                    <input type="checkbox" checked={settings.smartRouting} onChange={event => setSettings(current => ({ ...current, smartRouting: event.target.checked }))} />
                    Use Smart Routing for new messages
                  </label>
                </>}
                {unlocked && item.id === CUSTOM_MODE_ITEM_ID && <>
                  <p className={styles.settingsNote}>Name one response mode and describe its viewpoint. Merune still requires factual, balanced answers.</p>
                  <div className={styles.customModeControls}>
                    <input className={styles.settingsInput} aria-label="Custom mode name" maxLength={40} value={customModeNameDraft} placeholder="Skeptic"
                      onChange={event => setCustomModeNameDraft(event.target.value)} />
                    <textarea className={styles.settingsInput} aria-label="Custom mode instructions" maxLength={1000} value={customModeInstructionDraft}
                      placeholder="Examine assumptions and emphasize evidence that could disprove the main claim."
                      onChange={event => setCustomModeInstructionDraft(event.target.value)} />
                    <button type="button" className={`${styles.profileButton} ${styles.purchaseButton}`} disabled={cosmeticBusy} onClick={() => void saveCustomMode()}>Save</button>
                  </div>
                </>}
              </div>
            );
          })}
          </div>
          <button type="button" className={`${styles.profileButton} ${styles.resetDefaultsButton}`} disabled={cosmeticBusy} onClick={() => {
            if (window.confirm("Reset all appearance settings to their defaults? Your unlocked rewards will remain available.")) void resetDisplayDefaults();
          }}>
            {cosmeticBusy ? "Resetting…" : "Reset to defaults"}
          </button>
          {cosmeticError && <p className={styles.authError} role="alert">{cosmeticError}</p>}
            </div>
          </section>
            </div>
            </SettingsTabs>
            {colorEditor && <div className={styles.colorEditorOverlay} onMouseDown={closeColorEditor}>
              <div className={styles.colorEditorDialog} role="dialog" aria-modal="true" aria-labelledby="color-editor-title" onMouseDown={event => event.stopPropagation()}>
                <div className={styles.historyHeader}>
                  <strong id="color-editor-title">{colorEditor === "accent" ? "Custom accent color" : colorEditor === "text" ? "Custom text color" : "Custom background color"}</strong>
                  <button type="button" className={styles.settingsCloseButton} aria-label={`Close ${colorEditor === "accent" ? "custom accent color" : colorEditor === "text" ? "custom text color" : "custom background color"} editor`} title="Close" onClick={closeColorEditor}>×</button>
                </div>
                <label className={styles.colorEditorPicker}>
                  <span>Choose a color</span>
                  <input autoFocus type="color"
                    value={colorEditor === "accent" ? accentDraft : colorEditor === "text" ? textColorDraft : backgroundColorDraft}
                    onChange={event => {
                      const color = event.target.value.toUpperCase();
                      if (colorEditor === "accent") setAccentDraft(color);
                      else if (colorEditor === "text") setTextColorDraft(color);
                      else setBackgroundColorDraft(color);
                    }}
                    aria-label={`Choose ${colorEditor} color`} />
                </label>
                <code className={styles.colorEditorValue}>{colorEditor === "accent" ? accentDraft : colorEditor === "text" ? textColorDraft : backgroundColorDraft}</code>
                <button type="button" className={`${styles.profileButton} ${styles.purchaseButton}`} disabled={cosmeticBusy || (
                  colorEditor === "accent" ? accentDraft === customAccentColor && equippedAccentColor !== null :
                  colorEditor === "text" ? textColorDraft === customTextColor && equippedBodyTextColor !== null :
                  customBackground?.kind === "color" && backgroundColorDraft === customBackground.value && backgroundEnabled
                )} onClick={() => {
                  if (colorEditor === "accent") void saveCustomAccent(accentDraft);
                  else if (colorEditor === "text") void saveCustomTextColor(textColorDraft);
                  else void saveBackgroundColor(backgroundColorDraft);
                }}>{cosmeticBusy ? "Applying…" : isGuest ? "Apply color" : "Save color"}</button>
              </div>
            </div>}
          </div>
        </div>
      )}

      <section className={styles.chatArea}>
        <div className={styles.chatViewport} ref={viewportRef}>
          {chat.length === 0 && !result && (
            <div className={styles.emptyState}>
              <h2>One question. Multiple perspectives.</h2>
              <p>Compare AI answers in one place.</p>
              {isGuest && guestPhase === "ready" && <><p className={styles.welcomeNote}>Start free · No signup needed</p><button type="button" className={styles.authSwitch} onClick={() => { switchAuthMode("login"); setShowAccountForm(true); setSettingsTab(1); setShowSettings(true); }}>Sign in</button></>}
            </div>
          )}

          {chat.map((message, index) => (
            <div id={`message-${index}`} key={`${message.role}-${index}`} className={`${styles.messageRow} ${message.role === "user" ? styles.userRow : styles.assistantRow}`}>
              <div className={styles.messageBubble}>
                <span className={styles.messageRole}>{message.role === "user" ? "You" : "Merune"}</span>
                {message.replyTo && <button type="button" className={styles.replyQuote} title="Go to original message" onClick={() => document.getElementById(`message-${message.replyTo!.index}`)?.scrollIntoView({ block: "center" })}>
                  <strong>Replying to {message.replyTo.role === "user" ? "you" : "Merune"}</strong>
                  <span>{message.replyTo.text}</span>
                </button>}
                {(message.images ?? (message.image ? [message.image] : [])).map((image, imageIndex) => (
                  <img key={`${image.dataUrl}-${imageIndex}`} className={styles.messageImage} src={image.dataUrl} alt={`Pasted prompt image ${imageIndex + 1}`} />
                ))}
                {messageDisplay(message).files.length > 0 && <div className={styles.documentAttachments}>
                  {messageDisplay(message).files.map((name, fileIndex) => <span className={styles.documentChip} key={`${name}-${fileIndex}`}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                      <path d="M14 2H5v20h14V7l-5-5Zm0 0v5h5M8 12h8M8 16h8" />
                    </svg>
                    {name}
                  </span>)}
                </div>}
                {messageDisplay(message).text && <div className={styles.messageContent}><FormattedMarkdown>{messageDisplay(message).text}</FormattedMarkdown></div>}
                {message.role === "assistant" && <Artwork answer={message.content} responses={message.result?.responses ?? []} />}
                {message.role === "assistant" && message.result && (
                  <ConsensusDetails
                    key={String(settings.consensusDropdownDefaultOpen)}
                    result={message.result}
                    onRetry={(rerunSettings) => void rerunAnswer(index, rerunSettings)}
                    onAddUsage={openTopup}
                    disabled={isLoading || index !== chat.length - 1}
                    settings={settings}
                    modelCatalog={modelCatalog}
                    modelDiscoveryErrors={modelDiscoveryErrors}
                    onPickerOpen={() => setModelRefresh(value => value + 1)}
                    question={(() => {
                      const source = chat.slice(0, index).reverse().find(turn => turn.role === "user");
                      return source ? messageDisplay(source).text || "Question about an attached file" : "Shared question";
                    })()}
                    isGuest={isGuest}
                    customModeName={customMode?.name ?? "Custom"}
                    ownedModeItemIds={activeModeItems}
                    onUpgrade={premium ? undefined : openUpgrade}
                    onRequireAccount={() => { if (authMode !== "verify") switchAuthMode("signup"); setShowAccountForm(true); setSettingsTab(1); setShowSettings(true); }}
                    defaultOpen={settings.consensusDropdownDefaultOpen}
                  >
                <button type="button" className={`${styles.folderAction} ${styles.replyAction}`} disabled={isLoading} title="Reply to this message" data-tooltip="Reply" aria-label="Reply to Merune’s message" onClick={() => {
                  const display = messageDisplay(message);
                  setReplyTo({ index, role: message.role, text: [display.text, ...display.files.map(name => `Attached file: ${name}`)].filter(Boolean).join("\n") || "Image attachment" });
                  composerRef.current?.focus();
                }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 5-6 6 6 6M3 11h10a7 7 0 0 1 7 7" /></svg>
                  <span className={styles.actionLabel}>Reply</span>
                </button>
                  </ConsensusDetails>
                )}
                {!(message.role === "assistant" && message.result) && (
                <button type="button" className={`${styles.folderAction} ${styles.replyAction}`} disabled={isLoading} title="Reply to this message" aria-label={`Reply to ${message.role === "user" ? "your" : "Merune’s"} message`} onClick={() => {
                  const display = messageDisplay(message);
                  setReplyTo({ index, role: message.role, text: [display.text, ...display.files.map(name => `Attached file: ${name}`)].filter(Boolean).join("\n") || "Image attachment" });
                  composerRef.current?.focus();
                }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 5-6 6 6 6M3 11h10a7 7 0 0 1 7 7" /></svg>
                  <span className={styles.actionLabel}>Reply</span>
                </button>
                )}

              </div>
            </div>
          ))}

          {activeQueuedPrompts.map((prompt) => {
            const display = messageDisplay(prompt.userTurn);
            return <div key={prompt.id} className={`${styles.messageRow} ${styles.userRow} ${styles.queuedMessage}`}>
              <div className={styles.messageBubble}>
                <span className={styles.messageRole}>You <small>Queued</small></span>
                {prompt.userTurn.replyTo && <div className={styles.replyQuote}>
                  <strong>Replying to {prompt.userTurn.replyTo.role === "user" ? "you" : "Merune"}</strong>
                  <span>{prompt.userTurn.replyTo.text}</span>
                </div>}
                {(prompt.userTurn.images ?? (prompt.userTurn.image ? [prompt.userTurn.image] : [])).map((image, imageIndex) => (
                  <img key={`${image.dataUrl}-${imageIndex}`} className={styles.messageImage} src={image.dataUrl} alt={`Queued prompt image ${imageIndex + 1}`} />
                ))}
                {display.files.length > 0 && <div className={styles.documentAttachments}>
                  {display.files.map((name, fileIndex) => <span className={styles.documentChip} key={`${name}-${fileIndex}`}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                      <path d="M14 2H5v20h14V7l-5-5Zm0 0v5h5M8 12h8M8 16h8" />
                    </svg>
                    {name}
                  </span>)}
                </div>}
                {display.text && <div className={styles.messageContent}><FormattedMarkdown>{display.text}</FormattedMarkdown></div>}
              </div>
            </div>;
          })}

          {isLoading && processingSessionId === activeChatId && (
            <div className={styles.loadingRow}>
                <div className={styles.loader} role="status" aria-live="polite" aria-atomic="true">
                  {equippedLoadingItemId === CUSTOM_LOADER_ITEM_ID && customLoaderUrl
                    ? <span className={styles.customLoadingGraphic} aria-hidden="true"><span style={{ backgroundImage: `url(${customLoaderUrl})` }} /></span>
                    : <span className={styles.loadingGraphic} aria-hidden="true">
                      <span className={styles.loadingRing}>{generationDots(generationModelCount).map((dot, index) => <span key={index} className={styles.convergingDot}
                        style={{ "--dot-x": `${dot.x}px`, "--dot-y": `${dot.y}px` } as CSSProperties} />)}</span>
                      <span className={`${styles.loadingRing} ${styles.loadingRingInner}`}>{generationDots(3).map((dot, index) => <span key={index} className={`${styles.convergingDot} ${styles.innerConvergingDot}`}
                        style={{ "--dot-x": `${dot.x * .52}px`, "--dot-y": `${dot.y * .52}px` } as CSSProperties} />)}</span>
                    </span>}
                  <span className={styles.visuallyHidden}>{generationLabel(generationPhase)}</span>
                </div>
            </div>
          )}

          {error && (
            <div className={styles.errorCard}>
              <span className={styles.errorMessage}>{error}</span>
              {offerTopup ? <button type="button" className={styles.profileButton} disabled={billingBusy} onClick={openTopup}>
                {isGuest ? "Sign in to add usage" : topupLabel}
              </button> :
                userId && <button type="button" className={styles.profileButton} onClick={() => { setSettingsTab(1); setShowSettings(true); }}>View plan and account</button>}
              {lastRequest && (
                <button type="button" className={styles.retryButton} onClick={retryLastRequest} disabled={isLoading}>
                  Try again
                </button>
              )}
            </div>
          )}

        </div>

        <form className={`${styles.composer} ${isDraggingFiles ? styles.composerDropActive : ""}`} onSubmit={handleSubmit}
          onDragEnter={event => {
            if (!event.dataTransfer.types.includes("Files")) return;
            event.preventDefault();
            dragDepth.current += 1;
            setIsDraggingFiles(canUpload);
          }}
          onDragOver={event => {
            if (!event.dataTransfer.types.includes("Files")) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = isReadingFiles || !canUpload ? "none" : "copy";
          }}
          onDragLeave={event => {
            event.preventDefault();
            dragDepth.current = Math.max(0, dragDepth.current - 1);
            if (!dragDepth.current) setIsDraggingFiles(false);
          }}
          onDrop={event => {
            event.preventDefault();
            dragDepth.current = 0;
            setIsDraggingFiles(false);
            void attachFiles(Array.from(event.dataTransfer.files));
          }}>
          <div id="guest-verification" className={styles.verification} />
          {verifiedUserId && verifiedUserId === userId && !isGuest && <div className={styles.guestInitialization} role="status">
            <span>Email verified. You’re signed in as {userEmail}.</span>
            <button type="button" className={styles.settingsCloseButton} aria-label="Dismiss verification notice" onClick={() => setVerifiedUserId("")}>×</button>
          </div>}
          {isGuest && guestPhase !== "ready" && <div className={styles.guestInitialization} role={guestPhase === "failed" ? "alert" : "status"} aria-live="polite">
            <span>{guestPhase === "loading" ? "Preparing your free guest session…" : guestError}</span>
            {guestPhase === "failed" && <><button type="button" className={styles.profileButton} onClick={retryGuestInitialization}>Retry</button>
              <button type="button" className={styles.authSwitch} onClick={() => { switchAuthMode("login"); setShowAccountForm(true); setSettingsTab(1); setShowSettings(true); }}>Sign in</button></>}
          </div>}
          {userId && legalAcceptanceChecked && !legalAccepted && <div className={styles.legalAcceptance} role={legalAcceptanceError ? "alert" : "group"} aria-label="Legal acceptance">
            <label><input type="checkbox" checked={pendingLegalAcceptance} onChange={(event) => setPendingLegalAcceptance(event.target.checked)} />
              <span>I agree to the <Link href="/terms">Terms of Service</Link> ({CURRENT_TERMS_VERSION}) and confirm that I have read the <Link href="/terms#privacy">Privacy Policy</Link>. I am at least 13 and, if I am below the age of majority where I live, my parent or legal guardian has authorized my use of Merune.</span>
            </label>
            <button type="button" className={`${styles.profileButton} ${styles.purchaseButton}`} disabled={!pendingLegalAcceptance || legalAcceptanceBusy}
              onClick={() => void acceptCurrentLegalTerms(isGuest ? "guest" : "account")}>{legalAcceptanceBusy ? "Saving…" : "Accept and continue"}</button>
            {legalAcceptanceError && <span>{legalAcceptanceError}</span>}
          </div>}
          {replyTo && <div className={styles.replyDraft}>
            <div className={styles.replyQuote} role="status"><strong>Replying to {replyTo.role === "user" ? "you" : "Merune"}</strong><span>{replyTo.text}</span></div>
            <button type="button" className={styles.settingsCloseButton} aria-label="Cancel reply" title="Cancel reply" onClick={() => setReplyTo(null)}>×</button>
          </div>}
          <input ref={fileInputRef} type="file" accept={FILE_ACCEPT} multiple hidden
            onChange={event => {
              void attachFiles(Array.from(event.target.files ?? []));
              event.target.value = "";
            }} />
          {isDraggingFiles && <p className={styles.attachmentNotice}>Drop documents, spreadsheets, presentations or images here</p>}
          {isReadingFiles && <p className={styles.attachmentNotice} role="status">Reading files…</p>}
          {activeQueuedPromptCount > 0 && <p className={styles.attachmentNotice} role="status" aria-live="polite">
            {activeQueuedPromptCount} {activeQueuedPromptCount === 1 ? "prompt" : "prompts"} queued
          </p>}
          {attachmentError && <p className={styles.attachmentNotice} role="alert">{attachmentError}</p>}
          {attachedDocuments.length > 0 && <div className={styles.documentAttachments}>
            {attachedDocuments.map((file, index) => <span key={`${file.name}-${index}`} className={styles.documentChip}>
              {file.name}{file.pages ? ` · ${file.pages.length} pages · text reference` : ""}
              <button type="button" className={styles.settingsCloseButton} disabled={isReadingFiles} aria-label={`Remove ${file.name}`} onClick={() => {
                setAttachedDocuments(current => current.filter((_, i) => i !== index));
                setAttachmentError(null);
              }}>×</button>
            </span>)}
          </div>}
          <div className={styles.composerInputShell}>
          {pastedImages.length > 0 && (
            <div className={styles.imagePreviewList} aria-label="Attached images">
              {pastedImages.map((image, imageIndex) => (
                <div key={`${image.dataUrl}-${imageIndex}`} className={styles.imagePreviewWrap}>
                  <img className={styles.imagePreview} src={image.dataUrl} alt={image.name ?? `Attached image ${imageIndex + 1}`} />
                  {image.name && <span className={styles.attachmentCaption}>{image.name}</span>}
                  <button type="button" className={styles.removeImageButton} disabled={isReadingFiles} onClick={() => setPastedImages((current) => current.filter((_, index) => index !== imageIndex))} aria-label={`Remove ${image.name ?? `attached image ${imageIndex + 1}`}`}>
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
          <textarea
            ref={composerRef}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            rows={1}
            className={styles.textarea}
            aria-label="Message"
            placeholder={COMPOSER_EXAMPLE_PROMPTS[composerPromptIndex]}
            onPaste={(event) => {
              const files = Array.from(event.clipboardData.files);
              if (!files.length) return;
              event.preventDefault();
              void attachFiles(files);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <div className={styles.composerInlineActions}>
          <button type="button" className={`${styles.profileButton} ${styles.composerUploadButton}`} disabled={isReadingFiles}
            onClick={() => openFilePicker(fileInputRef.current)} aria-label={uploadLabel} data-tooltip={uploadHint}>
            <UploadIcon />
          </button>
          <details ref={modelPickerRef} className={styles.modelPicker} onToggle={event => { if (event.currentTarget.open) setModelRefresh(value => value + 1); }} onKeyDown={event => {
            if (event.key === "Escape") {
              event.currentTarget.open = false;
              event.currentTarget.querySelector("summary")?.focus();
            }
          }}>
            <summary className={styles.modelPickerButton}>Models · {getEnabledProviderLabel(settings)}</summary>
            <fieldset className={styles.modelPickerMenu}>
              <legend className={styles.visuallyHidden}>Models for your next message</legend>
              <div className={styles.modelPickerHeader}>
                <p className={styles.modelPickerTitle}>Models for your next message</p>
                <button type="button" className={styles.settingsCloseButton} aria-label="Close model picker" title="Close" onClick={() => { if (modelPickerRef.current) modelPickerRef.current.open = false; }}>×</button>
              </div>
              {PROVIDERS.map(provider => (
                <div key={provider}>
                <div className={styles.modelPickerRow}>
                <ProviderCheckbox provider={provider} settings={settings} disabled={!modelCatalog[provider].length}
                  onChange={changeProviders} onUpgrade={premium ? undefined : openUpgrade} />
                <span className={styles.selectWrap}>
                <select className={styles.settingsInput} aria-label={`${provider} model for your next message`}
                  value={settings[provider].model} disabled={settings.smartRouting || !settings[provider].enabled}
                  onChange={event => void changeModel(provider, event.target.value)}>
                  {modelCatalog[provider].map(modelId => <option key={modelId} value={modelId}>{modelId}</option>)}
                </select>
                </span>
                <span className={styles.selectWrap}>
                <select className={styles.settingsInput} aria-label={`${provider} perspective for your next message`}
                  value={settings[provider].perspective} disabled={!settings[provider].enabled}
                  onChange={event => setSettings(current => ({
                    ...current,
                    [provider]: { ...current[provider], perspective: normalizeModelPerspective(event.target.value) },
                  }))}>
                  {perspectiveOptions(customMode?.name ?? "Custom", activeModeItems).map(mode => <option key={mode.value} value={mode.value}>{mode.label}</option>)}
                </select>
                </span>
                </div>
                {modelDiscoveryErrors[provider] && <p className={styles.authError}>{modelDiscoveryErrors[provider]}</p>}
                </div>
              ))}
              {!premium && <button type="button" className={`${styles.profileButton} ${styles.upgradeButton}`} data-tooltip="Free allows two models and Standard mode." onClick={openUpgrade}>Upgrade for 3 models, Premium modes and Smart Routing</button>}
              {activeModeItems.includes(SMART_ROUTING_ITEM_ID) && <label className={styles.smartRoutingPickerRow}>
                <span>
                  <input type="checkbox" checked={settings.smartRouting}
                    onChange={event => setSettings(current => ({ ...current, smartRouting: event.target.checked }))} />
                  <span className={styles.smartRoutingPickerTitle}>Smart Routing</span>
                </span>
                <small>Choose each selected provider’s model automatically.</small>
              </label>}
            </fieldset>
          </details>
          </div>
          <div className={styles.composerActions}>
          {isLoading ? <>
            <button type="submit" className={styles.submitButton} disabled={!authChecked || !legalAccepted || guestPhase === "failed" || !userId || isReadingFiles || (!input.trim() && !pastedImages.length && !attachedDocuments.length)}>Queue</button>
            <button type="button" className={`${styles.submitButton} ${styles.stopButton}`} onClick={() => {
              clearQueuedPrompts(activeChatId);
              queueDelayController.current?.abort();
              generationController.current?.abort();
              setError(null);
              setStatusText("Stopping current response…");
            }}>Stop</button>
          </> : <button type="submit" className={styles.submitButton} disabled={!authChecked || !legalAccepted || guestPhase === "failed" || !userId || isReadingFiles || (!input.trim() && !pastedImages.length && !attachedDocuments.length)}>
            {guestPhase === "failed" ? "Unavailable" : !authChecked || guestPhase === "loading" ? "Getting ready…" : "Send"}
          </button>}
          </div>
          </div>
        </form>
      </section>
    </main>
  );
}
