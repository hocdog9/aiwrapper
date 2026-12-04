export const CUSTOM_MODE_NAME_MAX = 40;
export const CUSTOM_MODE_INSTRUCTION_MAX = 1000;

export type CustomMode = { name: string; instruction: string };

export function normalizeCustomMode(value: unknown): CustomMode | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const instruction = typeof input.instruction === "string" ? input.instruction.trim() : "";
  if (!name || name.length > CUSTOM_MODE_NAME_MAX || instruction.length < 10 || instruction.length > CUSTOM_MODE_INSTRUCTION_MAX) return null;
  return { name, instruction };
}
