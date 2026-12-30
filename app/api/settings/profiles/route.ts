import { NextRequest, NextResponse } from "next/server";
import { authenticatePermanentAccount, type AuthenticatedContext } from "@/lib/server/auth";
import type { ProviderName } from "@/lib/server/model-pricing";
import { normalizeModelPerspective } from "@/lib/model-perspective";

const PROVIDERS: ProviderName[] = ["GPT", "Gemini", "Claude"];

export function sanitizeProfileSettings(value: unknown) {
  const settings = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const safe: Record<string, unknown> = {
    consensusDropdownDefaultOpen: settings.consensusDropdownDefaultOpen === true,
    economyDefaultsApplied: settings.economyDefaultsApplied === true,
    smartRouting: settings.smartRouting === true,
  };
  for (const provider of PROVIDERS) {
    const rawProviderSettings = settings[provider];
    const providerSettings = rawProviderSettings && typeof rawProviderSettings === "object"
      ? rawProviderSettings as Record<string, unknown>
      : {};
    safe[provider] = {
      enabled: providerSettings.enabled !== false,
      manualModel: providerSettings.manualModel === true,
      model: typeof providerSettings.model === "string" ? providerSettings.model.slice(0, 160) : "",
      perspective: normalizeModelPerspective(providerSettings.perspective),
    };
  }
  return safe;
}

function uniqueNames<T extends { id: string; name: string }>(profiles: T[]): T[] {
  const seen = new Set<string>();
  return profiles.map((profile) => {
    const base = profile.name.trim() || "Profile";
    let name = base;
    let suffix = 2;
    while (seen.has(name.toLocaleLowerCase())) {
      name = `${base} (${suffix++})`;
    }
    seen.add(name.toLocaleLowerCase());
    return { ...profile, name };
  });
}

async function loadProfiles(context: AuthenticatedContext) {
  const { data, error } = await context.userClient.from("api_profiles")
    .select("id, name, settings").eq("user_id", context.user.id).order("created_at").order("id");
  if (error) return null;
  const profiles = (data ?? []).map((profile) => ({
    ...profile,
    settings: sanitizeProfileSettings(profile.settings),
  }));
  const current = profiles.find(profile => profile.name.trim().toLowerCase() === "settings") ?? profiles[0];
  return { profiles, current };
}

export async function GET(request: NextRequest) {
  const context = await authenticatePermanentAccount(request);
  if (!context) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  const records = await loadProfiles(context);
  if (!records) return NextResponse.json({ error: "Could not load profiles. Apply the profile database migration." }, { status: 500 });
  return NextResponse.json({ profiles: uniqueNames(records.profiles), current: records.current });
}

export async function PUT(request: NextRequest) {
  const context = await authenticatePermanentAccount(request);
  if (!context) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const id = typeof body.id === "string" ? body.id : "";
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 60) : "";
  if (!/^[0-9a-f-]{36}$/i.test(id) || !name) return NextResponse.json({ error: "A valid profile ID and name are required." }, { status: 400 });

  const records = await loadProfiles(context);
  if (!records) return NextResponse.json({ error: "Could not load saved settings." }, { status: 500 });
  const { current } = records;
  if (current && current.id !== id) {
    return NextResponse.json({ current }, { status: 409 });
  }

  const { data, error } = await context.userClient.from("api_profiles").upsert({
    id,
    user_id: context.user.id,
    name: current?.name ?? "Settings",
    settings: sanitizeProfileSettings(body.settings),
  }).select("id, name, settings").single();
  if (error?.code === "23505") {
    const saved = await loadProfiles(context);
    if (saved?.current) return NextResponse.json({ current: saved.current }, { status: 409 });
  }
  if (error) return NextResponse.json({ error: "Could not save profile." }, { status: 500 });
  return NextResponse.json({ profile: { ...data, settings: sanitizeProfileSettings(data.settings) } });
}

export async function DELETE(request: NextRequest) {
  const context = await authenticatePermanentAccount(request);
  if (!context) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const id = typeof body.id === "string" ? body.id : "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "A valid profile ID is required." }, { status: 400 });
  const { error } = await context.userClient.from("api_profiles").delete().eq("id", id).eq("user_id", context.user.id);
  if (error) return NextResponse.json({ error: "Could not delete profile." }, { status: 500 });
  return NextResponse.json({ deleted: true });
}
