export const FREE_CHAT_LIMIT = 2;
export const FREE_PROJECT_LIMIT = 1;

export function hasUnlimitedWorkspace(plan?: string, subscriptionStatus?: string) {
  return plan === "premium" && (subscriptionStatus === "active" || subscriptionStatus === "trialing");
}
