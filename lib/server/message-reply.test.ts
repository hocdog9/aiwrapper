import test from "node:test";
import assert from "node:assert/strict";
import { withReplyContext } from "../message-reply";
import { currentQuestion, buildAnswerPrompt } from "../conversation-prompt";
import { prepareChatMessages } from "../chat-attachments";

test("reply includes an earlier answer even after history is trimmed", () => {
  const replyTo = { index: 0, role: "assistant" as const, text: "Marginal revenue equals price." };
  const messages = [{ role: "assistant", content: replyTo.text },
    ...Array.from({ length: 24 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `Other topic ${i}` })),
    { role: "user", content: withReplyContext("Explain that more simply.", replyTo), replyTo }];
  const prepared = prepareChatMessages(JSON.parse(JSON.stringify(messages)));
  assert.ok(prepared.length <= 12);
  assert.equal(currentQuestion(prepared), "Explain that more simply.");
  assert.match(buildAnswerPrompt(prepared), /Marginal revenue equals price/);
  assert.ok(buildAnswerPrompt(prepared).endsWith("CURRENT QUESTION:\nExplain that more simply."));
});
test("cancelled reply leaves normal message content unchanged", () => {
  assert.equal(withReplyContext("Hello", null), "Hello");
});
