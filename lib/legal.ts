export const BUSINESS_DETAILS = {
  brand: "Merune",
  publicWebsite: "https://askmerune.com",
  legalOperator: "Carter Wong",
  structure: "individual sole proprietor",
  jurisdiction: "Ontario, Canada",
  supportContact: "support@askmerune.com",
} as const;

export const COPYRIGHT = `© 2026 ${BUSINESS_DETAILS.legalOperator}. Merune is a product created and operated by ${BUSINESS_DETAILS.legalOperator}.`;
export const LEGAL_DRAFT_UPDATED = "December 26, 2026";
export const PURCHASE_POLICY_DATE = "December 26, 2026";

export const POLICY_VERSIONS = {
  terms: "2026-12-26.2",
  privacy: "draft-2026-12-26",
  refunds: "2026-12-26.2",
  cookies: "draft-2026-12-26",
} as const;

export type PolicyName = keyof typeof POLICY_VERSIONS;
export const CURRENT_TERMS_VERSION = POLICY_VERSIONS.terms;
export const CURRENT_PRIVACY_VERSION = POLICY_VERSIONS.privacy;

export function formatCad(cents: number): string {
  return `C$${(cents / 100).toFixed(2)} CAD`;
}
