export const yieldToUI = () =>
  new Promise<void>((resolve) => setTimeout(resolve, 0));

export function deferAutomaticCatalogRefresh(itemCount: number) {
  return itemCount > 30000 &&
    typeof window !== "undefined" &&
    Boolean((window as Window & { tizen?: unknown }).tizen);
}
export function timeSlice(ms = 8) {
  let start = performance.now();
  return async () => {
    if (performance.now() - start >= ms) {
      await yieldToUI();
      start = performance.now();
    }
  };
}
const measurements: Record<
  string,
  { count: number; totalMs: number; maxMs: number }
> = {};
export async function measured<T>(
  name: string,
  task: () => Promise<T>,
): Promise<T> {
  const start = performance.now();
  try {
    return await task();
  } finally {
    const ms = performance.now() - start;
    const row =
      measurements[name] ||
      (measurements[name] = { count: 0, totalMs: 0, maxMs: 0 });
    row.count++;
    row.totalMs += ms;
    row.maxMs = Math.max(row.maxMs, ms);
  }
}
export function performanceSummary() {
  return Object.fromEntries(
    Object.entries(measurements).map(([name, r]) => [
      name,
      {
        count: r.count,
        averageMs: Math.round(r.totalMs / r.count),
        maxMs: Math.round(r.maxMs),
      },
    ]),
  );
}
