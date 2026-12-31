import test from "node:test";
import assert from "node:assert/strict";
import { paidTopup } from "../billing-topup";

const session = { id: "cs_test", mode: "payment", payment_status: "paid", amount_total: 420, currency: "cad",
  metadata: { purchase: "topup", userId: "user", credits: "100" }, client_reference_id: "user" };
test("paid CAD top-up grants 100 using session ID for database deduplication", () => {
  assert.deepEqual(paidTopup(session), { p_user_id: "user", p_session_id: "cs_test", p_credits: 100 });
});
test("budget packs require the exact amount, agreement and owner", () => {
  const pack = { ...session, amount_subtotal: 300, amount_total: 300, metadata: {
    ...session.metadata, pack: "budget", agreement: "current", micros: "1000000",
  } };
  assert.deepEqual(paidTopup(pack), { p_user_id: "user", p_session_id: "cs_test" });
  assert.throws(() => paidTopup({ ...pack, amount_subtotal: 420 }));
  assert.throws(() => paidTopup({ ...pack, client_reference_id: "other" }));
  assert.throws(() => paidTopup({ ...pack, metadata: { ...pack.metadata, micros: "2000000" } }));
});

test("daily packs require the matching CAD amount, owner and purchase agreement", () => {
  const daily = { ...session, amount_total: 300, metadata: {
    ...session.metadata, pack: "daily", agreement: "current", credits: "30",
  } };
  assert.deepEqual(paidTopup(daily), { p_user_id: "user", p_session_id: "cs_test", p_credits: 30 });
  assert.throws(() => paidTopup({ ...daily, amount_total: 420 }));
  assert.throws(() => paidTopup({ ...daily, client_reference_id: "other" }));
  assert.throws(() => paidTopup({ ...daily, metadata: { ...daily.metadata, agreement: "" } }));
  assert.throws(() => paidTopup({ ...daily, metadata: { ...daily.metadata, credits: "100" } }));
});
test("unpaid, free and subscription sessions never grant a top-up", () => {
  for (const input of [{ ...session, payment_status: "unpaid" }, { ...session, payment_status: "no_payment_required" },
    { ...session, mode: "subscription" }, { ...session, metadata: null }]) assert.equal(paidTopup(input), null);
});
test("wrong price, currency, quantity or missing owner fails closed", () => {
  for (const input of [{ ...session, amount_total: 42 }, { ...session, currency: "usd" },
    { ...session, metadata: { ...session.metadata, credits: "500" } },
    { ...session, metadata: { purchase: "topup", credits: "100" }, client_reference_id: null }]) {
    assert.throws(() => paidTopup(input));
  }
});
