export const BUSINESS_DETAILS = {
  brand: "Merune",
  publicWebsite: "https://www.askmerune.com",
  legalOperator: "[OWNER FULL LEGAL NAME]",
  structure: "individual sole proprietor",
  jurisdiction: "Ontario, Canada",
  mailingAddress: "[OWNER TO CONFIRM]",
  generalContact: "hello@askmerune.com",
  supportContact: "support@askmerune.com",
  privacyContact: "contact@askmerune.com",
  telephone: "[OWNER TO CONFIRM]",
  registrationStatus: "pending",
} as const;

export const LEGAL_DRAFT_UPDATED = "December 25, 2026";
export const PURCHASE_POLICY_DATE = "December 25, 2026";

export const POLICY_VERSIONS = {
  terms: "2026-12-25",
  privacy: "draft-2026-12-25",
  refunds: "2026-12-25",
  cookies: "draft-2026-12-20",
} as const;

export type PolicyName = keyof typeof POLICY_VERSIONS;
export const CURRENT_TERMS_VERSION = POLICY_VERSIONS.terms;
export const CURRENT_PRIVACY_VERSION = POLICY_VERSIONS.privacy;

export function isUnconfirmedBusinessDetail(value: string): boolean {
  return value.startsWith("[") && value.endsWith("]");
}

export function formatCad(cents: number): string {
  return `C$${(cents / 100).toFixed(2)} CAD`;
}
