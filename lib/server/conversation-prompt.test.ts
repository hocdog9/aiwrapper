import test from "node:test";
import assert from "node:assert/strict";
import { buildAnswerPrompt, currentQuestion, hydrateLatestResult } from "../conversation-prompt";

test("upload follow-up remains the current question instead of an old textbook exercise", () => {
  const messages = [
    { role: "user", content: "Which promotion method involves personal selling?" },
    { role: "assistant", content: "A. Personal selling." },
    { role: "user", content: "Can you see the textbook I attached?\n\nAttached file: Marketing.pdf\n[500-page PDF reference attached]\n\nPDF reference excerpts (selected pages only)\nQuestion: What is personal selling?" },
  ];
  assert.equal(currentQuestion(messages), "Can you see the textbook I attached?");
  const prompt = buildAnswerPrompt(messages);
  assert.ok(prompt.endsWith("CURRENT QUESTION:\nCan you see the textbook I attached?"));
  assert.match(prompt, /Marketing.pdf/);
  assert.match(prompt, /do not answer a textbook exercise instead/);
});
test("multi-question user prompts retain their line breaks", () => {
  assert.equal(currentQuestion([{ role: "user", content: "1. First?\n2. Second?" }]), "1. First?\n2. Second?");
});
test("legacy result hydrates only its matching final answer", () => {
  const chat: Array<{ role: string; content: string; result?: { consensus: string } }> = [{ role: "assistant", content: "Old answer" }, { role: "user", content: "New question" }, { role: "assistant", content: "New answer" }];
  const result = { consensus: "New answer" };
  const hydrated = hydrateLatestResult(chat, result);
  assert.equal(hydrated[0].result, undefined);
  assert.equal(hydrated[2].result, result);
  assert.equal(hydrateLatestResult(chat, { consensus: "Unrelated" }), chat);
  const pending = chat.slice(0, 2);
  assert.equal(hydrateLatestResult(pending, result), pending);
});
