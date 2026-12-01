import { SUBSCRIPTION_ANNUAL_REWARD_CREDITS, SUBSCRIPTION_MONTHLY_REWARD_CREDITS } from "./shop";

export type SubscriptionRewardInterval = "month" | "year";

export function subscriptionRewardCredits(interval: SubscriptionRewardInterval): number {
  return interval === "month" ? SUBSCRIPTION_MONTHLY_REWARD_CREDITS : SUBSCRIPTION_ANNUAL_REWARD_CREDITS;
}
