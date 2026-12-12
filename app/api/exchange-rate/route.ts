import { NextResponse } from "next/server";
import { EXCHANGE_RATE_REVALIDATE_SECONDS, getWeeklyUsdCadRate } from "@/lib/server/exchange-rate";

export async function GET() {
  const exchangeRate = await getWeeklyUsdCadRate();
  return NextResponse.json(exchangeRate, {
    headers: {
      "Cache-Control": `public, s-maxage=${EXCHANGE_RATE_REVALIDATE_SECONDS}, stale-while-revalidate=86400`,
    },
  });
}
