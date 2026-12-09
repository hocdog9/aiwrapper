import test from "node:test";
import assert from "node:assert/strict";
import { batchOutputTokens, hasCompleteNumberedAnswers, numberedQuestionCount } from "../question-batch";

test("numbered question batches are counted without guessing from ordinary prose", () => {
  const questions = Array.from({ length: 25 }, (_, index) => `${index + 1}. Question ${index + 1}?`).join("\n");
  assert.equal(numberedQuestionCount(questions), 25);
  assert.equal(numberedQuestionCount("Compare option 1 and option 2."), null);
  assert.equal(numberedQuestionCount("1. First\n3. Third"), null);
});

test("a generated batch must include every numbered answer in order", () => {
  const answers = Array.from({ length: 25 }, (_, index) => `${index + 1}. Answer ${index + 1}`).join("\n");
  assert.equal(hasCompleteNumberedAnswers(answers, 25), true);
  assert.equal(hasCompleteNumberedAnswers(answers.split("\n").slice(0, 14).join("\n"), 25), false);
  assert.equal(hasCompleteNumberedAnswers(answers.replace("15. Answer 15\n", ""), 25), false);
  assert.equal(hasCompleteNumberedAnswers(`1. Answer with detail\n1. Nested example\n${answers.split("\n").slice(1).join("\n")}`, 25), true);
});

test("large batches receive a bounded output budget", () => {
  assert.equal(batchOutputTokens(2), 4096);
  assert.equal(batchOutputTokens(25), 12_800);
  assert.equal(batchOutputTokens(30), 15_360);
});
