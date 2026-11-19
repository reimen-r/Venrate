# Venrate — Venezuelan Exchange Rate Monitor

PWA that tracks Venezuelan exchange rates (BCV USD/EUR + Binance P2P USDT). React 19 + Vite 6 SPA, Tailwind CSS 4, dual runtime: Express dev server (`server.ts`) and Vercel serverless (`shared/vercel-handler.ts` → bundled `api/rates.js`). **npm only** (no `bun.lock`).

## Project docs (read the right one)

| File | Holds |
|---|---|
| **`RULES.md`** | Non-negotiable invariants + pre-merge checklist. **Authoritative over this file where they overlap.** |
| `MEMORY.md` | Durable context: *why* the code is like this, decisions already taken. |
| `architecture.md` | How it is wired (client ⇄ edge ⇄ serverless ⇄ upstreams). |
| `design-system.md` | Aurora Night tokens, components, motion spec. |
| `PRD.md` | Product requirements. `TASK.md` = work board. |

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Dev server: `tsx server.ts` (Express + Vite middleware), default `PORT=3000`, binds `0.0.0.0` |
| `npm run build` | Full local build: `vite build` + `bundle:function` + esbuild `server.ts` → `dist/server.cjs` |
| `npm run build:vercel` | Vercel build: `vite build` + `bundle:function` only (NO `dist/server.cjs` — `dist/` is public CDN output) |
| `npm run bundle:function` | esbuild-bundles `shared/vercel-handler.ts` → `api/rates.js` (ESM, `--packages=external`) |
| `npm run start` | Production smoke test: `node dist/server.cjs` (local only) |
| `npm run lint` | Type check: `tsc --noEmit` — **the only automated check** (no test runner) |
| `npm run clean` | Removes `dist/` + `server.js` only — **never delete `api/rates.js`** |

Verify with `npm run lint && npm run build`, then a browser check. **No test framework exists** — UI changes are verified by driving a real browser (Playwright/Chromium) and asserting `document.documentElement.scrollWidth === window.innerWidth` at 321/375 px. Don't add a test runner without being asked. Don't commit unless explicitly asked (`git status`/`git diff`/`git log --oneline -10` first, stage intentionally).

## Architecture

- **Dual runtime**: `shared/rates.ts` holds ALL rate-fetching logic, imported by BOTH `server.ts` (Express dev local) and `shared/vercel-handler.ts` (Vercel serverless). **Never fork the logic** — change it only in `shared/rates.ts`.
- **Vercel**: static SPA from CDN via `vercel.json` (`vite build` → `dist/`); `/api/rates` is a Node serverless function from `shared/vercel-handler.ts`, esbuild-bundled by the buildCommand to `api/rates.js` (ESM, `--packages=external`; Vercel only routes `/api/*` to `.js`/`.ts` — `.cjs` is NOT detected). `api/rates.js` is **tracked in git** (Vercel detects functions from the pre-build tree, so git deploys need it present; the buildCommand re-bundles a fresh copy on every deploy so the committed artifact can't go stale) — **never edit it directly**.
  - **NO SPA fallback rewrite by design** (tabs are state; SW handles offline navigation). A catch-all `/(.*) → /index.html` turns missing assets into 200 HTML (soft-404), breaking stale-SW chunk loads. Offline navigation is covered by the SW's `NavigationRoute`.
  - **Never bundle `dist/server.cjs` into the Vercel build** — `dist/` is the public CDN dir and the bundle + sourcemap leak the full server source.
  - Hobby crons are 1×/day (`vercel.json` crons). Real keep-warm is `.github/workflows/keep-warm.yml` (pings `/api/rates` every 5 min; needs the `WARM_URL` secret). Verify with `gh workflow run keep-warm.yml`, not by waiting.
- **Express (dev local only)**: serves the SPA from `dist/` + `/api/rates`. 5-min in-memory cache (`CACHE_TTL`), 30 req/min rate limit, SWR refresh + background pre-warm on startup. Helmet has CSP/COEP disabled. Static: `/assets` 1y immutable, `sw.js` + `index.html` no-cache.
- **`/api/rates`**: GET/HEAD only. Returns the **pre-serialized** cache string via `res.send()` — never `res.json()` on the hot path (re-serializing per request is wasted work). `Content-Type` is set once. HEAD returns 200 + headers with no body — monitoring tools (UptimeRobot, `curl -I`) otherwise report the API as down.
  - Cache headers: Vercel → `public, max-age=30, s-maxage=300, stale-while-revalidate=600`; Express (dev) → `public, max-age=30, stale-while-revalidate=300`. The Vercel header is set **after** `resolveJson()` returns so the fallback flag can switch it to `no-store`. Vercel strips `s-maxage`/`stale-while-revalidate` from the browser-visible response — verify edge caching via `x-vercel-cache: HIT` + growing `age`, not the public header.
  - `isFallback: true` payloads get `Cache-Control: no-store` — estimated rates must not sit in the edge cache.
- **PWA**: vite-plugin-pwa with autoUpdate; workbox precaches all assets (woff2 included, but only the `latin` subsets — `globIgnores` excludes `latin-ext`/`greek`) + NetworkFirst for `/api/`. The manifest is the static hand-edited `public/manifest.json` (`manifest: false` in VitePWA) — edit the file, not the Vite config.
- **Code Splitting**: all tabs are `React.lazy()`. Named exports need the `.then(m => ({ default: m.X }))` wrapper — `React.lazy` requires a default export. The `DashboardTab` chunk is `modulepreload`'d into `index.html` by the `preloadDashboardChunk` Vite plugin (same plugin injects `<link rel="preload" as="font">` for the 3 `latin` fonts). After the first load, `App.tsx` prefetches History/Alerts/Settings (~2 s idle).
- **Tab transitions use `AnimatePresence mode="popLayout"`**: with `mode="wait"` the incoming tab isn't mounted until the outgoing one finishes exiting, so the exit animation is dead time. `popLayout` pops the exiting tab out of flow and mounts the new one immediately — ~17 ms click → rendered, no layout shift. Enter 0.18 s / exit 0.09 s.
- **Error Boundary**: `react-error-boundary` wraps `<App />` in `main.tsx`.
- **Key files**: `src/App.tsx` (state hub), `src/components/` (tabs + shared), `src/lib/notifications.ts` (native notifications), `src/lib/analytics.ts` (PostHog, lazy), `src/constants.ts`, `src/types.ts`, `src/assets/fonts/` (self-hosted woff2), `src/components/RateChart.tsx` (SVG chart).

## Performance & Bundling

- **PostHog must stay lazy**: `analytics.ts` dynamic-imports `posthog-js` inside `requestIdleCallback` (fallback `setTimeout` 3 s). A static top-level import pulls ~85 kB gz into the critical path. It only initializes if `VITE_POSTHOG_KEY` is set, and when the key is absent Vite **tree-shakes PostHog entirely** — don't panic when the posthog chunk is missing from `dist/assets/`.
- **No heavy UI libraries.** `@headlessui/react` cost 396 kB raw / ~110 kB gzip (floating-ui + react-aria + react-stately) for a 4-option menu; `recharts` cost ~1.2 MB raw (redux + d3 + immer) for one chart. Both were replaced by hand-rolled components (`CurrencySelect.tsx`, `RateChart.tsx`). **Don't reintroduce them.**
- **Fonts are self-hosted** in `src/assets/fonts/` as variable woff2 (latin / latin-ext / greek), declared with `@font-face` in `index.css`. One file per subset covers every weight → 8 files replace the 68 Google Fonts served. **There is no Google Fonts request at all** — don't add one back.
- **`html-to-image` is a dynamic `import()`** inside `handleShareAsImage`; a static import puts ~34 kB in the initial DashboardTab chunk for a feature used once per session.
- **`build.target: 'esnext'`** — assumes modern browsers; don't lower it without a reason.
- Current sizes (gzip): critical path **122 kB** (index 112.8 + DashboardTab 9.5), HistoryTab 5.9, SW precache 657 KiB. Re-measure with `npm run build` before claiming a regression.

## Rate Fetching (`shared/rates.ts`) — hard-earned

- **er-api is the PRIMARY source** for BCV USD/EUR. The monitor scrape (`monitordedivisavenezuela.com`) is only a *filler* and Binance P2P comes from `usdt.com.ve`. A scrape must never override valid er-api data.
- **er-api needs TWO calls — do NOT derive EUR/VES from the USD response.** `rates.VES / rates.EUR` looks equivalent but er-api's endpoints are internally inconsistent: on 2026-10-19 `/latest/USD` reported `rates.EUR = 0.890861` (implying 989.01 VES/EUR) while `/latest/EUR` reported 991.16 — and the independent monitor scrape confirmed **991.16**. Deriving it caused a 0.22 % error in the BCV EUR rate. The two calls are concurrent, so the extra request costs no wall-clock time.
- **All four sources resolve in ONE `Promise.all`** (er-api USD + er-api EUR + usdt.com.ve + monitor scrape); precedence is applied *after* they resolve. They used to run in two sequential groups, doubling cold-start latency. Cold start is now ~6 s max (410 ms with warm upstreams).
- **er-api updates daily, not live** (`time_next_update_utc` is ~24 h out). It is the authoritative BCV *reference*, not a tick feed. The P2P rate from usdt.com.ve is the live one.
- **usdt.com.ve exposes more than `usdtRate`**: the page also carries `bcvRate` (same value as er-api), `buyRate`, `sellRate` and its own `brecha` (the gap %, which matches the app's spread calc). The app uses `usdtRate` (the mid), not the buy/sell edges. **Round the scraped value to 2 decimals** — the raw field can carry 4 (`1008.9995`) and it leaked into the UI.
- **`isPlausible()` is mandatory on every incoming value** (500–1500 VES). The monitor emits corrupt 10×-smaller values (`68` instead of `773`) that previously overwrote good data. A value outside the range must never reach the cache.
- **`change` is real, and measured from the last time the rate MOVED** (`changeVs()`, not raw `pctChange`): the cache refreshes every 5 min but the BCV rate only moves every ~2 days, so comparing against the previous *cache entry* reset the badge to `+0.00 %` minutes after the real move — the user never saw it. `changeVs()` carries the already-reported change forward while the price is unchanged and re-bases it on the next move. The previous `RateEntry` (`{ price, change }`) already holds both values, so no extra state is needed. The badges carry a `title="Cambio desde la última actualización oficial de la tasa"` tooltip explaining the semantics.
- **The `isFallback` payload must never be cached and must be surfaced**: when every source fails, `fetchRates()` returns random-walk *estimates*. The server sends `Cache-Control: no-store` for fallback payloads and the `TopAppBar` shows `ESTIMADO` / `ESTIM.` (amber) instead of `EN VIVO`.
- **Every outbound fetch needs `signal: AbortSignal.timeout(6000)` AND `redirect: 'error'`** — copy the pattern. Timeout: a hung upstream wedges the refresh for ~5 min. Redirects: SSRF surface.
- **Both scrapers MUST hit the `www.` host** (`https://www.usdt.com.ve`, `https://www.monitordedivisavenezuela.com`). The apex domains 307/308 → `www.`, which trips `redirect: 'error'`; when the scrapes fail the API supplies margin-computed P2P/parallel (`bcvUsd * 1.1911` / `* 1.1769`) as fallback values. The API marks margin-computed P2P with `estimated: true`. Symptom: no "Successfully scraped" line in the deploy logs.
- `trust proxy` only matters on Express (dev local behind LAN proxies) — it keys the 30 req/min limiter on the real client IP. The Vercel function has no per-IP limit (the edge absorbs DDoS); **don't port express-rate-limit there**, it's per-instance and useless serverless.

## Client fetch layer (`App.tsx`) — hard-earned

- **Single-flight guard**: `inFlightRef` makes `updateRatesFromApi` a no-op while a request is in flight. The poll timer, the `visibilitychange` listener and the manual refresh can land in the same window; without the guard they stacked up and raced on `setRates`.
- **Burst rate limit**: `MIN_FETCH_GAP_MS` (15 s) blocks back-to-back refreshes from tab switches. The manual refresh resets the gate (`lastFetchAtRef.current = 0`) so the button always hits the network.
- **The polling effect must NOT depend on `isOffline`** — it reads connectivity through `isOfflineRef`. When it was a dependency, every online/offline transition tore down the interval and fired a duplicate request.
- **Per-attempt timeout**: `AbortController` + `FETCH_TIMEOUT_MS` (10 s), so a hung edge can't leave the spinner running forever. Retries back off (`API_RETRY_DELAY * attempt`).
- **Rate provenance**: `checkedAt` is the time the server serialized the observation, and `source` identifies the provider for each confirmed rate. The client labels results `Consultada`, `Guardada`, or `Estimada`. Offline startup can make one request through an active service worker to recover cached rates. Workbox's `verified-rates` cache requires the `X-Venrate-Cacheable: yes` response header, which full fallback responses omit.
- **Rates keep their identity when unchanged**: `setRates` maps to the *same objects* when values are identical, so `displayedRates` stays memoized and consumers can reuse unchanged rate objects. History reads observations separately.
- **State updaters must stay pure**: toasts fire *outside* `setState` updaters (via `alertsRef` / `widgetRateIdsRef` for the current value). Side effects inside an updater double-fire under StrictMode.

## Design System (Aurora Night)

- Theme tokens are Tailwind 4 `@theme` CSS variables — always semantic classes: `text-on-surface` (never `text-white`), `text-primary` / `text-secondary` / `text-tertiary` / `text-success` / `text-warning` / `text-error`, `border-primary/20`, `bg-primary/10`. Hardcoded hex / `text-cyan-400` / `text-emerald-400` etc. break light mode (full list in `RULES.md` §4.1).
- Glass utilities `glass` / `glass-strong` / `glass-card` live in `index.css`. Content panels → `glass-card`; fixed chrome → `glass-strong`. **Don't hand-roll `backdrop-filter`.**
- **Aurora orbs use `filter: blur(32px)`** (24px ≤768 px, 16px ≤640 px). The gradients are already soft, so the old `blur(80px)` was pure cost — it cost ~11 FPS scrolling because the filter re-rasterises a viewport-sized layer on every composite. Visually identical at 32 px.
- Fonts: `font-display` (Space Grotesk) headings · `font-mono` (JetBrains Mono) data · `font-sans` (Inter) body.
- Dark/light: `html.dark` (default) / `html.light`, toggled in `App.tsx`; token overrides live in the `html.light { … }` block in `index.css`.
- `@media (prefers-reduced-motion: reduce)` neutralizes all animations and hides the aurora orbs.
- Scrollbars are hidden globally (`scrollbar-width: none` + `*::-webkit-scrollbar { display: none }`). **Don't reintroduce styled scrollbars**; the page still scrolls. `.no-scrollbar` exists for inner containers.
- **Never `space-y-*` together with negative margins on the same element**: `space-y-*` compiles to `:where(& > :not(:last-child))` (specificity 0,1,0), so a later negative-margin utility wins the cascade. It already overlapped the calculator swap button on mobile. Put negative margins on a wrapper that is not a `space-y` child.

## Mobile & Responsive

- **Safe areas**: `.pt-safe` / `.pb-safe` wrap `env(safe-area-inset-*)`. Established pattern: `TopAppBar` → `pt-safe`; `BottomNavBar` → `pb-safe`; `main` → `pt-[calc(6rem+env(safe-area-inset-top,0px))]`; root → `pb-[calc(7rem+env(safe-area-inset-bottom,0px))]`; toast → `bottom-[calc(7rem+…)]`; offline banner → `top-[calc(4rem+…)]`. Any new fixed/overlay element needs the same treatment.
- **TopAppBar status**: shows consultation time and the global state (`CONSULTA`, `GUARDADAS`, `ESTIMADO`, or `SIN DATOS`). Below `sm` it uses the compact time and `ESTIM.` for a full fallback. The dashboard also shows the status of individual rates.
- **CurrencySelect on mobile**: the button shows only the currency code under `sm` (full names like "USD BCV (Oficial)" squeeze the row); the options panel is `right-0` + `max-w-[80vw]`.
- **Touch**: `.touch-min` (44×44 min) applies under 640 px; buttons globally get `touch-action: manipulation` (kills the 300 ms tap delay).
- **Never fixed px widths on the share card**: `ShareableConversionCard` is `w-full max-w-sm` — a fixed `w-[320px]` overflowed 320–375 px screens.
- **Dashboard grids**: the calculator/analysis pair is `grid-cols-1 sm:grid-cols-2 lg:grid-cols-5` with `lg:col-span-3` / `lg:col-span-2` children — keep the col-spans in sync with the parent. The hero card stays single-column until `lg` (`text-7xl` doesn't fit two columns at `md`).
- `public/manifest.json` is `"orientation": "any"` (locked rotation hurt landscape tablets).
- The dev server binds `0.0.0.0`, so `PORT=3001 npm run dev` is testable from a phone on the LAN.

## Animation Conventions

- Page transitions: `AnimatePresence mode="popLayout"` in `App.tsx`, keyed on `activeTab` (enter 0.18 s / exit 0.09 s, ease `[0.32, 0.72, 0, 1]`).
- `layoutId` morphing for continuity: bottom navigation selection (`nav-pill`) and history timeframe (`time-pill`). `MotionConfig reducedMotion="user"` applies across the app.
- Staggered entrance per tab: `containerVariants` + `itemVariants` (spring, stagger 0.04 s).
- Toasts: spring entrance/exit + a `motion.div` width 100 %→0 % progress bar over `TOAST_DURATION`.
- `Background`: fixed `-z-10`, pointer-events-none, aurora orbs with CSS keyframe drift; pauses orb/grain animations via `.aurora-paused` when the tab is hidden (`visibilitychange` in `Background.tsx`).

## State Persistence (localStorage)

| Key | Type | Set in |
|-----|------|--------|
| `venrate-alerts` | `PriceAlert[]` | Loaded on mount, saved on every change |
| `venrate-intelligent-alerts` | `IntelligentAlerts` | Loaded on mount, saved on every change |
| `isCompactView` | boolean | Saved on toggle |
| `isEqualizedToBcv` | boolean | Saved on toggle |
| `venrate-theme` | `dark` or `light` | Loaded and saved in `App.tsx` |
| `venrate-rate-history-v1` | `RateObservation[]` | Read and written through `src/lib/rateHistory.ts` |
| `venrate-widgets` | `string[]` (rate ids) | Lifted to `App.tsx`, saved on toggle |

Ajustes → "Restaurar alertas iniciales" asks for confirmation, then replaces the saved price alerts with defaults and resets the stored intelligent-alert preferences. Theme, widgets and local rate history are separate.

## Components with Quirks

- **`AnimatedNumber`**: spring count-up on a single `useMotionValue` + `animate()` + `useTransform`. Requires the `value` prop to change to re-animate. Snap-displays (no spring) when `|value - current| < 0.01` to avoid churn on negligible deltas. **HARD-EARNED: `animate()`'s public API takes `duration` in SECONDS** (same unit as `transition={{duration}}`) — passing ms clamps to the 10 s max and the number crawls for 10 s. The `Intl.NumberFormat` is cached per precision: `toLocaleString` with options builds a new formatter on every call, and this runs every animation frame.
- **`CurrencySelect`**: hand-rolled combobox (native `<select>` can't render icons). Emoji flags (`🇺🇸🇪🇺🇻🇪`) + a green `₮` badge for USDT. Keyboard: `ArrowUp/Down` + `Enter` + `Escape`, with `role="combobox"` / `role="listbox"` / `role="option"`. The `excludeId` prop is optional and currently unused (DashboardTab guards same-currency by swapping instead).
- **`DashboardTab`**: visible rates follow `widgetRateIds`. Each rate offers **Convertir**, which selects the source currency, preserves the amount and focuses the origin input. Selecting the current destination as the source swaps currencies. Compact view reduces spacing in Inicio. The result lists the status of each rate used, with server consultation time in Caracas when available. Quick amounts and **Limpiar** are grouped in a native disclosure. Brecha states direction and VES per unit, with a magnitude scale that expands beyond 10%.
- **`ShareableConversionCard`**: the capture includes the conversion's rate statuses and consultation time. Keep the PNG export via lazy `html-to-image` and use Web Share with download as a fallback.
- **`HistoryTab` and `RateChart`**: show real observations collected on this device while Venrate is open. The client records fresh, sourced observations from `/api/rates`, excludes estimated values, deduplicates by rate and server timestamp, and retains a rolling seven days. There is no server backfill. The SVG displays one currency, uses real timestamp spacing, and breaks the line after gaps over 15 minutes. Touch selects a point, and the native range control exposes its value to keyboard and assistive technology. Daily disclosures use first, last, maximum and minimum **observed** values.
- **`AlertsTab`**: previews the selected rate and threshold, validates positive amounts with up to two decimals, rejects duplicate conditions and saves immediately. `App.tsx` evaluates crossings on consulted rates while the app is open. Notification permission is requested from an explicit button in Alertas or Ajustes. Intelligent-alert preferences have no trigger logic.
- **`SettingsTab`**: accessible switches for theme, compact view and USDT equalization. Inline checkboxes apply immediately and keep at least one rate visible. Equalization affects displayed USDT and conversions. History and price alerts use the underlying observed rates.
- **`BottomNavBar`**: fixed, full-width, edge-to-edge `glass-strong` bar. Its theme surface has **95% opacity** via `.bottom-tab-bar`, with a solid surface when reduced transparency or increased contrast is requested. The four destinations have equal-width hit areas. Only the selected item uses the accent on both icon and label and exposes `aria-current="page"`. Keep `viewport-fit=cover` and `pb-safe` on the bar so its background extends behind the bottom inset.
- **`TopAppBar`**: scroll-aware elevation, rAF-throttled scroll listener, hoisted `Intl.DateTimeFormat` (never call `toLocaleTimeString` with options in render — it rebuilds a formatter every time). Live pulse dot via CSS `animate-ping`; refresh spinner via `motion.div rotate 360 infinite linear`.

## VES Formatting (Calculator Inputs) — hard-earned

Locale-aware `es-VE` (dot thousands, comma decimal) in `DashboardTab.tsx`:
- Helpers: `formatVES` (2 decimals, display), `formatVESInput` (0–6 decimals, editing init), `parseVES` (strips dots, comma→dot, `parseFloat`).
- Dynamic type: VES → `type="text" inputMode="decimal"`; USD/EUR/USDT → `type="number" step="0.01"`.
- **Format-on-blur (critical)**: a focused VES input shows the raw typed text (`fromRaw`/`toRaw`); on blur it formats to `formatVES`. **Do NOT format live on every keystroke** — the old code did and swallowed digits (typing "12" produced "1,00" because the forced `,00` suffix became a rounded decimal). `resetVesEdit()` clears the raw/focus state on swap and currency change.
- Result decimals: the non-VES result shows `parseFloat(convertedAmount.toFixed(convertedAmount < 1 ? 4 : 2))` — 4 decimals for sub-1 results (1 Bs → 0.0013 USD), 2 otherwise, so small conversions don't display `0.00`.

## Critical Gotchas

### Lazy loading with named exports
```tsx
const DashboardTab = lazy(() => import('./components/DashboardTab').then(m => ({ default: m.DashboardTab })));
```

### Environment keys

Only three env vars are read: `VITE_POSTHOG_KEY` (`src/lib/analytics.ts`), `PORT` and `NODE_ENV` (`server.ts`). `vite.config.ts` also honors `DISABLE_HMR=true`. The old AI-Studio leftovers (`@google/genai`, `sharp`, `metadata.json`, `GEMINI_API_KEY`/`APP_URL`) were removed in the Vercel migration — **don't reintroduce or "wire up" a Gemini integration.**

### Package manager

**npm only.** `bun.lock` is gitignored and Vercel would auto-detect it and switch package managers.

### Deploy flow

- GitHub auto-deploys on push to `main` (Vercel project `venrate`, `reimen-rs-projects`). `vercel.json` drives build/headers/crons. `VITE_POSTHOG_KEY` is set in Vercel Project Settings > Environment Variables and requires a redeploy after changing.
- Keep-warm: Hobby cron is only daily; real keep-warm is `.github/workflows/keep-warm.yml` (every 5 min) and needs the `WARM_URL` secret/var set to the full `/api/rates` URL. Scheduled runs can lag/skip — verify with `gh workflow run keep-warm.yml`, not by waiting.
- **No SPA fallback rewrite by design** (tabs are state; SW handles offline navigation). **Don't add** `/(.*) -> /index.html`.

### Repo hygiene

- No `opencode.json` / `.cursor` rules / extra instruction files in repo; `AGENTS.md`, `RULES.md`, `MEMORY.md`, `architecture.md`, `design-system.md` are the main guidance sources.
- **Stray `.zip` files break glob/grep tooling — delete them if they appear.**
- **Sentry**: if `VITE_SENTRY_DSN` is set, Sentry initializes after the React root renders (see `src/main.tsx`). DSN is configured in Vercel Project Settings > Environment Variables; changing it requires a redeploy. Without the DSN, Sentry is not activated and the critical path is unaffected.