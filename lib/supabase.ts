import { createClient } from "@supabase/supabase-js";

// Capture the callback type before Supabase consumes the fragment and removes the tokens.
function isSignupCallback() {
  if (typeof window === "undefined") return false;
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  return fragment.get("type") === "signup" || fragment.has("error_code");
}

export const signupCallback = isSignupCallback();

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
);
