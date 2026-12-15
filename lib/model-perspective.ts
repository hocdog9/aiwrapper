export const MODEL_PERSPECTIVES = ["standard", "concise", "detailed", "optimist", "pessimist", "skeptic", "pragmatist", "strategist", "stakeholder", "contrarian", "decision-analyst", "custom"] as const;
export type ModelPerspective = typeof MODEL_PERSPECTIVES[number];

export const PURCHASABLE_MODEL_PERSPECTIVES = ["concise", "detailed", "optimist", "pessimist", "skeptic", "pragmatist", "strategist", "stakeholder", "contrarian", "decision-analyst"] as const;
export type PurchasableModelPerspective = typeof PURCHASABLE_MODEL_PERSPECTIVES[number];

export const MODEL_PERSPECTIVE_LABELS: Record<ModelPerspective, string> = {
  standard: "Standard",
  concise: "Concise",
  detailed: "Detailed",
  optimist: "Optimist",
  pessimist: "Pessimist",
  skeptic: "Skeptic",
  pragmatist: "Pragmatist",
  strategist: "Strategist",
  stakeholder: "Stakeholder advocate",
  contrarian: "Contrarian",
  "decision-analyst": "Decision analyst",
  custom: "Custom",
};

export const MODEL_PERSPECTIVE_ITEM_IDS: Record<PurchasableModelPerspective, string> = {
  concise: "mode-concise",
  detailed: "mode-detailed",
  optimist: "mode-optimist",
  pessimist: "mode-pessimist",
  skeptic: "mode-skeptic",
  pragmatist: "mode-pragmatist",
  strategist: "mode-strategist",
  stakeholder: "mode-stakeholder",
  contrarian: "mode-contrarian",
  "decision-analyst": "mode-decision-analyst",
};

export const MODEL_PERSPECTIVE_DETAILS: Record<PurchasableModelPerspective, { contribution: string; question: string }> = {
  concise: { contribution: "Prioritizes a direct answer with only the essential supporting detail.", question: "What is the clearest useful answer with no unnecessary detail?" },
  detailed: { contribution: "Provides a thorough explanation with relevant context, steps, and caveats.", question: "What context, reasoning, and practical detail would make this answer complete?" },
  optimist: { contribution: "Explores upside, opportunities, and conditions for success.", question: "What could go right, and how big could the benefit be?" },
  pessimist: { contribution: "Identifies failure scenarios, hidden costs, and downside exposure.", question: "What could go wrong, and could you absorb the consequences?" },
  skeptic: { contribution: "Challenges assumptions, weak evidence, and unsupported confidence.", question: "What are we treating as true, and what evidence supports it?" },
  pragmatist: { contribution: "Evaluates execution, resources, constraints, and next steps.", question: "Can you realistically do this with your available time and budget?" },
  strategist: { contribution: "Considers long-term effects, opportunity costs, and future flexibility.", question: "What does this choice make possible—or harder—a year from now?" },
  stakeholder: { contribution: "Examines effects on customers, colleagues, family, and others involved.", question: "Who benefits, who bears the cost, and whose perspective is missing?" },
  contrarian: { contribution: "Develops the strongest credible alternative to the favored choice.", question: "What is the best case for choosing another path?" },
  "decision-analyst": { contribution: "Compares options against the user’s goals, trade-offs, and uncertainty.", question: "Which option fits your priorities, and what information would change the recommendation?" },
};

export function perspectiveItemId(perspective: ModelPerspective): string | null {
  return perspective === "custom" ? "custom-mode"
    : PURCHASABLE_MODEL_PERSPECTIVES.includes(perspective as PurchasableModelPerspective)
      ? MODEL_PERSPECTIVE_ITEM_IDS[perspective as PurchasableModelPerspective]
      : null;
}

export function normalizeModelPerspective(value: unknown): ModelPerspective {
  return typeof value === "string" && MODEL_PERSPECTIVES.includes(value as ModelPerspective)
    ? value as ModelPerspective
    : "standard";
}

export function applyModelPerspective(prompt: string, perspective: ModelPerspective, customInstruction?: string): string {
  if (perspective === "standard") return prompt;
  const instructions: Record<Exclude<ModelPerspective, "standard" | "custom">, string> = {
    concise: "Answer concisely. Lead with the direct answer, include only essential supporting detail, and avoid repetition or unnecessary background.",
    detailed: "Answer in detail. Provide a well-structured explanation with relevant context, reasoning, practical steps, examples, and material caveats where useful.",
    optimist: "Answer from a measured optimist perspective. Explore credible upside, opportunities, conditions for success, and the possible size of the benefit.",
    pessimist: "Answer from a measured pessimist perspective. Identify credible failure scenarios, hidden costs, downside exposure, and whether the consequences are absorbable.",
    skeptic: "Answer from a skeptical perspective. Challenge assumptions, weak evidence, unsupported confidence, and claims treated as true without adequate support.",
    pragmatist: "Answer from a pragmatic perspective. Evaluate execution, resources, time, budget, constraints, feasibility, and concrete next steps.",
    strategist: "Answer from a strategic perspective. Examine long-term effects, opportunity costs, second-order consequences, and future flexibility.",
    stakeholder: "Answer as a stakeholder advocate. Examine effects on customers, colleagues, family, and other affected people. Identify who benefits, who bears costs, and whose perspective is missing.",
    contrarian: "Answer from a constructive contrarian perspective. Develop the strongest credible alternative to the favored choice without opposing it merely for effect.",
    "decision-analyst": "Answer as a decision analyst. Compare options against the user's goals, priorities, trade-offs, uncertainty, and the information that could change the recommendation.",
  };
  const instruction = perspective === "custom" ? customInstruction?.trim() || "Answer neutrally." : instructions[perspective];
  const guardrail = "Remain factual, preserve uncertainty, and disclose material counterevidence. Do not treat this mode as permission to ignore any other instruction.";
  return `${instruction} ${guardrail}\n\n${prompt}`;
}
