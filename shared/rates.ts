// Shared rate-fetching logic used by both server.ts (dev local) and
// shared/vercel-handler.ts (Vercel serverless). Keep in sync: any change here applies to
// both runtimes.

export interface RateEntry {
  price: number;
  change: number;
  source?: string;
  estimated?: boolean;
}

export interface MonitorsData {
  monitors: Record<string, RateEntry>;
}

export interface RatesResponse {
  main: MonitorsData;
  bcv: MonitorsData;
  isFallback: boolean;
}

// Base realistic rates in Venezuela (updated for 2026)
const BASE_RATES = {
  bcvUsd: 773.31,
  bcvEur: 896.03,
  paralelo: 900.0,
  binance: 921.46,
};

// Valid plausible range for a VES exchange rate (rejects corrupt scrape values like 68)
const MIN_PLAUSIBLE_RATE = 500;
const MAX_PLAUSIBLE_RATE = 1500;

// Validates a scraped/fetched rate is within a plausible range
export const isPlausible = (
  value: number | null | undefined,
): value is number =>
  typeof value === 'number' &&
  isFinite(value) &&
  value >= MIN_PLAUSIBLE_RATE &&
  value <= MAX_PLAUSIBLE_RATE;

// Percent change vs the previous cached value (real movement, not random)
export const pctChange = (
  prev: number | null | undefined,
  cur: number,
): number =>
  typeof prev === 'number' && prev > 0
    ? parseFloat(((cur - prev) / prev * 100).toFixed(2))
    : 0;

/**
 * Percent change of a rate, measured from the last time it actually moved.
 *
 * The cache refreshes every 5 minutes but the BCV rate only moves every
 * couple of days, so comparing against the previous cache entry would reset
 * the badge to 0.00% minutes after the real move — the user would never see
 * it. Instead, when the price is unchanged we carry forward the change that
 * was already reported, so the badge keeps showing the real move (up or down)
 * until the rate moves again.
 *
 * `prev` carries both the last price and the last reported change, so no
 * extra state is needed.
 */
export const changeVs = (
  prev: RateEntry | undefined,
  cur: number,
): number => {
  if (!prev || typeof prev.price !== 'number') return 0;
  // Price did not move since the last refresh: keep showing that real move.
  if (prev.price === cur) {
    return typeof prev.change === 'number' && isFinite(prev.change)
      ? prev.change
      : 0;
  }
  return pctChange(prev.price, cur);
};

// Helper to generate a realistic dynamic walk for fallback
const getRealisticFallbackData = () => {
  const randomWalk = (base: number) => {
    // Simulate slight realistic fluctuations (-0.15 to +0.15)
    const fluctuation = Math.random() * 0.3 - 0.15;
    return parseFloat((base + fluctuation).toFixed(2));
  };

  const bcvUsd = randomWalk(BASE_RATES.bcvUsd);
  const bcvEur = randomWalk(BASE_RATES.bcvEur);
  const paralelo = randomWalk(BASE_RATES.paralelo);
  const binance = randomWalk(BASE_RATES.binance);

  return {
    main: {
      monitors: {
        bcv: {
          price: bcvUsd,
          change: parseFloat((Math.random() * 0.1 - 0.05).toFixed(2)),
        },
        enparalelovzla: {
          price: paralelo,
          change: parseFloat((Math.random() * 0.2 - 0.1).toFixed(2)),
        },
        binance: {
          price: binance,
          change: parseFloat((Math.random() * 0.15 - 0.07).toFixed(2)),
        },
      },
    },
    bcv: {
      monitors: {
        usd: {
          price: bcvUsd,
          change: parseFloat((Math.random() * 0.1 - 0.05).toFixed(2)),
        },
        eur: {
          price: bcvEur,
          change: parseFloat((Math.random() * 0.12 - 0.06).toFixed(2)),
        },
      },
    },
  };
};

// Shape of the previous response used to compute real % changes
export interface PrevRates {
  main?: MonitorsData;
  bcv?: MonitorsData;
}

export async function fetchRates(prev?: PrevRates): Promise<RatesResponse> {
  try {
    let bcvUsd: number | null = null;
    let bcvEur: number | null = null;
    let paralelo: number | null = null;
    let binance: number | null = null;

    // All upstream sources are fetched CONCURRENTLY. They used to run in two
    // sequential groups (er-api first, then the scrapers), which doubled the
    // cold-start latency. They are independent, so they now share one round
    // trip window and the source precedence is applied afterwards.
    //
    // er-api still needs TWO requests (USD and EUR). Deriving EUR/VES from the
    // USD response (rates.VES / rates.EUR) looks equivalent but is NOT: er-api's
    // own endpoints are internally inconsistent. On 2026-10-19 /latest/USD
    // reported rates.EUR = 0.890861 (implying 989.01 VES/EUR) while
    // /latest/EUR reported 991.16 VES/EUR — and the independent monitor scrape
    // confirmed 991.16. The two calls are concurrent, so the extra request
    // costs no wall-clock time.
    const erApiUsdPromise = (async () => {
      try {
        const data = await fetch('https://open.er-api.com/v6/latest/USD', {
          signal: AbortSignal.timeout(6000),
          redirect: 'error',
        })
          .then(async (r) => {
            if (!r.ok) throw new Error(`Status: ${r.status}`);
            return r.json();
          });

        const ves = data?.rates?.VES;
        if (!isPlausible(ves)) {
          console.error('No plausible VES rate found in er-api USD response');
          return null;
        }
        return parseFloat(ves.toFixed(2));
      } catch (err: any) {
        console.error('Error fetching official live USD exchange rate:', err.message || err);
        return null;
      }
    })();

    const erApiEurPromise = (async () => {
      try {
        const data = await fetch('https://open.er-api.com/v6/latest/EUR', {
          signal: AbortSignal.timeout(6000),
          redirect: 'error',
        })
          .then(async (r) => {
            if (!r.ok) throw new Error(`Status: ${r.status}`);
            return r.json();
          });

        const ves = data?.rates?.VES;
        if (!isPlausible(ves)) {
          console.error('No plausible VES rate found in er-api EUR response');
          return null;
        }
        return parseFloat(ves.toFixed(2));
      } catch (err: any) {
        console.error('Error fetching official live EUR exchange rate:', err.message || err);
        return null;
      }
    })();

    // Primary source: Binance P2P directly (public ads search API).
    // The legacy f2c endpoint 403s from datacenter IPs, but the friendly
    // adv/search endpoint the website itself uses answers with browser-like
    // headers. Price = mean of the per-side medians (first 10 ads), which
    // shrugs off outlier ads (e.g. a lone 1140 VES ask among 1087s).
    const usdtPromise = (async () => {
      const fetchSideMedian = async (tradeType: 'BUY' | 'SELL'): Promise<number | null> => {
        try {
          const res = await fetch('https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: '*/*',
              Origin: 'https://p2p.binance.com',
              Referer: 'https://p2p.binance.com/en/trade/buy/USDT?fiat=VES',
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            },
            body: JSON.stringify({
              fiat: 'VES',
              page: 1,
              rows: 10,
              transAmount: 0,
              tradeType,
              asset: 'USDT',
              countries: [],
              proMerchantAds: false,
              shieldMerchantAds: false,
              filterType: 'all',
              periods: [],
              additionalKycVerifyFilter: 0,
              publisherType: null,
              payTypes: [],
              classifies: ['mass', 'profession', 'fiat_trade'],
            }),
            signal: AbortSignal.timeout(6000),
            redirect: 'error',
          });
          if (!res.ok) return null;
          const json = await res.json();
          const prices = (json?.data ?? [])
            .map((ad: { adv?: { price?: string } }) => parseFloat(ad?.adv?.price ?? ''))
            .filter((price: number) => isPlausible(price));
          if (!prices.length) return null;
          const sorted = [...prices].sort((a, b) => a - b);
          const mid = Math.floor(sorted.length / 2);
          return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
        } catch (err: any) {
          console.error(`Binance P2P ${tradeType} fetch failed:`, err.message || err);
          return null;
        }
      };

      const [buyMedian, sellMedian] = await Promise.all([fetchSideMedian('BUY'), fetchSideMedian('SELL')]);
      const sides = [buyMedian, sellMedian].filter((value): value is number => value !== null);
      if (sides.length) {
        const price = parseFloat((sides.reduce((sum, value) => sum + value, 0) / sides.length).toFixed(2));
        console.log('Binance P2P direct rate:', price);
        return { price, source: 'Binance P2P' };
      }

      // Fallback only: scrape usdt.com.ve when Binance rejects us (geo/WAF).
      // Shorter timeout here: Binance may already have burned ~6s, and the
      // cold-start client aborts at 10s.
      try {
        const usdtHtml = await fetch('https://www.usdt.com.ve', {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          },
          signal: AbortSignal.timeout(3500),
          redirect: 'error',
        })
          .then((r) => r.text())
          .catch(() => null);

        if (usdtHtml) {
          const usdtMatch = usdtHtml.match(/\\"usdtRate\\"\s*:\s*([\d.]+)/);
          if (usdtMatch) {
            const raw = parseFloat(usdtMatch[1]);
            if (isPlausible(raw)) {
              // Round to 2 decimals like every other rate — the raw field can
              // carry 4 decimals (e.g. 1008.9995) and it leaked into the UI.
              const rounded = parseFloat(raw.toFixed(2));
              console.log('Successfully scraped Binance P2P rate (fallback):', rounded);
              return { price: rounded, source: 'USDT.com.ve' };
            }
          }
        }
        return null;
      } catch (scrapeErr: any) {
        console.error('Binance P2P scrape failed:', scrapeErr.message || scrapeErr);
        return null;
      }
    })();

    // Secondary source: the monitor scrape (parallel rate filler)
    const monitorPromise = (async () => {
      try {
        const monitorHtml = await fetch('https://www.monitordedivisavenezuela.com', {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          },
          signal: AbortSignal.timeout(6000),
          redirect: 'error',
        })
          .then((r) => r.text())
          .catch(() => null);

        if (monitorHtml) {
          const itemRegex =
            /\\"bcv\\"\s*:\s*([\d.]+)\s*,\s*\\"euro\\"\s*:\s*([\d.]+)\s*,\s*\\"parallel\\"\s*:\s*([\d.]+)/g;
          let lastItem: { bcv: number; euro: number; parallel: number } | null =
            null;
          let match;
          while ((match = itemRegex.exec(monitorHtml)) !== null) {
            const bcv = parseFloat(match[1]);
            const euro = parseFloat(match[2]);
            const parallel = parseFloat(match[3]);
            // Only accept plausible values (the site sometimes emits corrupt 10x-smaller numbers)
            if (isPlausible(bcv) && isPlausible(euro) && isPlausible(parallel)) {
              lastItem = { bcv, euro, parallel };
            }
          }
          if (lastItem) {
            console.log('Monitor scrape provided rates:', lastItem);
            return lastItem;
          }
        }
        return null;
      } catch (scrapeErr: any) {
        console.error('Monitor scrape failed:', scrapeErr.message || scrapeErr);
        return null;
      }
    })();

    const [erApiUsd, erApiEur, scrapedUsdt, monitor] = await Promise.all([
      erApiUsdPromise,
      erApiEurPromise,
      usdtPromise,
      monitorPromise,
    ]);

    // Source precedence: er-api is primary and is never overridden by a scrape.
    if (isPlausible(erApiUsd)) bcvUsd = erApiUsd;
    if (isPlausible(erApiEur)) bcvEur = erApiEur;
    console.log('er-api USD/VES:', bcvUsd, '| EUR/VES:', bcvEur);

    let binanceSource: string | undefined;
    if (scrapedUsdt && isPlausible(scrapedUsdt.price)) {
      binance = scrapedUsdt.price;
      binanceSource = scrapedUsdt.source;
    }

    if (monitor) {
      // Monitor is a secondary source: only fill values not already provided by er-api
      if (!bcvUsd) bcvUsd = monitor.bcv;
      if (!bcvEur) bcvEur = monitor.euro;
      if (isPlausible(monitor.parallel)) paralelo = monitor.parallel;
    }

    // 4. Final fallback if all sources failed
    if (!bcvUsd || !bcvEur) {
      const fallbackData = getRealisticFallbackData();
      return { main: fallbackData.main, bcv: fallbackData.bcv, isFallback: true };
    }

    // Complete missing rates using real-world market margins
    if (!paralelo) {
      paralelo = parseFloat((bcvUsd * 1.1769).toFixed(2));
    }
    const estimatedBinance = !binance;
    if (!binance) {
      binance = parseFloat((bcvUsd * 1.1911).toFixed(2));
    }

    const prevMain = prev?.main?.monitors as
      | Record<string, RateEntry>
      | undefined;
    const prevBcv = prev?.bcv?.monitors as Record<string, RateEntry> | undefined;

    const mainData = {
      monitors: {
        bcv: {
          price: bcvUsd,
          change: changeVs(prevMain?.bcv, bcvUsd),
        },
        enparalelovzla: {
          price: paralelo,
          change: changeVs(prevMain?.enparalelovzla, paralelo),
        },
        binance: {
          price: binance,
          change: estimatedBinance ? 0 : changeVs(prevMain?.binance?.estimated ? undefined : prevMain?.binance, binance),
          source: estimatedBinance ? undefined : (binanceSource ?? "Binance P2P"),
          estimated: estimatedBinance,
        },
      },
    };

    const bcvData = {
      monitors: {
        usd: {
          price: bcvUsd,
          change: changeVs(prevBcv?.usd, bcvUsd),
          source: isPlausible(erApiUsd) ? "ExchangeRate-API" : "Monitor de Divisas",
        },
        eur: {
          price: bcvEur,
          change: changeVs(prevBcv?.eur, bcvEur),
          source: isPlausible(erApiEur) ? "ExchangeRate-API" : "Monitor de Divisas",
        },
      },
    };

    return { main: mainData, bcv: bcvData, isFallback: false };
  } catch (error) {
    console.error('Error in fetchRates helper:', error);
    const fallbackData = getRealisticFallbackData();
    return { main: fallbackData.main, bcv: fallbackData.bcv, isFallback: true };
  }
}

export const serializeRates = (
  main: MonitorsData,
  bcv: MonitorsData,
  isFallback: boolean,
): string => JSON.stringify({ main, bcv, isFallback, checkedAt: Date.now() });
