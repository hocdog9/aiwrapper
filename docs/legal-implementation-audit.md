# Merune legal implementation audit

Audit date: 2026-12-20. This document records repository evidence. Dashboard and contract settings remain owner-confirmation items.

## AI processing

- `lib/server/providers.ts` sends prompts and relevant context to OpenAI Responses, Google Gemini Generate Content, and Anthropic Messages when the user enables those providers.
- Images are sent as provider-supported image inputs. Office, text, and large PDF content is extracted in the browser and included as prompt or project context. Rendered PDF pages are sent as images.
- `lib/server/consensus-request.ts` calls each selected provider independently. With multiple successful answers, one of the successful selected providers may receive the conversation and all successful provider answers to synthesize or review the comparison. There is no separate fixed synthesis vendor.
- Smart Routing changes the model version inside each selected provider. It does not add an unselected provider. Provider fallback is limited to synthesis attempts among providers that already returned an answer.
- OpenAI, Gemini, and Claude account-level data controls, billing tiers, contracts, regions, and retention are not represented in source and must be confirmed in their production dashboards.

## Storage and deletion

- Supabase Auth stores signed-in and anonymous users. The browser Supabase client uses its default persistent session storage.
- Supabase PostgreSQL stores chats, projects and extracted project-file content, request/response records, usage events, billing state, top-ups, public shares, feedback, referrals, rewards, legal acceptance, and preferences.
- Chat and project delete actions remove active records. Foreign keys generally cascade account deletion, but the app does not implement a complete self-service account deletion flow.
- Public answer cards are disabled with `revoked_at`; recipients or search engines may retain copies.
- Browser local storage uses `consensus-ai-theme`, `merune-sidebar-collapsed`, `consensus-ai-chat-history`, and `merune-referral-code`. Legacy settings/profile keys are removed. No app use of `sessionStorage` or `document.cookie` was found.
- Guest protection stores an HMAC-SHA256 network hash, not the raw address, in `guest_rate_limits`. Vercel and other infrastructure can still process raw IP addresses in request logs.
- No automatic guest-account, chat, project, feedback, referral, reward, or usage-event retention job was found.
- Supabase backup plan/region and Vercel log plan/drains require owner confirmation. Provider-side deletion and retention remain provider- and account-specific.

## Billing and entitlements

- `lib/billing-plans.ts` is the subscription price expectation: C$6.90 monthly. Checkout verifies the configured Stripe Price is active, CAD, exact amount, and correct interval.
- Stripe hosted Checkout and Billing Portal handle payment and cancellation. Signed webhooks update subscription and top-up entitlements.
- Premium includes 500 requests per usage month. Free includes 10. One complete application response uses one request regardless of provider count.
- A provider or synthesis error marks the attempt incomplete and refunds its application request. An eligible retry of an incomplete attempt is zero-cost; a rerun of a successful answer is a new request.
- `lib/billing-topup.ts` defines C$4.20 for 100 requests. `supabase/billing_topups_migration.sql` expires top-ups at the current usage-period end. This conflicts with the requested non-expiring policy.
- Stripe tax settings, live prices, portal behavior, current subscriptions, dispute handling, and refund operations require live account confirmation.

## Other processors and tracking

- Supabase: authentication and database.
- Stripe: hosted checkout, recurring billing, portal, invoices, and payment webhooks.
- Vercel: hosting, functions, delivery, and logs.
- No advertising, behavioral analytics, email-marketing, error-monitoring, or optional tracking SDK was found in `package.json` or initialized source. A cookie-consent banner is not rendered because there is no optional category to consent to.
- Feedback contact permission is separate, optional, and scoped to the submitted feedback. No general marketing consent exists because no marketing flow exists.

## Production confirmations required

1. The owner identified Carter Wong as the sole proprietor in Ontario, Canada. General inquiries use `hello@askmerune.com`, support and billing use `support@askmerune.com`, and privacy and legal requests use `contact@askmerune.com`. Confirm business name registration requirements, supplier disclosures at checkout and policy effective dates with counsel.
2. Supabase region, plan, backup/PITR settings, anonymous-user cleanup, auth token settings, and access controls.
3. Vercel plan, runtime/build log retention, tracing, log drains, and production collaborators.
4. OpenAI retention-control/opt-in state; Gemini paid or unpaid service status; Anthropic API retention/ZDR settings; provider agreements and processing regions.
5. Stripe live price IDs, tax settings, portal cancellation effective date, refund permissions, dispute workflow, and record-retention policy.
6. Accounting and legal retention schedules, support response ownership, deletion/export workflow, and business-transfer safeguards.
