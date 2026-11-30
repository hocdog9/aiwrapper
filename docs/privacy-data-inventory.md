# Merune privacy and storage inventory

Audited November 30, 2026. Re-audit whenever a provider, SDK, analytics tool, or storage key is added.

| System | Data | Purpose | Runs |
| --- | --- | --- | --- |
| Supabase Auth | Anonymous or account user ID, email, session/refresh data; password handled by Supabase | Guest access, sign-in, authorization | On app initialization and authentication actions |
| Supabase database | Chats, prompts and responses, extracted project-file content, settings, projects, plan/billing state, usage, streaks, rewards, referrals | Persist and sync product features | On save/load and relevant actions |
| Public answer cards | Question, consolidated answer, response count/status, votes, and comparison breakdown; no account identity, raw provider answers, files, or project context | User-initiated sharing through an unlisted public link | Only after preview and explicit publication; available until disabled |
| Product feedback | Account ID, category, message, time, and optional contact permission | Review requested improvements and product problems | Only after a signed-in user submits the Rewards feedback form |
| OpenAI / Google Gemini / Anthropic | Prompt, selected conversation context, relevant extracted file text or images, model settings | Generate selected model answers and synthesis | Only when a user sends or reruns a request with that provider selected |
| Stripe | Email, customer/subscription IDs, transaction details; card data is collected by Stripe | Checkout, renewals, top-ups, subscription portal | Only after an explicit billing action and during billing webhooks |
| Vercel / network infrastructure | IP address, user agent, route, timestamps, errors and other request metadata | Hosting, security, logs, troubleshooting | When requests reach the deployed app |
| Guest protection | HMAC of an IP network prefix; raw address is not stored by this app path | Enforce guest abuse limits | On guest chat requests |
| Browser local storage | `consensus-ai-theme`, `consensus-ai-chat-history`, `merune-referral-code`, plus Supabase auth storage | Appearance, local chat restoration, referral attribution, session persistence | On app/session initialization and when those values change |
| Browser parsers | PDF.js, SheetJS, JSZip, XML parsing | Extract user-selected files locally before relevant content is submitted | Only when a user attaches a supported file |

No Google Analytics, advertising pixel, PostHog, Segment, Mixpanel, Hotjar, Clarity, or marketing SDK was found in application dependencies or source. No optional-tracking consent banner is rendered because there is currently no optional tracking to authorize. If that changes, optional code must be gated before initialization.

## Owner decisions required

- Legal operator name, business address, privacy/support email, and jurisdiction.
- Age eligibility and process for access, correction, export, and deletion requests.
- Retention periods for accounts, chats, project files, usage, billing, referrals, security hashes, and infrastructure logs.
- Confirmed data-processing regions and contractual terms for each provider.
- Refund window and eligibility, especially unused top-ups.
- Tax/fee disclosures and final consumer cancellation language.
- Production verification of cookies or headers added by Supabase, Stripe, Vercel, or a proxy.
