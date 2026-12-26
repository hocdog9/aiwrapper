import "server-only";

export function billingConfig() {
  const secretKey = process.env.BILLING_SECRET_KEY;
  const mode = /^(sk|rk)_live_/.test(secretKey ?? "") ? "live" :
    /^(sk|rk)_test_/.test(secretKey ?? "") ? "test" : "unknown";
  const production = process.env.VERCEL_ENV === "production";
  let baseUrl: string | undefined;
  try {
    const url = new URL(process.env.APP_URL ?? "");
    if (url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "localhost")) {
      baseUrl = url.origin;
    }
  } catch { /* Invalid or missing return URL. */ }
  const productionUrl = "https://www.askmerune.com";
  const valid = Boolean(baseUrl && mode === (production ? "live" : "test") &&
    (production ? baseUrl === productionUrl : baseUrl !== productionUrl && baseUrl !== "https://askmerune.com"));
  return { secretKey, mode, baseUrl, valid };
}
