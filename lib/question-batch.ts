const NUMBERED_ITEM = /^\s*(?:\*\*)?(\d{1,2})[.):](?:\*\*)?\s+\S/;

/** Return the count only when the latest message is an unambiguous sequential numbered list. */
export function numberedQuestionCount(text: string): number | null {
  const numbers = text.split(/\r?\n/).flatMap(line => {
    const match = line.match(NUMBERED_ITEM);
    return match ? [Number(match[1])] : [];
  });
  if (numbers.length < 2 || numbers.length > 30) return null;
  if (!numbers.every((number, index) => number === index + 1)) return null;
  return numbers.length;
}

/** Validate that a generated numbered answer contains every expected entry once. */
export function hasCompleteNumberedAnswers(text: string, expected: number): boolean {
  const numbers = text.split(/\r?\n/).flatMap(line => {
    const match = line.match(NUMBERED_ITEM);
    return match ? [Number(match[1])] : [];
  });
  let next = 1;
  for (const number of numbers) if (number === next) next += 1;
  return next === expected + 1;
}

export function batchOutputTokens(questionCount: number): number {
  return Math.min(16_384, Math.max(4_096, questionCount * 512));
}
