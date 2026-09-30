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
    try {
      const usdPromise = fetch("https://open.er-api.com/v6/latest/USD", {
        signal: AbortSignal.timeout(6e3),
        redirect: "error"
      }).then(async (r) => {
        if (!r.ok) throw new Error(`Status: ${r.status}`);
        const data = await r.json();
        const ves = data?.rates?.VES;
        if (!isPlausible(ves))
          throw new Error("No plausible VES rate found in USD response");
        return parseFloat(ves.toFixed(2));
      }).catch((err) => {
        console.error(
          "Error fetching official live USD exchange rate:",
          err.message || err
        );
        return null;
      });
      const eurPromise = fetch("https://open.er-api.com/v6/latest/EUR", {
        signal: AbortSignal.timeout(6e3),
        redirect: "error"
      }).then(async (r) => {
        if (!r.ok) throw new Error(`Status: ${r.status}`);
        const data = await r.json();
        const ves = data?.rates?.VES;
        if (!isPlausible(ves))
          throw new Error("No plausible VES rate found in EUR response");
        return parseFloat(ves.toFixed(2));
      }).catch((err) => {
        console.error(
          "Error fetching official live EUR exchange rate:",
          err.message || err
        );
        return null;
      });
      const [apiUsd, apiEur] = await Promise.all([usdPromise, eurPromise]);
      if (isPlausible(apiUsd)) bcvUsd = apiUsd;
      if (isPlausible(apiEur)) bcvEur = apiEur;
      if (bcvUsd) console.log("er-api USD/VES:", bcvUsd);
      if (bcvEur) console.log("er-api EUR/VES:", bcvEur);
    } catch (err) {
      console.error("er-api fetch failed:", err.message || err);
    }
    await Promise.all([
      (async () => {
        try {
          const usdtHtml = await fetch("https://www.usdt.com.ve", {
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
            },
            signal: AbortSignal.timeout(6e3),
            redirect: "error"
          }).then((r) => r.text()).catch(() => null);
          if (usdtHtml) {
            const usdtMatch = usdtHtml.match(/\\"usdtRate\\"\s*:\s*([\d.]+)/);
            if (usdtMatch) {
              const raw = parseFloat(usdtMatch[1]);
              if (isPlausible(raw)) {
                binance = raw;
                console.log("Successfully scraped Binance P2P rate:", binance);
              }
            }
          }
        } catch (scrapeErr) {
          console.error(
            "Binance P2P scrape failed:",
            scrapeErr.message || scrapeErr
          );
        }
      })(),
      (async () => {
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
              if (!bcvUsd) bcvUsd = lastItem.bcv;
              if (!bcvEur) bcvEur = lastItem.euro;
              if (isPlausible(lastItem.parallel)) paralelo = lastItem.parallel;
              console.log("Monitor scrape provided rates:", lastItem);
            }
          }
        } catch (scrapeErr) {
          console.error(
            "Monitor scrape failed:",
            scrapeErr.message || scrapeErr
          );
        }
      })()
    ]);
    if (!bcvUsd || !bcvEur) {
      const fallbackData = getRealisticFallbackData();
      return { main: fallbackData.main, bcv: fallbackData.bcv, isFallback: true };
    }
    if (!paralelo) {
      paralelo = parseFloat((bcvUsd * 1.1769).toFixed(2));
    }
    if (!binance) {
      binance = parseFloat((bcvUsd * 1.1911).toFixed(2));
    }
    const prevMain = prev?.main?.monitors;
    const prevBcv = prev?.bcv?.monitors;
    const mainData = {
      monitors: {
        bcv: {
          price: bcvUsd,
          change: pctChange(prevMain?.bcv?.price, bcvUsd)
        },
        enparalelovzla: {
          price: paralelo,
          change: pctChange(prevMain?.enparalelovzla?.price, paralelo)
        },
        binance: {
          price: binance,
          change: pctChange(prevMain?.binance?.price, binance)
        }
      }
    };
    const bcvData = {
      monitors: {
        usd: {
          price: bcvUsd,
          change: pctChange(prevBcv?.usd?.price, bcvUsd)
        },
        eur: {
          price: bcvEur,
          change: pctChange(prevBcv?.eur?.price, bcvEur)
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
var serializeRates = (main, bcv, isFallback) => JSON.stringify({ main, bcv, isFallback });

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
      json: serializeRates(data.main, data.bcv, data.isFallback)
    };
    return data;
  } finally {
    isFetchingRates = false;
  }
}
async function resolveJson(req) {
  const now = Date.now();
  if (cache && now - cache.timestamp < CACHE_TTL) {
    return cache.json;
  }
  if (cache) {
    const isCron = "x-vercel-cron" in req.headers;
    try {
      const refreshPromise = refreshRates();
      if (isCron) {
        await refreshPromise;
        return cache.json;
      }
      waitUntil(refreshPromise.catch(() => void 0));
      return cache.json;
    } catch (err) {
      console.error("Rates refresh failed, serving stale cache:", err);
      return cache.json;
    }
  }
  try {
    await refreshRates();
    return cache.json;
  } catch (err) {
    console.error("Synchronous rates fetch failed:", err);
    return serializeRates(
      { monitors: {} },
      { monitors: {} },
      true
    );
  }
}
async function handler(req, res) {
  const isHead = req.method === "HEAD";
  if (req.method !== "GET" && !isHead) {
    res.setHeader("Allow", "GET, HEAD");
    res.setHeader("Cache-Control", "no-store");
    return res.status(405).json({ error: "Method Not Allowed" });
  }
  res.setHeader("Cache-Control", "public, max-age=30, s-maxage=300, stale-while-revalidate=600");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  const json = await resolveJson(req);
  if (isHead) {
    return res.status(200).end();
  }
  return res.status(200).send(json);
}
export {
  handler as default
};
