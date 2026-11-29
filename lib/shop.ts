/** Cosmetic credits are separate from billing credits / chat request allowances. */
export type ShopWallet = { balance: number };
export type ShopCreditEvent = { source: "referral" | "weekly_activity"; amount: number; createdAt: string };
export const EMPTY_SHOP_WALLET: ShopWallet = { balance: 0 };
export type ShopItemState = "coming-soon" | "locked" | "available" | "owned";
export type ShopItem = {
  id: string; name: string; category: "Accent color" | "Text color" | "Loading animation" | "Chat style";
  price: number; preview: "lavender" | "mint" | "orbit" | "constellation" | "soft" | "minimal" | "customLoader" | "customAccent" | "customText";
  state: ShopItemState;
};
export const CUSTOM_LOADER_ITEM_ID = "custom-loader";
export const CUSTOM_LOADER_PRICE = 300;
export const CUSTOM_ACCENT_ITEM_ID = "custom-accent";
export const CUSTOM_ACCENT_PRICE = 250;
export const CUSTOM_TEXT_ITEM_ID = "custom-text";
export const CUSTOM_TEXT_PRICE = 250;
// Catalog prices are illustrative. Reward amounts are centralized for earning flows.
export const SHOP_ITEMS: readonly ShopItem[] = [
  { id: "lavender", name: "Lavender", category: "Accent color", price: 100, preview: "lavender", state: "coming-soon" },
  { id: "mint", name: "Mint", category: "Accent color", price: 100, preview: "mint", state: "coming-soon" },
  { id: "orbit", name: "Orbit", category: "Loading animation", price: 200, preview: "orbit", state: "coming-soon" },
  { id: "constellation", name: "Constellation", category: "Loading animation", price: 200, preview: "constellation", state: "coming-soon" },
  { id: "soft", name: "Soft bubbles", category: "Chat style", price: 150, preview: "soft", state: "coming-soon" },
  { id: "minimal", name: "Clean lines", category: "Chat style", price: 150, preview: "minimal", state: "coming-soon" },
  { id: CUSTOM_LOADER_ITEM_ID, name: "Custom loading icon", category: "Loading animation", price: CUSTOM_LOADER_PRICE, preview: "customLoader", state: "available" },
  { id: CUSTOM_ACCENT_ITEM_ID, name: "Custom accent color", category: "Accent color", price: CUSTOM_ACCENT_PRICE, preview: "customAccent", state: "available" },
  { id: CUSTOM_TEXT_ITEM_ID, name: "Custom text color", category: "Text color", price: CUSTOM_TEXT_PRICE, preview: "customText", state: "available" },
];
export const SHOP_REWARDS = [
  { id: "invite", label: "Invite a friend", credits: 100, enabled: true },
  { id: "weekly", label: "Use the app on three separate days in a week", credits: 50, enabled: false },
] as const;
export const INVITE_REWARD_CREDITS = SHOP_REWARDS.find(reward => reward.id === "invite")!.credits;
export const SHOP_STATE_LABELS: Record<ShopItemState, string> = {
  "coming-soon": "Coming soon", locked: "Premium required", available: "Redeem", owned: "Owned",
};
