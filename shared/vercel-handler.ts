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
    };
    return data;
  } finally {
    isFetchingRates = false;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const now = Date.now();
  res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=300');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  // 1. If cache is fresh, return it instantly (pre-serialized, no JSON.stringify per request)
  if (cache && now - cache.timestamp < CACHE_TTL) {
    return res.status(200).send(cache.json);
  }

  // 2. If cache exists but is expired, refresh and serve. Cron invocations
  //    (x-vercel-cron) keep this warm instance's cache hot for real user traffic.
  //    For regular user hits the refresh runs under waitUntil so the ~6s fetch
  //    doesn't block the response beyond what's needed.
  if (cache) {
    const isCron = 'x-vercel-cron' in req.headers;
    try {
      const refreshPromise = refreshRates();
      if (isCron) {
        await refreshPromise;
        return res.status(200).send(cache!.json);
      }
      // Serve stale instantly; the waitUntil refresh lands in this instance's
      // cache so the next request (or a warm peer) serves fresh data.
      waitUntil(refreshPromise.catch(() => undefined));
      return res.status(200).send(cache.json);
    } catch (err) {
      console.error('Rates refresh failed, serving stale cache:', err);
      return res.status(200).send(cache.json);
    }
  }

  // 3. No cache (cold start): fetch synchronously (~6-12s worst case)
  try {
    await refreshRates();
    return res.status(200).send(cache!.json);
  } catch (err) {
    console.error('Synchronous rates fetch failed:', err);
    // fetchRates() itself almost never throws (it has internal fallbacks);
    // surface a minimal fallback rather than a 500 so the PWA keeps working.
    return res.status(200).send(serializeRates(
      { monitors: {} } as never,
      { monitors: {} } as never,
      true,
    ));
  }
}
