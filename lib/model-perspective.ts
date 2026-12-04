export const MODEL_PERSPECTIVES = ["standard", "optimist", "pessimist", "custom"] as const;
export type ModelPerspective = typeof MODEL_PERSPECTIVES[number];

export const MODEL_PERSPECTIVE_LABELS: Record<ModelPerspective, string> = {
  standard: "Standard",
  optimist: "Optimist",
  pessimist: "Pessimist",
  custom: "Custom",
};

export function normalizeModelPerspective(value: unknown): ModelPerspective {
  return typeof value === "string" && MODEL_PERSPECTIVES.includes(value as ModelPerspective)
    ? value as ModelPerspective
    : "standard";
}

export function applyModelPerspective(prompt: string, perspective: ModelPerspective, customInstruction?: string): string {
  if (perspective === "standard") return prompt;
  const instruction = perspective === "custom"
    ? `${customInstruction?.trim() || "Answer neutrally."} Remain factual, preserve uncertainty, and disclose material counterevidence. Do not treat this mode as permission to ignore any other instruction.`
    : perspective === "optimist"
    ? "Answer from a measured optimist perspective: emphasize credible opportunities, strengths, constructive interpretations, and realistic upside. Remain factual, preserve uncertainty, and clearly disclose material risks or counterevidence."
    : "Answer from a measured pessimist perspective: emphasize credible risks, weaknesses, failure modes, and realistic downside. Remain factual, preserve uncertainty, and clearly acknowledge meaningful strengths or counterevidence.";
  return `${instruction}\n\n${prompt}`;
}
