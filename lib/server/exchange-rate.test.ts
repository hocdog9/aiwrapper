import test from "node:test";
import assert from "node:assert/strict";
import { EXCHANGE_RATE_REVALIDATE_SECONDS, parseBankOfCanadaUsdCad } from "./exchange-rate";

test("Bank of Canada USD/CAD observations are parsed and cached weekly", () => {
  assert.equal(EXCHANGE_RATE_REVALIDATE_SECONDS, 604800);
  assert.deepEqual(parseBankOfCanadaUsdCad({
    observations: [{ d: "2026-12-10", FXUSDCAD: { v: "1.4378" } }],
  }), { rate: 1.4378, date: "2026-12-10" });
});

test("invalid exchange-rate observations are rejected", () => {
  assert.equal(parseBankOfCanadaUsdCad({ observations: [] }), null);
  assert.equal(parseBankOfCanadaUsdCad({ observations: [{ d: "bad", FXUSDCAD: { v: "1.4" } }] }), null);
  assert.equal(parseBankOfCanadaUsdCad({ observations: [{ d: "2026-12-10", FXUSDCAD: { v: "99" } }] }), null);
});
