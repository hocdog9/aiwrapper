const DAY_MS = 86_400_000;

function shiftDate(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function calculateUsageStreak(activityDates: string[], today: string) {
  const dates = [...new Set(activityDates)].filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date)).sort();
  let longest = 0;
  let run = 0;
  let previous = "";
  for (const date of dates) {
    run = previous && new Date(`${date}T00:00:00Z`).getTime() - new Date(`${previous}T00:00:00Z`).getTime() === DAY_MS ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = date;
  }

  const active = new Set(dates);
  let cursor = active.has(today) ? today : shiftDate(today, -1);
  let current = 0;
  while (active.has(cursor)) {
    current += 1;
    cursor = shiftDate(cursor, -1);
  }
  return { current, longest };
}

export function dateKeyInTimeZone(value: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}
