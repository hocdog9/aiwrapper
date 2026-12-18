import "server-only";
import { createHash } from "node:crypto";
import { listTextModels } from "./providers";
import type { ProviderName } from "./model-pricing";

// Cache by credential digest so a rotated key never inherits another key's catalog.
export function createModelDiscovery(list = listTextModels, now = Date.now) {
  const cache = new Map<string, { models: string[]; expires: number }>();
  const pending = new Map<string, Promise<string[]>>();
  return async (provider: ProviderName, key: string, forceRefresh = false): Promise<string[]> => {
    const id = `${provider}:${createHash("sha256").update(key).digest("hex")}`;
    const previous = cache.get(id);
    if (!forceRefresh && previous && previous.expires > now()) return previous.models;
    const running = pending.get(id);
    if (running) return running;
    const request = (async () => {
      try {
        const models = await list(provider, key);
        if (!models.length) throw new Error("Empty provider catalog");
        cache.set(id, { models, expires: now() + 60 * 60 * 1000 });
        return models;
      } catch {
        if (previous) {
          cache.set(id, { ...previous, expires: now() + 60_000 });
          return previous.models;
        }
        throw new Error(`${provider} model discovery is unavailable.`);
      } finally { pending.delete(id); }
    })();
    pending.set(id, request);
    return request;
  };
}
export const discoverModels = createModelDiscovery();
