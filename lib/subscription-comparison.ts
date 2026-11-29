export const PROVIDER_SUBSCRIPTIONS = [
  { name: "ChatGPT Plus", monthlyUsd: 20, url: "https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus" },
  { name: "Google AI Pro", monthlyUsd: 19.99, url: "https://one.google.com/about/google-ai-plans/" },
  { name: "Claude Pro", monthlyUsd: 20, url: "https://www.anthropic.com/news/claude-pro" },
] as const;

export const PROVIDER_SUBSCRIPTIONS_TOTAL_USD = Math.round(PROVIDER_SUBSCRIPTIONS.reduce(
  (total, subscription) => total + subscription.monthlyUsd,
  0,
) * 100) / 100;

export const PROVIDER_PRICING_AS_OF = "November 29, 2026";
