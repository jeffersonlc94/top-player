import { db } from "../database/db";
import { useStore } from "../app/store";
import { sourceExpiration, supportsMetadata } from "./metadata";

let pending: Promise<void> | undefined;
export function refreshSourceExpirations() {
  if (pending) return pending;
  pending = update().finally(() => { pending = undefined; });
  return pending;
}
async function update() {
  const sources = await db.sources.toArray();
  for (const source of sources) {
    if (!source.enabled || !supportsMetadata(source) ||
        Date.now() - (source.expirationCheckedAt || 0) < 6 * 3600000) continue;
    try {
      const expiresAt = await sourceExpiration(source);
      await db.transaction("rw", db.sources, async () => {
        const current = await db.sources.get(source.id);
        if (current?.url === source.url && current.username === source.username &&
            current.password === source.password) {
          await db.sources.update(source.id, {
            ...(expiresAt === undefined ? {} : { expiresAt }),
            expirationCheckedAt: Date.now(),
          });
        }
      });
    } catch {
      // Keep the last confirmed expiry during a temporary provider failure.
    }
  }
  useStore.setState({ sources: await db.sources.toArray() });
}
