const HISTORY_KEY = 'venrate-rate-history-v1';
export const DAY_MS = 24 * 60 * 60 * 1000;
/** Rolling retention for on-device observations (daily history shows 15 days). */
export const HISTORY_RETENTION_MS = 15 * DAY_MS;

export interface RateObservation {
  id: 'bcvUsd' | 'bcvEur' | 'binanceP2p';
  checkedAt: number;
  price: number;
  source: string;
}

function isObservation(value: unknown): value is RateObservation {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<RateObservation>;
  return (item.id === 'bcvUsd' || item.id === 'bcvEur' || item.id === 'binanceP2p')
    && typeof item.checkedAt === 'number' && Number.isFinite(item.checkedAt)
    && typeof item.price === 'number' && Number.isFinite(item.price) && item.price > 0
    && typeof item.source === 'string' && item.source.length > 0;
}

export function loadRateHistory(): RateObservation[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]');
    return Array.isArray(data) ? data.filter(isObservation) : [];
  } catch {
    return [];
  }
}

export function recordRateHistory(current: RateObservation[], observations: RateObservation[], now: number): RateObservation[] {
  const unique = new Map<string, RateObservation>();
  for (const item of [...current, ...observations]) {
    if (item.checkedAt >= now - HISTORY_RETENTION_MS && item.checkedAt <= now) {
      unique.set(`${item.id}:${item.checkedAt}`, item);
    }
  }
  return [...unique.values()].sort((a, b) => a.checkedAt - b.checkedAt);
}

export function saveRateHistory(history: RateObservation[]) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  } catch {
    // The current session can still display observations when storage is unavailable.
  }
}
