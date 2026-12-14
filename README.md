<div align="center">

<a href="https://venrate-steel.vercel.app">
  <img src="screenshots/github-banner.png" alt="Venrate — Venezuelan Currency Monitor" width="100%" />
</a>

<br />

# Venrate

**Currency monitor for Venezuela — BCV (USD / EUR) and Binance P2P (USDT) in a fast, offline-first PWA.**

<p>
  <a href="https://venrate-steel.vercel.app"><img src="https://img.shields.io/badge/Live_App-venrate--steel.vercel.app-0ea5e9?style=for-the-badge&logo=vercel&logoColor=white" alt="Live demo" /></a>
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript 5.8" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
  <img src="https://img.shields.io/badge/PWA-Offline_Ready-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white" alt="PWA Ready" />
</p>

<p>
  <a href="#-description">Description</a> ·
  <a href="#-features">Features</a> ·
  <a href="#-screenshots">Screenshots</a> ·
  <a href="#-architecture-and-data-sources">Architecture</a> ·
  <a href="#-performance">Performance</a> ·
  <a href="#-local-development">Local development</a> ·
  <a href="#-deployment">Deployment</a>
</p>

</div>

---

## 📌 Description

**Venrate** brings the official **Central Bank of Venezuela (USD and EUR)** reference rate and the **Binance P2P (USDT)** market quote against the bolívar (`VES`) together in a single mobile-first interface.

It is built as a lightweight, installable **Progressive Web App (PWA)** designed for slow or intermittent mobile networks, with a strong emphasis on **data honesty**:

- **Explicit rate status:** the top bar and each card distinguish between rates that were just **Fetched** (`CONSULTA`), recovered from the offline cache (`GUARDADAS`) or fallback values (`ESTIMADO`), alongside the consultation time in Caracas time (`America/Caracas`).
- **Real per-currency variation:** each percentage indicator measures the change **since the last real move** of that rate (the BCV updates roughly every 2 days, while the P2P market is intraday), avoiding a `+0.00 %` reading after every cache refresh.
- **No estimated values in cache:** when every external source fails, `/api/rates` responds with `Cache-Control: no-store` so fabricated numbers never contaminate the CDN cache or the local history.

---

## ✨ Features

### 💱 Rate monitor and spread analysis
- **Monitored rates:** **BCV USD**, **BCV EUR** and **Binance P2P (USDT)** with automatic updates every 60 s (only with a visible tab and connection) plus manual refresh.
- **Configurable widgets:** choose from *Settings* which rates to show on *Home* (at least one is always active).
- **Spread analysis:** compares the official rate against the P2P market as a percentage and in `VES` per unit, with a visual scale that adapts beyond 10 %.

### 🧮 Calculator and shareable card
- **Bidirectional conversion:** converts between `VES`, `USD (BCV)`, `EUR (BCV)` and `USDT (P2P)`, with a **Convert** shortcut straight from each rate card. A "Rate of" selector lists the last 15 calendar days and can price the conversion with the rate in force on the chosen day (last observation that day, carried forward when unobserved; days before the first recorded observation are disabled), labeling the exact observation used.
- **Precise `es-VE` formatting:** dot thousands separator and comma decimal; formatting happens on blur (*on-blur*) so typing is never interrupted, and results under `1` automatically show 4 decimals.
- **Image export:** generates PNG cards (`html-to-image` loaded on demand) with self-hosted fonts and shares them via the **Web Share API** (with direct download as a fallback).

### 📉 Real local history
- **On-device observations:** automatically records verified queries received while the app is open (`localStorage`), filtering out estimates and deduplicating by currency and server timestamp over a rolling **15-day** window (the daily breakdown shows the last 15 days; the chart toggles between 24h/7d/15d).
- **Hand-rolled SVG chart (`RateChart.tsx`):** real timestamp spacing, area fill only inside observed segments (gaps over 15 minutes are bridged with a faint dotted line, no fill), a Y domain scaled to the observed range so small moves stay visible, touch interaction and a native, keyboard-accessible slider.
- **Daily breakdown:** per-date summary with first, last, maximum and minimum observed values, trend filters (all/up/down, close vs. previous day's close), a tappable 15-day strip (one cell per calendar day, dotted when observed) that focuses both list and chart, and per-day consultation count, time range and sparkline.
- **BCV vs P2P comparison:** optional overlay of the USD BCV and Binance P2P (USDT) series indexed to 100 in the same chart, with a dual per-point readout.
- **Export and erase:** download the selected currency's 15-day history as CSV, or wipe the local history behind a two-step confirmation.

### 🔔 Alerts and customization
- **Price alerts:** configure thresholds (`>`, `<`, `=`) with validation up to 2 decimals and duplicate prevention; when a threshold is crossed while the app is open it fires a toast, a native browser notification and vibration.
- **Persistent preferences:** dark/light theme (**Aurora Night**), compact view and an **equalize USDT to BCV** option for uniform-price scenarios (without altering the underlying history or price alerts).

---

## 📸 Screenshots

| Home | Calculator | History |
| :---: | :---: | :---: |
| <img src="screenshots/dashboard.png" alt="Home screen with BCV and P2P rates" width="240" /> | <img src="screenshots/calculator.png" alt="Bidirectional es-VE converter" width="240" /> | <img src="screenshots/history.png" alt="History with SVG rate chart" width="240" /> |

| Alerts | Settings |
| :---: | :---: |
| <img src="screenshots/alerts.png" alt="Price alert configuration" width="240" /> | <img src="screenshots/settings.png" alt="Appearance and widget settings" width="240" /> |

---

## 🏗 Architecture and data sources

Venrate shares exactly the same rate-fetching and validation logic (`shared/rates.ts`) between the local dev server (`server.ts`) and the production serverless function (`shared/vercel-handler.ts` → `api/rates.js`):

```text
PWA client (React 19 + Workbox)
   │  GET /api/rates (single-flight + 10s timeout + 15s burst guard)
   ▼
/api/rates endpoint (Vercel Serverless or local Express)
   │  5-min in-memory cache · Stale-While-Revalidate · Pre-serialized JSON
   ├──► open.er-api.com (/latest/USD and /latest/EUR)  ──► Primary BCV USD / EUR
   ├──► p2p.binance.com (direct ads API)             ──► Primary Binance P2P (USDT), usdt.com.ve fallback
   └──► www.monitordedivisavenezuela.com             ──► Secondary filler / parallel
```

### Pipeline guarantees (`shared/rates.ts`)
1. **Full concurrency:** all 4 external queries run in parallel inside a single `Promise.all`, cutting cold-start latency to ~6 s worst case (~410 ms with warm upstreams).
2. **Strict precedence:** `open.er-api.com` (queried separately for USD and EUR to avoid internal cross-rate inconsistencies) is the primary BCV source and is never overridden by scraping.
3. **SSRF resilience and safety:** every outbound request requires `AbortSignal.timeout(6000)` and `redirect: 'error'`; values outside the plausible range (**500–1500 VES**) are discarded before reaching the cache.
4. **Smart caching:** in production it uses `public, max-age=30, s-maxage=300, stale-while-revalidate=600` and adds `X-Venrate-Cacheable: yes` so Workbox only caches confirmed responses.

---

## 🛠 Tech stack

| Layer | Technology | Details |
| :--- | :--- | :--- |
| **Frontend** | React 19 · TypeScript 5.8 · Vite 6 | Per-tab code splitting, `modulepreload` for `DashboardTab` |
| **Styling** | Tailwind CSS 4 (`@tailwindcss/vite`) | **Aurora Night** system with `@theme` tokens and light/dark mode |
| **Motion** | Motion (`motion/react`) | `AnimatePresence mode="popLayout"`, `prefers-reduced-motion` support |
| **Visualization and UI** | Hand-rolled SVG · Hand-rolled combobox · Lucide React | No heavy chart or menu libraries |
| **Fonts** | Space Grotesk · JetBrains Mono · Inter | Self-hosted variable `.woff2` fonts (0 external requests) |
| **Export** | `html-to-image` | Dynamic import only when sharing a card |
| **PWA** | `vite-plugin-pwa` · Workbox | Asset precache (`latin` subsets) + `NetworkFirst` on `/api/` |
| **Backend / API** | Vercel Serverless · Express 4 (local dev) | Helmet, compression and `express-rate-limit` (30 req/min locally) |
| **Analytics** | PostHog (`posthog-js`) | Deferred loading via `requestIdleCallback`, only if `VITE_POSTHOG_KEY` exists |

---

## ⚡ Performance

Measured in headless Chromium (`390×844`):

| Metric | Before | Current | Improvement |
| :--- | ---: | ---: | :---: |
| Initial `DashboardTab` chunk (gzip) | 47.2 kB | **9.5 kB** | **−80 %** |
| `HistoryTab` chunk (gzip) | 108.8 kB | **5.9 kB** | **−95 %** |
| Total critical path (gzip) | 159.8 kB | **122.3 kB** | **−23 %** |
| Service Worker precache | 992 KiB | **657 KiB** | **−34 %** |
| Scroll fluidity | 46.8 FPS | **60.4 FPS** | **+29 %** |
| Main number stabilization | 3.15 s | **0.52 s** | **−83 %** |

---

## 💻 Local development

### Prerequisites
- **Node.js** 20 or higher (Node 22 LTS recommended)
- **npm** (the project's only package manager)

### Installation and startup

```bash
git clone https://github.com/reimen-r/Venrate.git
cd Venrate
npm install
npm run dev
```

The app will be available at `http://localhost:3000` (bound to `0.0.0.0` so it can be tested from mobile devices on the same local network).

### Available scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts the Express server + Vite middleware on port `3000` |
| `npm run lint` | Runs strict TypeScript type checking (`tsc --noEmit`) |
| `npm run build` | Full local build: Vite SPA + function bundle + `dist/server.cjs` |
| `npm run build:vercel` | Production build for Vercel (static SPA + `api/rates.js`) |
| `npm run bundle:function` | Bundles `shared/vercel-handler.ts` → `api/rates.js` with esbuild |
| `npm run start` | Serves the local production build (`node dist/server.cjs`) |
| `npm run clean` | Removes local build artifacts (`dist/`) |

### Environment variables

No variable is required to run the app locally. See `.env.example`:

| Variable | Environment | Description |
| :--- | :--- | :--- |
| `PORT` | Local | Express server port (default `3000`) |
| `VITE_POSTHOG_KEY` | Client (optional) | PostHog project key; if omitted, the SDK is excluded from the bundle |
| `WARM_URL` | GitHub Actions | Full `/api/rates` URL used by the `keep-warm.yml` workflow |

---

## 📁 Project structure

```text
Venrate/
├── api/
│   └── rates.js                     # Serverless function bundled for Vercel
├── public/
│   ├── manifest.json                # Static PWA manifest
│   ├── favicon.svg / logo.svg       # Visual identity and OpenGraph meta
│   └── icon-{192,512}.png
├── screenshots/                     # Banner and app screenshots
├── shared/
│   ├── rates.ts                     # Shared rate fetching and validation logic
│   └── vercel-handler.ts            # /api/rates serverless handler
├── src/
│   ├── assets/fonts/                # Self-hosted variable .woff2 fonts
│   ├── components/                  # Lazy tabs (Dashboard, History, Alerts, Settings) and UI
│   ├── lib/
│   │   ├── analytics.ts             # Lazy PostHog initialization
│   │   ├── notifications.ts         # Native notifications and vibration
│   │   └── rateHistory.ts           # Local persistence of real observations (15 days)
│   ├── App.tsx                      # Global state, single-flight polling and alerts
│   ├── constants.ts                 # Intervals and configuration thresholds
│   ├── index.css                    # Tailwind CSS 4 + Aurora Night design system
│   ├── main.tsx                     # React entrypoint + ErrorBoundary + MotionConfig
│   └── types.ts                     # TypeScript type definitions
├── server.ts                        # Express server for local development and smoke tests
├── vercel.json                      # Build, security headers and cache configuration
└── vite.config.ts                   # Vite, PWA and chunk preload configuration
```

---

## ▲ Deployment

The project is configured to deploy automatically on **Vercel** via `vercel.json`:

- **Build command:** `npm run build:vercel` (generates `dist/` for the CDN and refreshes `api/rates.js`, avoiding exposure of the local Express server in the public directory).
- **HTTP security:** `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` and `Permissions-Policy` headers, plus 1-year immutability for `/assets/*`.
- **Automatic keep-warm:** the [`.github/workflows/keep-warm.yml`](.github/workflows/keep-warm.yml) workflow pings `/api/rates` every 5 minutes using the `WARM_URL` GitHub Actions secret or variable to keep the cache warm.

```bash
# Manual production deployment with the Vercel CLI
vercel --prod
```

---

<div align="center">
  <sub>Venrate · Venezuelan Currency Monitor</sub>
</div>
