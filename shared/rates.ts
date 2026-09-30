// Shared rate-fetching logic used by both server.ts (dev local) and
// shared/vercel-handler.ts (Vercel serverless). Keep in sync: any change here applies to
// both runtimes.

export interface RateEntry {
  price: number;
  change: number;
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

    // 1. Primary source: er-api official USD/EUR -> VES (reliable and up-to-date)
    try {
      const usdPromise = fetch('https://open.er-api.com/v6/latest/USD', {
        signal: AbortSignal.timeout(6000),
        redirect: 'error',
      })
        .then(async (r) => {
          if (!r.ok) throw new Error(`Status: ${r.status}`);
          const data = await r.json();
          const ves = data?.rates?.VES;
          if (!isPlausible(ves))
            throw new Error('No plausible VES rate found in USD response');
          return parseFloat(ves.toFixed(2));
        })
        .catch((err) => {
          console.error(
            'Error fetching official live USD exchange rate:',
            err.message || err,
          );
          return null;
        });

      const eurPromise = fetch('https://open.er-api.com/v6/latest/EUR', {
        signal: AbortSignal.timeout(6000),
        redirect: 'error',
      })
        .then(async (r) => {
          if (!r.ok) throw new Error(`Status: ${r.status}`);
          const data = await r.json();
          const ves = data?.rates?.VES;
          if (!isPlausible(ves))
            throw new Error('No plausible VES rate found in EUR response');
          return parseFloat(ves.toFixed(2));
        })
        .catch((err) => {
          console.error(
            'Error fetching official live EUR exchange rate:',
            err.message || err,
          );
          return null;
        });

      const [apiUsd, apiEur] = await Promise.all([usdPromise, eurPromise]);
      if (isPlausible(apiUsd)) bcvUsd = apiUsd;
      if (isPlausible(apiEur)) bcvEur = apiEur;
      if (bcvUsd) console.log('er-api USD/VES:', bcvUsd);
      if (bcvEur) console.log('er-api EUR/VES:', bcvEur);
    } catch (err: any) {
      console.error('er-api fetch failed:', err.message || err);
    }

    // 2 & 3. Secondary sources fetched in parallel: Binance P2P from usdt.com.ve
    // and the monitor scrape (parallel rate filler). Each with its own timeout + redirect guard.
    await Promise.all([
      (async () => {
        try {
          const usdtHtml = await fetch('https://www.usdt.com.ve', {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            },
            signal: AbortSignal.timeout(6000),
            redirect: 'error',
          })
            .then((r) => r.text())
            .catch(() => null);

          if (usdtHtml) {
            const usdtMatch = usdtHtml.match(/\\"usdtRate\\"\s*:\s*([\d.]+)/);
            if (usdtMatch) {
              const raw = parseFloat(usdtMatch[1]);
              if (isPlausible(raw)) {
                binance = raw;
                console.log('Successfully scraped Binance P2P rate:', binance);
              }
            }
          }
        } catch (scrapeErr: any) {
          console.error(
            'Binance P2P scrape failed:',
            scrapeErr.message || scrapeErr,
          );
        }
      })(),
      (async () => {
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
              // Monitor is a secondary source: only fill values not already provided by er-api
              if (!bcvUsd) bcvUsd = lastItem.bcv;
              if (!bcvEur) bcvEur = lastItem.euro;
              if (isPlausible(lastItem.parallel)) paralelo = lastItem.parallel;
              console.log('Monitor scrape provided rates:', lastItem);
            }
          }
        } catch (scrapeErr: any) {
          console.error(
            'Monitor scrape failed:',
            scrapeErr.message || scrapeErr,
          );
        }
      })(),
    ]);

    // 4. Final fallback if all sources failed
    if (!bcvUsd || !bcvEur) {
      const fallbackData = getRealisticFallbackData();
      return { main: fallbackData.main, bcv: fallbackData.bcv, isFallback: true };
    }

    // Complete missing rates using real-world market margins
    if (!paralelo) {
      paralelo = parseFloat((bcvUsd * 1.1769).toFixed(2));
    }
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
          change: pctChange(prevMain?.bcv?.price, bcvUsd),
        },
        enparalelovzla: {
          price: paralelo,
          change: pctChange(prevMain?.enparalelovzla?.price, paralelo),
        },
        binance: {
          price: binance,
          change: pctChange(prevMain?.binance?.price, binance),
        },
      },
    };

    const bcvData = {
      monitors: {
        usd: {
          price: bcvUsd,
          change: pctChange(prevBcv?.usd?.price, bcvUsd),
        },
        eur: {
          price: bcvEur,
          change: pctChange(prevBcv?.eur?.price, bcvEur),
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
): string => JSON.stringify({ main, bcv, isFallback });
