import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import compression from "compression";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import {
  fetchRates,
  serializeRates,
  type PrevRates,
  type RatesResponse,
} from "./shared/rates";

const CACHE_TTL = 300000; // 5 minutes cache (rates don't change frequently)

/**
 * Cache headers for the rates payload.
 *
 * When every upstream source failed the payload holds estimated values, not
 * real rates. Caching those for 5 minutes (and at the edge for up to 10) would
 * show fabricated numbers to every user, so they are served uncached instead.
 */
const setCacheHeaders = (res: express.Response, isFallback: boolean) => {
  if (!isFallback) res.setHeader('X-Venrate-Cacheable', 'yes');
  if (isFallback) {
    res.setHeader('Cache-Control', 'no-store');
  } else {
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=300');
  }
};

// Cache object to avoid spamming the external API and stay resilient
let cache: {
  mainData: PrevRates['main'];
  bcvData: PrevRates['bcv'];
  timestamp: number;
  json: string;
  isFallback: boolean;
} | null = null;

// Trigger background updates for rates using SWR (Stale-While-Revalidate)
let isFetchingRates = false;
async function updateRatesInBackground() {
  if (isFetchingRates) return;
  isFetchingRates = true;
  try {
    console.log("Background rates update started...");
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
    console.log("Background rates update completed successfully!");
  } catch (err) {
    console.error("Background rates update failed:", err);
  } finally {
    isFetchingRates = false;
  }
}

async function startServer() {
  const app = express();
  // Trust reverse proxies (dev behind LAN proxies / legacy deployments) so req.ip reflects the real client IP (per-user rate limit)
  app.set('trust proxy', 1);
  app.use(compression());

  // Security headers
  app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  }));

  // Rate limiting for API endpoint
  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    message: { error: 'Demasiadas solicitudes. Intenta de nuevo en un minuto.' },
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api/', apiLimiter);

  const PORT = parseInt(process.env.PORT || '3000', 10);

  // API route for getting rates
  app.get("/api/rates", async (req, res) => {
    const now = Date.now();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');

    // 1. If cache is fresh, return it instantly (pre-serialized, no JSON.stringify per request)
    if (cache && (now - cache.timestamp < CACHE_TTL)) {
      setCacheHeaders(res, cache.isFallback);
      return res.send(cache.json);
    }

    // 2. If cache exists but is expired, trigger background fetch (Stale-While-Revalidate)
    // and serve stale data instantly (0ms wait time for the user!)
    if (cache) {
      console.log("Serving stale cache while refreshing rates in background...");
      updateRatesInBackground().catch((err) => {
        console.warn("Background rate refresh failed:", err);
      });
      res.setHeader('Cache-Control', 'no-store');
      return res.send(cache.json);
    }

    // 3. Only if there is absolutely NO cache (e.g. server just restarted),
    // fetch rates synchronously or return base immediately
    try {
      console.log("No cache available, fetching rates synchronously...");
      const data = await fetchRates();
      cache = {
        mainData: data.main,
        bcvData: data.bcv,
        timestamp: now,
        json: serializeRates(data.main, data.bcv, data.isFallback),
        isFallback: data.isFallback,
      };
      setCacheHeaders(res, cache.isFallback);
      res.send(cache.json);
    } catch (err) {
      console.error("Synchronous rates fetch failed, returning base fallback:", err);
      const fallbackData = await fetchRates();
      setCacheHeaders(res, true);
      res.send(serializeRates(fallbackData.main, fallbackData.bcv, true));
    }
  });

  // Serving static assets with cache control in production
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');

    // Serve service worker with no-cache (critical for SW updates)
    app.get('/sw.js', (req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Content-Type', 'application/javascript');
      res.sendFile(path.join(distPath, 'sw.js'));
    });

    // Serve fingerprinted assets (JS, CSS) with aggressive 1-year cache (immutable)
    app.use('/assets', express.static(path.join(distPath, 'assets'), {
      maxAge: '1y',
      immutable: true,
      fallthrough: false
    }));

    // Serve other static assets (images, icons) with a shorter cache (1 hour)
    app.use(express.static(distPath, {
      maxAge: '1h'
    }));

    app.get('*', (req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Pre-warm the cache asynchronously on start-up so the very first request is instantly answered
  console.log("Pre-warming rates cache on startup...");
  updateRatesInBackground().catch((err) => {
    console.warn("Initial cache pre-warm failed, using fallback rates:", err);
  });

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
