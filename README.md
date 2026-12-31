# Merune

Compare AI answers in one place.

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

Edit the chat interface in `app/Merune.tsx`. The dynamic route entry point is `app/page.tsx`.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Free and Premium setup

Visitors start chatting without signup using a persistent Supabase anonymous session stored in their browser. An email account is only required for Premium or cross-device access. Free and Premium have separate daily and monthly budgets based on model costs, including synthesis. One successful provider response is enough. Single-provider answers are shown directly without a consensus score or synthesis call; requests are refunded if any provider or synthesis call fails. A retry of the same incomplete question also costs no credit. Users never configure API keys or billing modes.

1. Copy `.env.example` to `.env.local`. Configure the public Supabase URL and publishable key, and server-only `SUPABASE_SERVICE_ROLE_KEY`.
2. Set server-only `OPENAI_API_KEY`, `GEMINI_API_KEY`, and `ANTHROPIC_API_KEY`, and configure available model IDs. Default selections use GPT and Gemini. Keys are never sent to the browser.
3. Run `supabase/schema.sql`, `supabase/managed_billing_byok_migration.sql`, then `supabase/free_premium_migration.sql` in the Supabase SQL Editor. If the first two were already applied, only run the third. The earlier migration is historical; the final migration disables BYOK and adds Premium.
4. Run `npm install`, `npm run check`, `npm test`, and `npm run build`.
5. Set the same environment variables in Vercel before deploying. SQL migrations are applied separately from deployment.

### Legal acceptance and policy drafts

Run `supabase/legal_acceptance_migration.sql` before deploying the legal-policy release. The app records the exact Terms and Privacy versions accepted by each signed-in or anonymous user and blocks chat and checkout until the current Terms are accepted. Changing `CURRENT_TERMS_VERSION` in `lib/legal.ts` requires a new migration-compatible release and renewed acceptance. Policy operator and contact placeholders in `lib/legal.ts` must be replaced and reviewed before publication.

### Premium subscriptions

Create a monthly (CA$6.90) recurring Premium price in Stripe. Set `BILLING_PREMIUM_MONTHLY_PRICE_ID`, `BILLING_SECRET_KEY`, `BILLING_WEBHOOK_SECRET`, and `APP_URL`. Configure the Stripe customer portal and a webhook to `/api/billing/webhook` for `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed`, `invoice.paid`, and `checkout.session.async_payment_succeeded`.

Vercel Production requires live Stripe credentials and prices with `APP_URL=https://www.askmerune.com`. Use test credentials, test prices and the local or preview origin elsewhere. Check that Supabase has the legal acceptance, annual billing and purchase acceptance migrations. Look for `checkout_received`, `checkout_price_validated`, `checkout_session_created` and `checkout_failed` in the function logs. The request ID connects each step.

Stripe checkout displays the configured price before payment. Webhooks grant Premium access; a checkout redirect alone does not. Paid allowances reset through subscription events, while Free allowances reset on the next request after the period ends. Cancellation returns the account to Free. Premium upgrades are unavailable until Stripe is configured; Free chat works independently.

### Models and usage

`plan_catalog.allowed_models` maps provider names (`GPT`, `Gemini`, `Claude`) to model-ID arrays. Empty arrays fall back to comma-separated `OPENAI_ALLOWED_MODELS`, `GEMINI_ALLOWED_MODELS`, and `ANTHROPIC_ALLOWED_MODELS` when configured; otherwise they use the server default plus built-in alternatives. Explicit non-empty plan lists take priority. The same allowlist is enforced when sending requests. Users choose one model per provider and one or more providers. `MIN_SUCCESSFUL_PROVIDERS` is no longer used. Optional `MODEL_PRICING_JSON` configures token cost estimates; without rates, usage is recorded but cost is unavailable.

Claude answer requests use Anthropic's five-minute automatic prompt cache over the stable system instructions and growing conversation. Synthesis calls remain uncached because their prompts are not reused. Claude only creates a cache entry after the selected model's minimum prompt length is reached. Cache reads are recorded in `cached_input_tokens`; `MODEL_PRICING_JSON` entries for Claude should provide both `cachedInputMicrosPerMillion` and `cacheWriteInputMicrosPerMillion` to estimate cached request costs.

Keep `.env.local` and server credentials out of Git. The historical encrypted-key helpers and tables are unused by the application; `BYOK_ENCRYPTION_KEY` is no longer required.

### Row level security

Run `supabase/row_level_security_migration.sql` after the guest access control, billing top-up and model retry migrations. It limits browser roles to their own workspace and eligible records, plus active plans. Raw request responses are server-only. Keep `private` out of the exposed schemas. Check the resulting grants and policies in the target project before launch. [Supabase RLS guide](https://supabase.com/docs/guides/database/postgres/row-level-security)

### Guest access (no signup)

1. In Supabase Authentication settings, enable **Anonymous Sign-Ins**. Supabase creates an internal anonymous identity without asking the visitor for email or password. [Supabase guide](https://supabase.com/docs/guides/auth/auth-anonymous).
2. Run `supabase/guest_access_migration.sql` after `free_premium_migration.sql`.
3. Generate `GUEST_LIMIT_SECRET` with `openssl rand -hex 32` and set the same value locally and in Vercel. Keep it server-only and stable; changing it resets network identities.
4. After the projects and shop migrations, run `supabase/guest_access_control_migration.sql`. Keep `private` outside the Data API exposed schemas. Guests can access their own chats and projects. Saved settings and reward records require a permanent account. See the [Supabase access-control guide](https://supabase.com/docs/guides/auth/auth-anonymous/access-control).
5. Create a managed [Cloudflare Turnstile widget](https://developers.cloudflare.com/turnstile/get-started/) for the exact production hostnames. Set its public site key as `NEXT_PUBLIC_TURNSTILE_SITE_KEY` in Vercel and redeploy. Use a test widget for local development. The browser loads the challenge on new guest sessions and email sign-in or signup, then sends a fresh token to Supabase. Existing sessions bypass the challenge.
6. After verifying the deployed widget, enable [CAPTCHA protection](https://supabase.com/docs/guides/auth/auth-captcha) in Supabase Auth, select Turnstile and enter the matching secret there only. Supabase validates the token. Without a site key the client skips the challenge, so enabling CAPTCHA first blocks new sign-ins.
7. Verify a new guest in a private window, retry after a blocked challenge, and test email sign-in and signup. Guests can use the composer after accepting the current terms. Model and display settings reset on reload. Browser storage preserves the guest identity linked to the database-enforced Free budget. Clearing browser data loses access to guest chats.

The app verifies these dependencies through `/api/guest/status` before marking a guest session ready. In Vercel, `SUPABASE_SERVICE_ROLE_KEY` and `GUEST_LIMIT_SECRET` must be Production variables, while `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` must point to the same Supabase project where Anonymous Sign-Ins and `guest_access_migration.sql` are enabled.

Additional guest limits are atomic in Postgres: 5 attempts per network per minute, 30 per network per UTC calendar month, and 100 total guest attempts per UTC day for this proof of concept. These protective limits count attempts, including failed or repeated requests; the normal plan allowance still refunds failures. Adjust the constants in `guest_access_migration.sql` deliberately as traffic grows. Shared Wi-Fi can hit a shared limit. IPv6 addresses are grouped by /64. Network identifiers are HMAC hashes; raw IP addresses are not stored in the limiter.

Production network identification trusts Vercel's `x-vercel-forwarded-for` header. Local development uses one shared localhost bucket. Other production hosts fail closed until a trusted proxy integration is implemented. Missing limiter configuration or database errors also fail closed for guests. Signed-in permanent accounts retain their normal plan limits.

Supabase's anonymous signup rate limits still apply. Guest identities consume Auth storage and Supabase does not automatically delete them. Agree on a retention period and deletion notice before scheduling cleanup because deleting a guest can cascade to their chats and projects. These controls do not establish one allowance per real person.

### Choosing another model

Use **Models** beside Send to select providers for the next message. Specific model versions remain in **Settings → Models**. Changing providers, versions, or profiles does not send a request or modify an existing answer. Choices persist with the current profile, including guest profiles. To intentionally repeat the latest question, use **Rerun with selected models** below its answer; the cost depends on the models and tokens used. Model availability, quotas, and outages still depend on the provider account.

Built-in alternatives include GPT-4.1 Mini, Gemini 3.7 Flash and 3.5 Flash-Lite, and Claude Haiku 4.5 alongside the configured defaults. Review provider support when changing the catalog: [OpenAI](https://developers.openai.com/api/docs/models/gpt-4.1-mini), [Google](https://firebase.google.com/docs/ai-logic/models), [Anthropic](https://platform.claude.com/docs/en/models/haiku-4-5/overview). Configure explicit per-plan lists or server model-list variables to control which models your app funds. No SQL migration is needed for plans with empty model lists.

### Automatic model retries and credits

Run `supabase/model_retry_migration.sql` before deploying retry support. It adds server-only reservation/finalization functions and disables the older client-callable credit functions. All deployments using this database must use the updated app after applying it.

Run `supabase/request_cooldown_migration.sql` after `annual_billing_migration.sql` to enforce one chat request per user every five seconds. The database applies the cooldown atomically to signed-in and anonymous guest users. Queued prompts wait for the cooldown instead of failing.

An incomplete response (including a partial provider or synthesis failure) is refunded. Explicitly choosing **Rerun with selected models** resends the same conversation input; the server verifies its fingerprint, owner, and incomplete parent before allowing a zero-credit retry. A parent attempt can only be retried once, atomically; if that retry also fails, its new attempt can be retried. Explicit reruns of successful answers use the normal allowance. Changing a model selection alone uses no allowance. New questions always use the normal allowance. Guest attempt, rate, and concurrency limits still apply.

The response is replaced in place and the allowance shown comes from the finalized server ledger. Old responses from before this migration lack retry fingerprints and are not retroactively eligible for free retries. Apply and exercise the migration in Supabase to verify database behavior; local unit tests do not run the hosted database.

### Answer agreement

New responses compare conclusions and reasoning semantically rather than scoring word overlap. Multiple-choice results lead with counted selections (for example, “3 of 3 models chose A”), with each responding provider's selection and supporting excerpt. Unclear selections are reported separately; failed providers are not counted as votes. Open-ended comparisons show specific conflicting claims and the providers taking each position. Complementary details and differences in explanation appear separately from conflicts.

The existing synthesis call now returns a structured comparison. The server validates provider attribution, vote coverage, and source excerpts (ignoring emphasis formatting and whitespace) before displaying it. This checks evidence provenance, not the truth of the claims or the correctness of the AI's interpretation. Agreement is not a confidence percentage. When a usable answer has missing comparison details, the server makes one targeted repair attempt and revalidates the evidence. It tries another full comparison only when the answer is unusable. If no structured answer can be read, a plain-language synthesis is attempted. Individual answers stay in expandable details; they are never pasted together as the main answer. If all synthesis attempts fail, an explicit unavailable message replaces the summary. Existing error/refund handling applies. Historical chats retain their answers but no longer display the old overlap-based scores. Apply `supabase/founder_usage_metrics_migration.sql` after founder controls to report cache writes and compare usage across periods.

### File attachments

Chat and project uploads require active Premium. Apply `supabase/premium_uploads_migration.sql` after the workspace reward limits migration to enforce this on direct Supabase writes. Free accounts can still read previous chats and remove shared files. New questions on Free use text only.

Use **Attach files**, drop files onto the composer, or paste images/files from the clipboard. Supported formats are Excel (XLSX/XLS), Word (DOCX), PowerPoint (PPTX), PDF, PNG, JPEG, WebP, GIF, and text files (TXT, Markdown, CSV, JSON, logs, XML, YAML, and common source-code formats). Image previews and text-file chips can be removed before sending. Up to four images/PDF pages totaling 3 MB after rendering and four text/Office documents are supported. PDFs up to 50 MB and 500 pages are supported. Short PDFs fitting the available four-page/image budget are rendered locally, including scans. Larger PDFs are stored as page-numbered text references and searched for relevant excerpts on each question. Textbooks with predominantly scanned/image-only pages require OCR first. Text references do not include diagrams or other visuals. Password-protected PDFs must be unlocked first. PDF.js worker, font, and decoder assets are generated locally by the predev/prebuild scripts. Text-file contents are included in the message and its saved chat history; the combined message and text-file contents must fit the 100,000-character message limit. Oversized text is rejected rather than truncated. Office files up to 10 MB are parsed locally in a worker. Worksheet names, values, document text, and slide order are preserved. Formulas are not recalculated. Embedded images/charts and full visual layouts are not extracted; export to PDF when these matter. Legacy DOC/PPT files must be saved as DOCX/PPTX. The same combined 100,000-character text budget applies to Office uploads, with an explicit error rather than silent truncation. Attachments are read in the browser and submitted with the chat, without a separate file-storage service.

PDF pages and image attachments remain available to follow-up questions in the same chat. Requests collect saved user attachments before trimming the recent text history, so pages remain available after the original upload scrolls out of context and after reloading a saved conversation. References include filenames/page labels where available. Rendered attachments still have a limit of four distinct pages/images totaling 3 MB across the chat; larger text-based PDFs use text references instead. This persistence applies to image/PDF attachments, not extracted Office/text documents beyond the rolling text window.

Textbook references retain up to 500 pages per PDF and 2 million extracted characters across a chat. Follow-ups search stored page text independently of the rolling message history, selecting up to 16 pages and 80,000 characters per request. Explicit references such as “PDF page 500” or “pages 20–25” are prioritized. Broad summaries use representative excerpts, not a full-book read; request chapter/page ranges for detailed work. Page numbers refer to PDF file positions, which may differ from printed numbering. The original PDF binary is not stored. If a textbook exceeds browser cache capacity, the app still attempts Supabase chat-history sync; check for sync errors before closing the chat.

### Project workspaces

Before deploying, apply `supabase/workspace_downgrade_migration.sql` after the workspace reward limits, guest access control and Premium upload migrations. The chat and usage APIs require its `workspace_status` RPC. On downgrade, the database keeps the oldest project with chats first, then prioritizes pinned and recently updated chats across accessible projects and personal chats. Excess rows remain saved and locked until capacity becomes available. Purchased performance upgrades require active Premium to use.

Run `supabase/projects_migration.sql` in the Supabase SQL Editor after the chat-history migration, then deploy. The migration adds owner-protected projects, shared file storage, and optional project membership on chats. Personal chats remain separate. The sidebar offers **New project**, a workspace selector, **Upload shared files**, rename, file removal, and **Move current chat to**. New chats inherit the selected project. Composer uploads remain private to their chat; upload via the project panel to share a file across chats. Existing attachment and reference-text limits apply to the combined project/chat context.

Run `supabase/free_workspace_limits_migration.sql`, then `supabase/workspace_reward_limits_migration.sql` after the annual billing and subscription rewards migrations. Free accounts can store 3 chats and 1 project. Active Premium accounts can store 25 chats and 5 projects. Premium members can redeem separate 50-credit **Unlimited chats** and **Unlimited projects** rewards. Ownership persists after cancellation, but each unlimited entitlement is active only while Premium is active. Limits are enforced by serialized database triggers; the UI checks are only early feedback.

Project files are synced to Supabase without consuming model requests. Only files—not sibling chat messages—are added to each question's context. Removing a shared file affects future requests but does not erase existing answers. Moving a chat preserves its own messages and uploads. Free retry validation still binds the exact submitted context: if project files changed since an incomplete attempt, its prior retry token may no longer match. Project schema policies require the same authenticated owner for chats and projects. Hosted migration/RLS behavior must be verified after applying the SQL; local tests cover context composition and isolation.

### One-time usage top-ups

Apply `supabase/usage_budget_migration.sql` after founder controls, annual billing, purchase acceptance and workspace migrations. Deploy the app with this migration. Founder Dashboard → Settings has independent daily and monthly account budgets in USD. Review the initial values before rollout. Free (including guests) starts at US$0.03/day and US$0.10/month. Premium starts at US$0.25/day and US$2/month. Daily budgets reset at midnight UTC. Monthly budgets follow the account's usage period.

Each provider call reserves its upper cost estimate, including the safety buffer. Settlement uses reported input, output and cached tokens. Missing usage keeps the reservation until reconciliation. Failed and incomplete answers and eligible retries are exempt from account usage, while all provider costs remain in the founder spending ledger. Guest, cooldown and provider safeguards still apply.

When a call exceeds the remaining budget, users can wait, reduce the size of the question, or buy US$1 of extra model usage for **C$3 once**. It covers costs above either limit and expires at the end of the usage month in which payment is applied. Guests must sign in before checkout. Existing request packs keep their expiry and original units.

Existing Stripe secret/webhook keys and `APP_URL` are reused; no new Stripe Price ID is needed (Checkout uses server-defined CAD price data). Card payments are fulfilled by the signed `checkout.session.completed` webhook; the handler also supports `checkout.session.async_payment_succeeded`. The database deduplicates by Checkout Session ID, so webhook retries cannot grant usage twice. Subscription updates do not overwrite top-ups.

Verify in Stripe sandbox: exhaust a test account, complete the C$3 card checkout, wait for webhook delivery, then send a message. Replay the webhook and verify no second grant. Confirm the grant expires when the billing period ends. SQL execution and end-to-end payment verification require the configured Supabase/Stripe environment.


### Monthly Premium billing

Run `supabase/annual_billing_migration.sql` **after** `billing_topups_migration.sql` and before deploying this version. The billing period also determines the monthly API budget for existing annual subscribers. Monthly windows are anchored to the subscription start, with month-end/leap-year handling; reads and requests refresh expired windows without a scheduled job. Top-ups expire at the usage-month boundary. Payment periods are stored separately and inactive or expired paid subscriptions remain blocked.

Configured sandbox price (verified):
- `BILLING_PREMIUM_MONTHLY_PRICE_ID=price_1UeEL8GZBGrNJ51pysmDxGoi` — CA$6.90/month.

Use the sandbox price only in test environments. Live payment collection needs corresponding **live** Price IDs, a live secret key and live webhook signing secret. Existing subscriptions are not automatically repriced. The setup scripts verify and reuse the supplied sandbox price instead of recreating the retired CA$9.99 price. The Stripe portal continues supporting payment details, invoices and cancellation; switching existing subscriptions between billing intervals is not enabled by these scripts.


### Automatic model catalogs

The model menu refreshes from each provider's Models API on sign-in and requests a fresh, account-scoped catalog whenever a model picker opens. Server instances otherwise cache successful catalogs for one hour and reuse the last good catalog during temporary outages (retrying after one minute). Cold-start outages use the configured fallback catalog. Explicit plan `allowed_models` and `OPENAI_ALLOWED_MODELS` / `GEMINI_ALLOWED_MODELS` / `ANTHROPIC_ALLOWED_MODELS` remain operator restrictions; remove those overrides to enable discovery for that provider. Only general text-generation candidates are shown, excluding audio, image generation and specialized endpoints. A listed model can still fail because of transient capacity, quota, regional access, or provider-side account eligibility; Merune handles that as a partial provider failure and lets the user rerun with another model rather than issuing paid availability probes.

Defaults choose the lowest estimated standard text-token cost among available models with verified prices in `lib/model-defaults.ts` (equal input/output weighting). Provider listing APIs do not supply prices: newly released models appear automatically, but their prices must be added before they can displace a known cheaper default. Actual costs depend on token mix, reasoning and context length. Manual selections persist; changing models only affects the next send. No database migration is required.

### Rewards shop

Settings → Rewards includes referral earning, earnings analytics, performance upgrades, eight defined response modes, and one named custom response mode. Visual customization is standard for all users: Settings includes the custom loading icon, accent color, text color, Clean mode, and custom background without a credit purchase. Standard model mode is free; Optimist, Pessimist, Skeptic, Pragmatist, Strategist, Stakeholder advocate, Contrarian, Decision analyst, Concise, Detailed, and Custom mode are individual performance rewards. Backgrounds can use a solid color or an uploaded PNG, JPG, or GIF up to 2 MB and 4096 × 4096 pixels. Apply (or rerun) `supabase/shop_credits_migration.sql`, then run `supabase/feedback_migration.sql`, `supabase/subscription_rewards_migration.sql`, `supabase/workspace_reward_limits_migration.sql`, `supabase/reward_credit_rebalance_migration.sql`, `supabase/weekly_activity_reward_migration.sql`, and `supabase/concise_detailed_modes_migration.sql` in the Supabase SQL editor before deploying these features. Reward credits use a separate `shop_wallets` table, separate from the model usage budget. Current performance upgrades cost 50 credits each. Invite and first-feedback rewards grant 50 credits. A signed-in account can earn 10 credits each Monday–Sunday week by completing successful questions on three distinct UTC dates; opening Rewards checks progress and atomically grants at most one reward for that week. Monthly Premium earns 65 credits after each paid monthly invoice; existing annual subscribers earn the equivalent 780 credits after each paid annual invoice. Stripe invoice IDs make subscription grants idempotent. Performance upgrades require active Premium for redemption and use. Ownership persists between subscriptions. Mode ownership and custom mode instructions are verified server-side before usage is reserved. Clients retain read-only wallet access; referral awards, subscription grants, redemption, ownership, and preference changes are server-authoritative.

`lib/shop.ts` centralizes performance item IDs, names, categories, prices, previews, and reward amounts. Wallet balances and purchases use Supabase after the migrations are applied. The Rewards shop uses the current Premium subscription state, and `app/components/Shop.tsx` renders its keyboard-accessible Shop and Earn views. Settings remain mounted when switching tabs, preserving unsaved fields.
