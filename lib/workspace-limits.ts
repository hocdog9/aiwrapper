export const FREE_CHAT_LIMIT = 3;
export const FREE_PROJECT_LIMIT = 1;
export const PREMIUM_CHAT_LIMIT = 25;
export const PREMIUM_PROJECT_LIMIT = 5;
export const FREE_MODEL_LIMIT = 2;
export const PREMIUM_MODEL_LIMIT = 3;

export function modelLimit(premium: boolean) {
  return premium ? PREMIUM_MODEL_LIMIT : FREE_MODEL_LIMIT;
}

export const UNLIMITED_CHATS_ITEM_ID = "unlimited-chats";
export const UNLIMITED_PROJECTS_ITEM_ID = "unlimited-projects";
export const WORKSPACE_UPGRADE_PRICE = 50;

export function hasActivePremium(plan?: string, subscriptionStatus?: string) {
  return plan === "premium" && (subscriptionStatus === "active" || subscriptionStatus === "trialing");
}

export function getWorkspaceLimits(plan?: string, subscriptionStatus?: string, ownedItems: readonly string[] = []) {
  const premium = hasActivePremium(plan, subscriptionStatus);
  return {
    premium,
    chatLimit: premium && ownedItems.includes(UNLIMITED_CHATS_ITEM_ID) ? Infinity : premium ? PREMIUM_CHAT_LIMIT : FREE_CHAT_LIMIT,
    projectLimit: premium && ownedItems.includes(UNLIMITED_PROJECTS_ITEM_ID) ? Infinity : premium ? PREMIUM_PROJECT_LIMIT : FREE_PROJECT_LIMIT,
  };
}
