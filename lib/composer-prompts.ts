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
  "Ask for a plan. Ask for a simpler plan.",
  "Compare the answers. Pick a next step.",
  "Find the sticking point. Ask about that point.",
  "Turn your notes into a draft. Turn your draft into a decision.",
  "What can you finish today? What can you send today?",
  "Check the risks. Make the call.",
  "Get a second opinion. Then get it done.",
] as const;

export function nextComposerPromptIndex(current: number, random = Math.random): number {
  if (COMPOSER_EXAMPLE_PROMPTS.length < 2) return 0;
  const offset = 1 + Math.floor(random() * (COMPOSER_EXAMPLE_PROMPTS.length - 1));
  return (current + offset) % COMPOSER_EXAMPLE_PROMPTS.length;
}
