import type { AnswerComparison } from "./answer-comparison";
import { comparisonStatus } from "./comparison-status";

export type ShareSourceResult = {
  attemptedProviderCount?: number;
  comparison?: AnswerComparison;
  consensus?: string;
  summary?: string;
  responses?: Array<{ provider: string }>;
  errors?: Array<{ provider: string }>;
};

export type PublicAnswerCard = {
  question: string;
  answer: string;
  status: string;
  comparison: AnswerComparison | null;
  responseCount: number;
  attemptedCount: number;
};

function boundedText(value: unknown, maximum: number): string {
  return typeof value === "string" ? value.trim().slice(0, maximum) : "";
}

/** Build a deliberately narrow public snapshot. Raw provider answers and chat context are excluded. */
export function buildPublicAnswerCard(questionValue: unknown, source: ShareSourceResult): PublicAnswerCard {
  const question = boundedText(questionValue, 4000);
  const answer = boundedText(source.consensus, 12000);
  const responses = Array.isArray(source.responses) ? source.responses.filter(item => item && typeof item.provider === "string") : [];
  const responseCount = Math.min(3, new Set(responses.map(item => item.provider)).size);
  const known = new Set(["GPT", "Gemini", "Claude"]);
  const errors = Array.isArray(source.errors) ? source.errors : [];
  const inferred = new Set([...responses.map(item => item.provider), ...errors.filter(item => known.has(item.provider)).map(item => item.provider)]).size;
  const attemptedCount = Math.min(3, Math.max(responseCount, source.attemptedProviderCount ?? inferred));
  if (!question || !answer || responseCount < 1 || attemptedCount < responseCount) throw new Error("INVALID_SHARE");
  const comparison = source.comparison ?? null;
  if (comparison && JSON.stringify(comparison).length > 60_000) throw new Error("INVALID_SHARE");
  return {
    question, answer, comparison, responseCount, attemptedCount,
    status: comparisonStatus({ responses, errors, attemptedProviderCount: attemptedCount, comparison: source.comparison, summary: boundedText(source.summary, 200) }),
  };
}

export function answerVotes(comparison: AnswerComparison | null): Array<{ question?: string; provider: string; choice: string }> {
  if (!comparison) return [];
  if (comparison.kind === "multi_question") return (comparison.questions ?? []).flatMap(item =>
    item.comparison.votes.map(vote => ({ question: item.question, provider: vote.provider, choice: vote.choice ?? "Unclear" })));
  return comparison.votes.map(vote => ({ provider: vote.provider, choice: vote.choice ?? "Unclear" }));
}

