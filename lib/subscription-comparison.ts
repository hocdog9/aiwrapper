export const USD_TO_CAD_COMPARISON_RATE = 1.4378;
export const PROVIDER_EXCHANGE_RATE_AS_OF = "December 10, 2026";

export const roundCurrency = (value: number) => Math.round(value * 100) / 100;

export const PROVIDER_SUBSCRIPTIONS = [
  { name: "ChatGPT Plus", monthlyUsd: 20, url: "https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus" },
  { name: "Google AI Pro", monthlyUsd: 19.99, url: "https://one.google.com/about/google-ai-plans/" },
  { name: "Claude Pro", monthlyUsd: 20, url: "https://www.anthropic.com/news/claude-pro" },
];

export function providerSubscriptionsTotalCad(rate: number): number {
  return roundCurrency(PROVIDER_SUBSCRIPTIONS.reduce(
    (total, subscription) => total + subscription.monthlyUsd * rate,
    0,
  ));
}

export const PROVIDER_SUBSCRIPTIONS_TOTAL_CAD = providerSubscriptionsTotalCad(USD_TO_CAD_COMPARISON_RATE);

export const PROVIDER_PRICING_AS_OF = "November 29, 2026";
