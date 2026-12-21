import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CURRENT_PRIVACY_VERSION, CURRENT_TERMS_VERSION } from "@/lib/legal";

export async function hasCurrentLegalAcceptance(adminClient: SupabaseClient, userId: string): Promise<boolean> {
  const result = await adminClient.from("legal_acceptances").select("id")
    .eq("user_id", userId).eq("terms_version", CURRENT_TERMS_VERSION)
    .eq("privacy_version", CURRENT_PRIVACY_VERSION).maybeSingle();
  if (result.error) throw new Error("LEGAL_ACCEPTANCE_STORAGE_UNAVAILABLE");
  return Boolean(result.data);
}
