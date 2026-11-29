import test from "node:test";
import assert from "node:assert/strict";
import { calculateUsageStreak, dateKeyInTimeZone } from "../usage-streak";

test("usage streak reports current and longest consecutive activity", () => {
  assert.deepEqual(calculateUsageStreak([
    "2026-11-20", "2026-11-21", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-25",
  ], "2026-11-26"), { current: 3, longest: 3 });
  assert.deepEqual(calculateUsageStreak(["2026-11-20", "2026-11-21"], "2026-11-24"), { current: 0, longest: 2 });
  assert.deepEqual(calculateUsageStreak([], "2026-11-24"), { current: 0, longest: 0 });
});

test("activity dates respect the user's time zone", () => {
  const instant = new Date("2026-11-29T02:00:00Z");
  assert.equal(dateKeyInTimeZone(instant, "America/Toronto"), "2026-11-28");
  assert.equal(dateKeyInTimeZone(instant, "UTC"), "2026-11-29");
});
