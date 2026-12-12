import { MODEL_PERSPECTIVE_ITEM_IDS, MODEL_PERSPECTIVE_LABELS, PURCHASABLE_MODEL_PERSPECTIVES } from "./model-perspective";
import { UNLIMITED_CHATS_ITEM_ID, UNLIMITED_PROJECTS_ITEM_ID, WORKSPACE_UPGRADE_PRICE } from "./workspace-limits";

export { UNLIMITED_CHATS_ITEM_ID, UNLIMITED_PROJECTS_ITEM_ID, WORKSPACE_UPGRADE_PRICE } from "./workspace-limits";

/** Cosmetic credits are separate from billing credits / chat request allowances. */
export type ShopWallet = { balance: number };
export type ShopCreditEvent = { source: "referral" | "weekly_activity" | "feedback" | "subscription"; amount: number; createdAt: string };
export const EMPTY_SHOP_WALLET: ShopWallet = { balance: 0 };
export type ShopItemState = "coming-soon" | "locked" | "available" | "owned";
export type ShopItem = {
  id: string; name: string; category: "Accent color" | "Text color" | "Loading animation" | "Chat style" | "Model mode" | "Workspace";
  price: number; preview: "lavender" | "mint" | "orbit" | "constellation" | "soft" | "minimal" | "customLoader" | "customAccent" | "customText" | "customMode";
  state: ShopItemState;
};
export const CUSTOM_LOADER_ITEM_ID = "custom-loader";
export const SHOP_ITEM_PRICE = 50;
export const CUSTOM_LOADER_PRICE = SHOP_ITEM_PRICE;
export const CUSTOM_ACCENT_ITEM_ID = "custom-accent";
export const CUSTOM_ACCENT_PRICE = SHOP_ITEM_PRICE;
export const CUSTOM_TEXT_ITEM_ID = "custom-text";
export const CUSTOM_TEXT_PRICE = SHOP_ITEM_PRICE;
export const CUSTOM_BACKGROUND_ITEM_ID = "custom-background";
export const CUSTOM_BACKGROUND_PRICE = SHOP_ITEM_PRICE;
export const CUSTOM_MODE_ITEM_ID = "custom-mode";
export const CUSTOM_MODE_PRICE = SHOP_ITEM_PRICE;
export const MODEL_MODE_PRICE = SHOP_ITEM_PRICE;
export const SUBSCRIPTION_MONTHLY_REWARD_CREDITS = 65;
export const SUBSCRIPTION_ANNUAL_REWARD_CREDITS = SUBSCRIPTION_MONTHLY_REWARD_CREDITS * 12;
// Only purchasable, implemented cosmetics belong in the live catalog.
export const SHOP_ITEMS: readonly ShopItem[] = [
  { id: CUSTOM_LOADER_ITEM_ID, name: "Custom loading icon", category: "Loading animation", price: CUSTOM_LOADER_PRICE, preview: "customLoader", state: "available" },
  { id: CUSTOM_ACCENT_ITEM_ID, name: "Custom accent color", category: "Accent color", price: CUSTOM_ACCENT_PRICE, preview: "customAccent", state: "available" },
  { id: CUSTOM_TEXT_ITEM_ID, name: "Custom text color", category: "Text color", price: CUSTOM_TEXT_PRICE, preview: "customText", state: "available" },
  { id: CUSTOM_BACKGROUND_ITEM_ID, name: "Custom background", category: "Chat style", price: CUSTOM_BACKGROUND_PRICE, preview: "soft", state: "available" },
  { id: CUSTOM_MODE_ITEM_ID, name: "Custom mode", category: "Model mode", price: CUSTOM_MODE_PRICE, preview: "customMode", state: "available" },
  ...PURCHASABLE_MODEL_PERSPECTIVES.map(mode => ({
    id: MODEL_PERSPECTIVE_ITEM_IDS[mode],
    name: MODEL_PERSPECTIVE_LABELS[mode],
    category: "Model mode" as const,
    price: MODEL_MODE_PRICE,
    preview: "customMode" as const,
    state: "available" as const,
  })),
  { id: UNLIMITED_CHATS_ITEM_ID, name: "Unlimited chats", category: "Workspace", price: WORKSPACE_UPGRADE_PRICE, preview: "minimal", state: "available" },
  { id: UNLIMITED_PROJECTS_ITEM_ID, name: "Unlimited projects", category: "Workspace", price: WORKSPACE_UPGRADE_PRICE, preview: "minimal", state: "available" },
];
export const SHOP_REWARDS = [
  { id: "invite", label: "Invite a friend", credits: 50, enabled: true },
  { id: "feedback", label: "Share your first feedback", credits: 50, enabled: true },
  { id: "weekly", label: "Use the app on three separate days in a week", credits: 10, enabled: true },
] as const;
export const INVITE_REWARD_CREDITS = SHOP_REWARDS.find(reward => reward.id === "invite")!.credits;
export const FEEDBACK_REWARD_CREDITS = SHOP_REWARDS.find(reward => reward.id === "feedback")!.credits;
export const WEEKLY_ACTIVITY_REWARD_CREDITS = SHOP_REWARDS.find(reward => reward.id === "weekly")!.credits;
export const SHOP_STATE_LABELS: Record<ShopItemState, string> = {
  "coming-soon": "Coming soon", locked: "Premium required", available: "Redeem", owned: "Owned",
};
