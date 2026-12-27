export const COMPOSER_EXAMPLE_PROMPTS = [
  "What are the strongest arguments for and against remote work?",
  "Should nuclear energy be part of a clean-energy plan?",
  "Compare leasing and buying a car for an average driver.",
  "What risks might I be missing in this business idea?",
  "What are the trade-offs between renting and buying a home?",
  "Is a four-day workweek practical for most companies?",
  "Should I choose the higher salary or the better growth opportunity?",
  "Explain this topic from an optimist, skeptic, and pragmatist perspective.",
  "Finish what needs to be finished.",
  "Start where you are. Grow from where you are.",
  "Write one line today. Just one line today.",
  "Give it ten minutes. Just ten minutes.",
  "On good days, show up. On hard days, show up.",
  "If you stumble, try again. If you stall, try again.",
  "Start before you’re ready. Learn as you go.",
  "Make time for what matters. Make room for what matters.",
] as const;

export function nextComposerPromptIndex(current: number, random = Math.random): number {
  if (COMPOSER_EXAMPLE_PROMPTS.length < 2) return 0;
  const offset = 1 + Math.floor(random() * (COMPOSER_EXAMPLE_PROMPTS.length - 1));
  return (current + offset) % COMPOSER_EXAMPLE_PROMPTS.length;
}
