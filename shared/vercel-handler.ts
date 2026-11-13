import type { VercelRequest, VercelResponse } from '@vercel/node';
import { waitUntil } from '@vercel/functions';
import {
  fetchRates,
  serializeRates,
  type PrevRates,
  type RatesResponse,
} from './rates';

const CACHE_TTL = 300000; // 5 minutes cache (rates don't change frequently)

// Module-scope cache: persists while the lambda instance stays warm.
// Each warm instance keeps its own copy (acceptable for this use case).
let cache: {
  mainData: PrevRates['main'];
  bcvData: PrevRates['bcv'];
  timestamp: number;
  json: string;
  isFallback: boolean;
} | null = null;

let isFetchingRates = false;

// Fetch fresh rates, compare against the current cache for real % changes,
// and persist the result into the module-scope cache.
async function refreshRates() {
  if (isFetchingRates) return;
  isFetchingRates = true;
  try {
    const data: RatesResponse = await fetchRates({
      main: cache?.mainData,
      bcv: cache?.bcvData,
    });
    cache = {
      mainData: data.main,
      bcvData: data.bcv,
      timestamp: Date.now(),
      json: serializeRates(data.main, data.bcv, data.isFallback),
      isFallback: data.isFallback,
    };
    return data;
  } finally {
    isFetchingRates = false;
  }
}

// Resolve the pre-serialized rates payload for a GET/HEAD hit.
// 1. Fresh cache -> instant. 2. Expired but present -> stale + refresh
//    (cron hits refresh synchronously). 3. Cold start -> sync fetch.
async function resolveJson(req: VercelRequest): Promise<{ json: string; isFallback: boolean; stale?: boolean }> {
  const now = Date.now();

  // 1. Fresh cache (pre-serialized, no JSON.stringify per request)
  if (cache && now - cache.timestamp < CACHE_TTL) {
    return { json: cache.json, isFallback: cache.isFallback };
  }

  // 2. Expired but present. Cron invocations (x-vercel-cron) keep this warm
  //    instance's cache hot for real user traffic. For regular user hits the
  //    refresh runs under waitUntil so the ~6s fetch doesn't block anything.
  if (cache) {
    const isCron = 'x-vercel-cron' in req.headers;
    try {
      const refreshPromise = refreshRates();
      if (isCron) {
        await refreshPromise;
        return { json: cache!.json, isFallback: cache!.isFallback };
      }
      // Serve stale instantly; the waitUntil refresh lands in this
      // instance's cache so the next request serves fresh data.
      waitUntil(refreshPromise.catch(() => undefined));
      return { json: cache.json, isFallback: cache.isFallback, stale: true };
    } catch (err) {
      console.error('Rates refresh failed, serving stale cache:', err);
      return { json: cache.json, isFallback: cache.isFallback, stale: true };
    }
  }

  // 3. No cache (cold start): fetch synchronously (~6-12s worst case)
  try {
    await refreshRates();
    return { json: cache!.json, isFallback: cache!.isFallback };
  } catch (err) {
    console.error('Synchronous rates fetch failed:', err);
    // fetchRates() itself almost never throws (it has internal fallbacks);
    // surface a minimal fallback rather than a 500 so the PWA keeps working.
    return {
      json: serializeRates({ monitors: {} } as never, { monitors: {} } as never, true),
      isFallback: true,
    };
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const isHead = req.method === 'HEAD';
  if (req.method !== 'GET' && !isHead) {
    res.setHeader('Allow', 'GET, HEAD');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  const { json, isFallback, stale } = await resolveJson(req);
  if (!isFallback && !stale) res.setHeader("X-Venrate-Cacheable", "yes");

  // Estimated rates must not be cached: the edge would keep serving
  // fabricated numbers to every user for up to 10 minutes.
  res.setHeader(
    'Cache-Control',
    isFallback || stale
      ? 'no-store'
      : 'public, max-age=30, s-maxage=300, stale-while-revalidate=600',
  );

  if (isHead) {
    return res.status(200).end();
  }
  return res.status(200).send(json);
}
