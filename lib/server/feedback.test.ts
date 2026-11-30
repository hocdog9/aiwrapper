import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("feedback storage is private, bounded, and does not award credits", () => {
  const sql = readFileSync("supabase/feedback_migration.sql", "utf8");
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /revoke all on public\.product_feedback from public, anon, authenticated/i);
  assert.match(sql, /char_length\(message\) between 10 and 4000/i);
  assert.match(sql, /may_contact boolean not null default false/i);
  assert.doesNotMatch(sql, /shop_credit|wallet|award/i);
});
