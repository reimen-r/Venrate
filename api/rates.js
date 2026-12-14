// shared/vercel-handler.ts
import { waitUntil } from "@vercel/functions";

// shared/rates.ts
var BASE_RATES = {
  bcvUsd: 773.31,
  bcvEur: 896.03,
  paralelo: 900,
  binance: 921.46
};
var MIN_PLAUSIBLE_RATE = 500;
var MAX_PLAUSIBLE_RATE = 1500;
var isPlausible = (value) => typeof value === "number" && isFinite(value) && value >= MIN_PLAUSIBLE_RATE && value <= MAX_PLAUSIBLE_RATE;
var pctChange = (prev, cur) => typeof prev === "number" && prev > 0 ? parseFloat(((cur - prev) / prev * 100).toFixed(2)) : 0;
var changeVs = (prev, cur) => {
  if (!prev || typeof prev.price !== "number") return 0;
  if (prev.price === cur) {
    return typeof prev.change === "number" && isFinite(prev.change) ? prev.change : 0;
  }
  return pctChange(prev.price, cur);
};
var getRealisticFallbackData = () => {
  const randomWalk = (base) => {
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
          change: parseFloat((Math.random() * 0.1 - 0.05).toFixed(2))
        },
        enparalelovzla: {
          price: paralelo,
          change: parseFloat((Math.random() * 0.2 - 0.1).toFixed(2))
        },
        binance: {
          price: binance,
          change: parseFloat((Math.random() * 0.15 - 0.07).toFixed(2))
        }
      }
    },
    bcv: {
      monitors: {
        usd: {
          price: bcvUsd,
          change: parseFloat((Math.random() * 0.1 - 0.05).toFixed(2))
        },
        eur: {
          price: bcvEur,
          change: parseFloat((Math.random() * 0.12 - 0.06).toFixed(2))
        }
      }
    }
  };
};
async function fetchRates(prev) {
  try {
    let bcvUsd = null;
    let bcvEur = null;
    let paralelo = null;
    let binance = null;
    const erApiUsdPromise = (async () => {
      try {
        const data = await fetch("https://open.er-api.com/v6/latest/USD", {
          signal: AbortSignal.timeout(6e3),
          redirect: "error"
        }).then(async (r) => {
          if (!r.ok) throw new Error(`Status: ${r.status}`);
          return r.json();
        });
        const ves = data?.rates?.VES;
        if (!isPlausible(ves)) {
          console.error("No plausible VES rate found in er-api USD response");
          return null;
        }
        return parseFloat(ves.toFixed(2));
      } catch (err) {
        console.error("Error fetching official live USD exchange rate:", err.message || err);
        return null;
      }
    })();
    const erApiEurPromise = (async () => {
      try {
        const data = await fetch("https://open.er-api.com/v6/latest/EUR", {
          signal: AbortSignal.timeout(6e3),
          redirect: "error"
        }).then(async (r) => {
          if (!r.ok) throw new Error(`Status: ${r.status}`);
          return r.json();
        });
        const ves = data?.rates?.VES;
        if (!isPlausible(ves)) {
          console.error("No plausible VES rate found in er-api EUR response");
          return null;
        }
        return parseFloat(ves.toFixed(2));
      } catch (err) {
        console.error("Error fetching official live EUR exchange rate:", err.message || err);
        return null;
      }
    })();
    const usdtPromise = (async () => {
      const fetchSideMedian = async (tradeType) => {
        try {
          const res = await fetch("https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "*/*",
              Origin: "https://p2p.binance.com",
              Referer: "https://p2p.binance.com/en/trade/buy/USDT?fiat=VES",
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
            },
            body: JSON.stringify({
              fiat: "VES",
              page: 1,
              rows: 10,
              transAmount: 0,
              tradeType,
              asset: "USDT",
              countries: [],
              proMerchantAds: false,
              shieldMerchantAds: false,
              filterType: "all",
              periods: [],
              additionalKycVerifyFilter: 0,
              publisherType: null,
              payTypes: [],
              classifies: ["mass", "profession", "fiat_trade"]
            }),
            signal: AbortSignal.timeout(6e3),
            redirect: "error"
          });
          if (!res.ok) return null;
          const json = await res.json();
          const prices = (json?.data ?? []).map((ad) => parseFloat(ad?.adv?.price ?? "")).filter((price) => isPlausible(price));
          if (!prices.length) return null;
          const sorted = [...prices].sort((a, b) => a - b);
          const mid = Math.floor(sorted.length / 2);
          return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
        } catch (err) {
          console.error(`Binance P2P ${tradeType} fetch failed:`, err.message || err);
          return null;
        }
      };
      const [buyMedian, sellMedian] = await Promise.all([fetchSideMedian("BUY"), fetchSideMedian("SELL")]);
      const sides = [buyMedian, sellMedian].filter((value) => value !== null);
      if (sides.length) {
        const price = parseFloat((sides.reduce((sum, value) => sum + value, 0) / sides.length).toFixed(2));
        console.log("Binance P2P direct rate:", price);
        return { price, source: "Binance P2P" };
      }
      try {
        const usdtHtml = await fetch("https://www.usdt.com.ve", {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
          },
          signal: AbortSignal.timeout(3500),
          redirect: "error"
        }).then((r) => r.text()).catch(() => null);
        if (usdtHtml) {
          const usdtMatch = usdtHtml.match(/\\"usdtRate\\"\s*:\s*([\d.]+)/);
          if (usdtMatch) {
            const raw = parseFloat(usdtMatch[1]);
            if (isPlausible(raw)) {
              const rounded = parseFloat(raw.toFixed(2));
              console.log("Successfully scraped Binance P2P rate (fallback):", rounded);
              return { price: rounded, source: "USDT.com.ve" };
            }
          }
        }
        return null;
      } catch (scrapeErr) {
        console.error("Binance P2P scrape failed:", scrapeErr.message || scrapeErr);
        return null;
      }
    })();
    const monitorPromise = (async () => {
      try {
        const monitorHtml = await fetch("https://www.monitordedivisavenezuela.com", {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
          },
          signal: AbortSignal.timeout(6e3),
          redirect: "error"
        }).then((r) => r.text()).catch(() => null);
        if (monitorHtml) {
          const itemRegex = /\\"bcv\\"\s*:\s*([\d.]+)\s*,\s*\\"euro\\"\s*:\s*([\d.]+)\s*,\s*\\"parallel\\"\s*:\s*([\d.]+)/g;
          let lastItem = null;
          let match;
          while ((match = itemRegex.exec(monitorHtml)) !== null) {
            const bcv = parseFloat(match[1]);
            const euro = parseFloat(match[2]);
            const parallel = parseFloat(match[3]);
            if (isPlausible(bcv) && isPlausible(euro) && isPlausible(parallel)) {
              lastItem = { bcv, euro, parallel };
            }
          }
          if (lastItem) {
            console.log("Monitor scrape provided rates:", lastItem);
            return lastItem;
          }
        }
        return null;
      } catch (scrapeErr) {
        console.error("Monitor scrape failed:", scrapeErr.message || scrapeErr);
        return null;
      }
    })();
    const [erApiUsd, erApiEur, scrapedUsdt, monitor] = await Promise.all([
      erApiUsdPromise,
      erApiEurPromise,
      usdtPromise,
      monitorPromise
    ]);
    if (isPlausible(erApiUsd)) bcvUsd = erApiUsd;
    if (isPlausible(erApiEur)) bcvEur = erApiEur;
    console.log("er-api USD/VES:", bcvUsd, "| EUR/VES:", bcvEur);
    let binanceSource;
    if (scrapedUsdt && isPlausible(scrapedUsdt.price)) {
      binance = scrapedUsdt.price;
      binanceSource = scrapedUsdt.source;
    }
    if (monitor) {
      if (!bcvUsd) bcvUsd = monitor.bcv;
      if (!bcvEur) bcvEur = monitor.euro;
      if (isPlausible(monitor.parallel)) paralelo = monitor.parallel;
    }
    if (!bcvUsd || !bcvEur) {
      const fallbackData = getRealisticFallbackData();
      return { main: fallbackData.main, bcv: fallbackData.bcv, isFallback: true };
    }
    if (!paralelo) {
      paralelo = parseFloat((bcvUsd * 1.1769).toFixed(2));
    }
    const estimatedBinance = !binance;
    if (!binance) {
      binance = parseFloat((bcvUsd * 1.1911).toFixed(2));
    }
    const prevMain = prev?.main?.monitors;
    const prevBcv = prev?.bcv?.monitors;
    const mainData = {
      monitors: {
        bcv: {
          price: bcvUsd,
          change: changeVs(prevMain?.bcv, bcvUsd)
        },
        enparalelovzla: {
          price: paralelo,
          change: changeVs(prevMain?.enparalelovzla, paralelo)
        },
        binance: {
          price: binance,
          change: estimatedBinance ? 0 : changeVs(prevMain?.binance?.estimated ? void 0 : prevMain?.binance, binance),
          source: estimatedBinance ? void 0 : binanceSource ?? "Binance P2P",
          estimated: estimatedBinance
        }
      }
    };
    const bcvData = {
      monitors: {
        usd: {
          price: bcvUsd,
          change: changeVs(prevBcv?.usd, bcvUsd),
          source: isPlausible(erApiUsd) ? "ExchangeRate-API" : "Monitor de Divisas"
        },
        eur: {
          price: bcvEur,
          change: changeVs(prevBcv?.eur, bcvEur),
          source: isPlausible(erApiEur) ? "ExchangeRate-API" : "Monitor de Divisas"
        }
      }
    };
    return { main: mainData, bcv: bcvData, isFallback: false };
  } catch (error) {
    console.error("Error in fetchRates helper:", error);
    const fallbackData = getRealisticFallbackData();
    return { main: fallbackData.main, bcv: fallbackData.bcv, isFallback: true };
  }
}
var serializeRates = (main, bcv, isFallback) => JSON.stringify({ main, bcv, isFallback, checkedAt: Date.now() });

// shared/vercel-handler.ts
var CACHE_TTL = 3e5;
var cache = null;
var isFetchingRates = false;
async function refreshRates() {
  if (isFetchingRates) return;
  isFetchingRates = true;
  try {
    const data = await fetchRates({
      main: cache?.mainData,
      bcv: cache?.bcvData
    });
    cache = {
      mainData: data.main,
      bcvData: data.bcv,
      timestamp: Date.now(),
      json: serializeRates(data.main, data.bcv, data.isFallback),
      isFallback: data.isFallback
    };
    return data;
  } finally {
    isFetchingRates = false;
  }
}
async function resolveJson(req) {
  const now = Date.now();
  if (cache && now - cache.timestamp < CACHE_TTL) {
    return { json: cache.json, isFallback: cache.isFallback };
  }
  if (cache) {
    const isCron = "x-vercel-cron" in req.headers;
    try {
      const refreshPromise = refreshRates();
      if (isCron) {
        await refreshPromise;
        return { json: cache.json, isFallback: cache.isFallback };
      }
      waitUntil(refreshPromise.catch(() => void 0));
      return { json: cache.json, isFallback: cache.isFallback, stale: true };
    } catch (err) {
      console.error("Rates refresh failed, serving stale cache:", err);
      return { json: cache.json, isFallback: cache.isFallback, stale: true };
    }
  }
  try {
    await refreshRates();
    return { json: cache.json, isFallback: cache.isFallback };
  } catch (err) {
    console.error("Synchronous rates fetch failed:", err);
    return {
      json: serializeRates({ monitors: {} }, { monitors: {} }, true),
      isFallback: true
    };
  }
}
async function handler(req, res) {
  const isHead = req.method === "HEAD";
  if (req.method !== "GET" && !isHead) {
    res.setHeader("Allow", "GET, HEAD");
    res.setHeader("Cache-Control", "no-store");
    return res.status(405).json({ error: "Method Not Allowed" });
  }
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  const { json, isFallback, stale } = await resolveJson(req);
  if (!isFallback && !stale) res.setHeader("X-Venrate-Cacheable", "yes");
  res.setHeader(
    "Cache-Control",
    isFallback || stale ? "no-store" : "public, max-age=30, s-maxage=300, stale-while-revalidate=600"
  );
  if (isHead) {
    return res.status(200).end();
  }
  return res.status(200).send(json);
}
export {
  handler as default
};
