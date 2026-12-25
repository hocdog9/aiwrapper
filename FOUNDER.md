# Merune founder dashboard

## Setup and rollout

1. Use a separate Supabase project and Stripe sandbox for verification. Apply the existing billing, guest, cooldown, legal, shop and feedback migrations first. Apply `supabase/founder_controls_migration.sql`, `supabase/founder_business_migration.sql`, then `supabase/founder_credit_migration.sql` before this app version. Verify the schema cache has refreshed. The new chat gate fails closed without the controls migration. The payment webhook requires the business migration.
2. In Supabase → Authentication → Users, copy the UUID of your existing non-anonymous account. Set server-only `FOUNDER_USER_IDS` to the UUID or a comma-separated list. Use the existing Supabase URL, publishable key and service role key. Never use a NEXT_PUBLIC prefix for administrator IDs or the service key.
3. Sign in, open Settings → Account → Founder dashboard. The link requests a ten-minute HTTP-only cookie scoped to /admin. Reopen Account to renew it. API requests independently verify the Supabase bearer token and allowlist. Changes require the account password, confirmation and a reason.
4. Standard text-only rates for selected economy models ship in `lib/server/model-pricing.ts`. Confirm them against the account. Override or add exact IDs in Models & Providers or server-only `MODEL_PRICING_JSON`. Missing or invalid prices block paid calls. Use the highest applicable rates for tiered pricing. Enter USD microdollars per million tokens, integer maxImageTokens per image, maxReasoningTokens for Gemini in addition to visible output, maxExtraMicros per call, source (HTTPS), verifiedAt (ISO date) and economy (boolean). Include cachedInputMicrosPerMillion, cacheWriteInputMicrosPerMillion, inputMicrosPerMillion and outputMicrosPerMillion. Image calls require a verified image ceiling.
5. Keep test and live Stripe accounts on separate databases. Preserve existing webhook events and add refund.created, refund.updated, charge.dispute.created and charge.dispute.closed for financial reporting. The mode of the billing secret selects the display. Check signed event delivery, invoice deduplication, plan activation, refunds and top-ups in test mode. Reporting starts with new events. No historical import is performed.
6. Verify authenticated and unauthorized access, phone and desktop layouts, pricing, multiple simultaneous requests, a fallback, a cancelled request, emergency pause/resume and reconciliation on staging. Confirm that the beta budget accommodates the desired models. Large reasoning limits can exceed the per-request cap even for short prompts.

## Spending methodology

The singleton settings row locks admissions, reconciliation and configuration changes. Every provider attempt reserves a conservative estimate plus the configured buffer. Input bounds include UTF-8 text, envelope overhead and configured image bounds. Output bounds use SDK caps, including Claude adaptive thinking and Gemini reasoning. Rates are copied to each call. Amounts are integer USD microdollars. UTC hour, day and month use admission time. The request cap includes all attempts under the same request ID. Each separate rerun has its own ID and still counts toward the other limits. Defaults are $2 hourly, $10 daily, $50 monthly and $0.05 per request with a 15% buffer. The separate daily account quota defaults to 1,000 requests. Existing five-second cooldown and guest limits still apply.

Exposure uses reconciled charges first, then token estimates, then the reserved amount. Failed calls, missing token counts, dropped processes and timeouts remain reserved within their original windows. Reconcile in API Usage & Costs with verified provider evidence. An unfinished call must be at least ten minutes old. Never assume that a cancelled request was free. Shutdown blocks admissions and attempts to abort running calls by polling every two seconds. A provider may still bill dispatched work. The internal ceiling depends on correctly configured rates and token bounds. It cannot guarantee provider invoice totals. Keep independent provider spending limits.

## Checklist

- [x] Private route and API, server allowlist, reauthentication, append-only audit, emergency pause, scoped caps, per-call ledger, reconciliation, verified rate entry, basic alerts, date ranges and CSV for usage.
- [x] New Stripe event reporting, transaction-date expenses, monthly allocation, user lookup, successful-request cohorts, campaign link generator, observed model latency, reward and usage ledger, idempotent manual adjustments.
- [ ] Complete financial reporting including fees, payouts, MRR, churn, recognized revenue, P&L, historical reconciliation, and currency conversion for financial records.
- [ ] Complete user management including account suspension and temporary Premium. Current user restrictions cover AI access only.
- [ ] Opt-in visitor and campaign tracking, product events, conversion funnel and acquisition analytics. Existing privacy settings do not authorize optional tracking.
- [ ] Scenario modelling, automatic circuit breakers, provider configuration beyond admission controls, advanced feature flags and abuse monitoring.
- [ ] Feedback workflow and notes, system health, configurable notifications and email digests. Feedback is currently read-only.
- [ ] Full credit lifecycle, expiration and outstanding paid-credit attribution. Ledger starts at installation, with no historical backfill.
- [ ] Remaining executive KPIs, customizable cards, drilldowns, charts, live activity, and full-table filtering and exports.
- [ ] End-to-end browser and multi-instance PostgreSQL verification, real sandbox deployment and provider invoice reconciliation. No production changes were made.
