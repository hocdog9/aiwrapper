import { PROVIDER_EXCHANGE_RATE_AS_OF, USD_TO_CAD_COMPARISON_RATE } from "../subscription-comparison";

export const EXCHANGE_RATE_REVALIDATE_SECONDS = 7 * 24 * 60 * 60;
const BANK_OF_CANADA_USD_CAD_URL = "https://www.bankofcanada.ca/valet/observations/FXUSDCAD/json?recent=1";

type ExchangeRate = { rate: number; date: string; fallback: boolean };

export function parseBankOfCanadaUsdCad(payload: unknown): Omit<ExchangeRate, "fallback"> | null {
  if (!payload || typeof payload !== "object") return null;
  const observations = (payload as { observations?: unknown }).observations;
  if (!Array.isArray(observations) || observations.length === 0) return null;
  const latest = observations.at(-1);
  if (!latest || typeof latest !== "object") return null;
  const date = (latest as { d?: unknown }).d;
  const value = (latest as { FXUSDCAD?: { v?: unknown } }).FXUSDCAD?.v;
  const rate = typeof value === "string" || typeof value === "number" ? Number(value) : Number.NaN;
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(rate) || rate < 0.5 || rate > 3) return null;
  return { rate, date };
}

export async function getWeeklyUsdCadRate(): Promise<ExchangeRate> {
  try {
    const response = await fetch(BANK_OF_CANADA_USD_CAD_URL, {
      headers: { Accept: "application/json" },
      next: { revalidate: EXCHANGE_RATE_REVALIDATE_SECONDS },
    });
    if (!response.ok) throw new Error("Exchange-rate request failed.");
    const parsed = parseBankOfCanadaUsdCad(await response.json());
    if (!parsed) throw new Error("Exchange-rate response was invalid.");
    return { ...parsed, fallback: false };
  } catch {
    return { rate: USD_TO_CAD_COMPARISON_RATE, date: PROVIDER_EXCHANGE_RATE_AS_OF, fallback: true };
  }
}
