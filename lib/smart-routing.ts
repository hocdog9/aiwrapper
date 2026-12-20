export type SmartRouteKind = "everyday" | "math" | "code" | "research" | "document";

export type ModelMeasurement = {
  model: string;
  status: "success" | "failed";
  latencyMs: number | null;
};

const PATTERNS: Array<[SmartRouteKind, RegExp]> = [
  ["code", /\b(?:code|coding|program|typescript|javascript|python|sql|debug|bug|api|function|class|react|next\.js|algorithm)\b/i],
  ["math", /(?:\b(?:calculate|equation|algebra|calculus|probability|statistics|proof|derive|solve|matrix|integral|derivative)\b|[=∑∫√])/i],
  ["research", /\b(?:research|compare sources|evidence|citation|cite|current|latest|today|recent|market data|literature)\b/i],
];

export function classifySmartRoute(question: string): SmartRouteKind {
  if (question.length > 12_000 || /\b(?:attached|document|pdf|spreadsheet|workbook|chapter|pages?)\b/i.test(question)) return "document";
  return PATTERNS.find(([, pattern]) => pattern.test(question))?.[0] ?? "everyday";
}

function capabilityScore(model: string, kind: SmartRouteKind): number {
  const id = model.toLowerCase();
  const economy = /(?:nano|mini|lite|flash|haiku)/.test(id);
  const advanced = /(?:pro|opus|sonnet|astra|reason|thinking|o[1-9])/.test(id);
  const code = /(?:code|coder|codex)/.test(id);
  if (kind === "everyday") return economy ? 4 : advanced ? 1 : 2;
  if (kind === "code") return (code ? 5 : 0) + (advanced ? 3 : 0) - (economy ? 1 : 0);
  return (advanced ? 4 : 0) - (economy ? 1 : 0);
}

function measurementScore(model: string, measurements: readonly ModelMeasurement[]): number {
  const samples = measurements.filter(sample => sample.model === model);
  if (samples.length < 3) return 0;
  const successes = samples.filter(sample => sample.status === "success");
  const successRate = successes.length / samples.length;
  const measuredLatencies = successes.map(sample => sample.latencyMs).filter((value): value is number => typeof value === "number" && value >= 0);
  const averageLatency = measuredLatencies.length
    ? measuredLatencies.reduce((total, value) => total + value, 0) / measuredLatencies.length
    : 45_000;
  // Reliability must outweigh a cold-start capability hint once enough real
  // calls exist. Latency only breaks ties between otherwise reliable models.
  return successRate * 6 - Math.min(averageLatency / 30_000, 1);
}

/** Select only from the server allowlist. Stable ordering breaks ties predictably. */
export function selectSmartModel(
  models: readonly string[],
  kind: SmartRouteKind,
  measurements: readonly ModelMeasurement[] = [],
): string {
  if (!models.length) throw new Error("Smart Routing requires at least one available model.");
  return [...models].sort((left, right) => {
    const difference = capabilityScore(right, kind) + measurementScore(right, measurements)
      - capabilityScore(left, kind) - measurementScore(left, measurements);
    return difference || models.indexOf(left) - models.indexOf(right);
  })[0];
}
