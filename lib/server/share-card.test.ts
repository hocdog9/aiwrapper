import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { answerVotes, buildPublicAnswerCard } from "../share-card";

test("public answer cards retain only the useful comparison snapshot", () => {
  const source = {
    requestId: "private-request", consensus: "A concise consolidated answer.", summary: "3 of 3 models chose A",
    attemptedProviderCount: 3, responses: [
      { provider: "GPT", content: "private full response" },
      { provider: "Gemini", content: "private full response" },
      { provider: "Claude", content: "private full response" },
    ], errors: [], comparison: {
      kind: "multiple_choice" as const,
      votes: ["GPT", "Gemini", "Claude"].map(provider => ({ provider, choice: "A", quote: "support" })),
      sharedReasoning: [], conflicts: [], reasoningDifferences: [],
    },
  };
  const card = buildPublicAnswerCard("What is the answer?", source);
  assert.equal(card.responseCount, 3);
  assert.equal(card.attemptedCount, 3);
  assert.match(card.status, /3 of 3 models responded/);
  assert.deepEqual(answerVotes(card.comparison).map(vote => vote.choice), ["A", "A", "A"]);
  assert.doesNotMatch(JSON.stringify(card), /private full response|private-request/);
});

test("empty questions and answers cannot be published", () => {
  assert.throws(() => buildPublicAnswerCard("", { consensus: "answer", responses: [{ provider: "GPT" }] }), /INVALID_SHARE/);
  assert.throws(() => buildPublicAnswerCard("question", { consensus: "", responses: [{ provider: "GPT" }] }), /INVALID_SHARE/);
});

test("share storage is private by default and supports revocation", () => {
  const sql = readFileSync("supabase/answer_shares_migration.sql", "utf8");
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /revoke all on public\.answer_shares from public, anon, authenticated/i);
  assert.match(sql, /revoked_at timestamptz/i);
  assert.match(sql, /unique \(user_id, request_id\)/i);
});
