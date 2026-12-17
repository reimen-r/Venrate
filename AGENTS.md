# Venrate — Venezuelan Exchange Rate Monitor

PWA tracking Venezuelan exchange rates (BCV USD/EUR + Binance P2P USDT). React 19 + Vite 6 SPA, Tailwind CSS 4, dual runtime: Express dev server (`server.ts`) and Vercel serverless (`shared/vercel-handler.ts` → bundled `api/rates.js`). **npm only** (no `bun.lock` — gitignored; Vercel would auto-detect it and switch package managers).

## Project docs (read the right one)

| File | Holds |
|---|---|
| **`RULES.md`** | Non-negotiable invariants + pre-merge checklist. **Authoritative over this file where they overlap.** |
| `MEMORY.md` | Durable context: *why* the code is like this, decisions already taken. |
| `architecture.md` | How it is wired (client ⇄ edge ⇄ serverless ⇄ upstreams). Some history here is stale — trust code/config over it. |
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

Verify with `npm run lint && npm run build`, then a browser check. **No test framework exists** — UI changes are verified by driving a real browser (Playwright/Chromium) and asserting `document.documentElement.scrollWidth === window.innerWidth` at 321/375 px, on both sides of the 1024 px desktop breakpoint, and at 200 % text zoom (rem-based widths like `max-w-[12rem]` overflow there unless capped with `min(…,100%)`). Don't add a test runner without being asked. Don't commit unless explicitly asked (`git status`/`git diff`/`git log --oneline -10` first, stage intentionally).

## Architecture & deploy

- **Dual runtime**: `shared/rates.ts` holds ALL rate-fetching logic, imported by BOTH `server.ts` (Express, local only) and `shared/vercel-handler.ts` (Vercel serverless). **Never fork the logic** — change it only in `shared/rates.ts`.
- **Vercel**: static SPA from CDN via `vercel.json` (`vite build` → `dist/`); `/api/rates` is a Node serverless function from `shared/vercel-handler.ts`, esbuild-bundled by the buildCommand to `api/rates.js` (ESM, `--packages=external`; Vercel only routes `/api/*` to `.js`/`.ts` — `.cjs` is NOT detected). `api/rates.js` is **tracked in git** (Vercel detects functions from the pre-build tree, so git deploys need it present; the buildCommand re-bundles a fresh copy on every deploy) — **never edit it directly**.
- **NO SPA fallback rewrite by design** (tabs are state; SW handles offline navigation). A catch-all `/(.*) → /index.html` turns missing assets into 200 HTML (soft-404), breaking stale-SW chunk loads. **Don't add one.** Offline navigation is covered by the SW's `NavigationRoute`.
- **Never bundle `dist/server.cjs` into the Vercel build** — `dist/` is the public CDN dir and the bundle + sourcemap leak the full server source.
- Push to `main` auto-deploys via Vercel (`vercel.json` drives build/headers/crons). Hobby crons are 1×/day; real keep-warm is `.github/workflows/keep-warm.yml` (pings `/api/rates` every 5 min; needs the `WARM_URL` secret **or** variable set to the full `/api/rates` URL). Verify with `gh workflow run keep-warm.yml`, not by waiting.
- **Express**: non-production serves the SPA via Vite middleware (source, HMR unless `DISABLE_HMR=true`); production serves `dist/` (`/assets` 1y immutable, `sw.js` + `index.html` no-cache; local prod has a catch-all `app.get('*')` → `index.html` — pre-existing local-only behavior, **don't copy it to Vercel**). 5-min in-memory cache (`CACHE_TTL`), 30 req/min rate limit, SWR refresh + background pre-warm on startup. Helmet CSP/COEP disabled. `trust proxy` keys the limiter on the real client IP behind LAN proxies — **don't port express-rate-limit to the Vercel function** (per-instance, useless serverless; the edge absorbs DDoS).
- **`/api/rates`**: GET/HEAD only (HEAD = 200 + headers, no body — otherwise monitors/`curl -I` report it down). Returns the **pre-serialized** cache string via `res.send()` — never `res.json()` on the hot path. Cache headers: Vercel → `public, max-age=30, s-maxage=300, stale-while-revalidate=600`; Express → `public, max-age=30, stale-while-revalidate=300`. The Vercel header is set **after** `resolveJson()` returns so fallback/stale responses can switch to `no-store` — estimated/stale rates must not sit in the edge cache. Vercel strips `s-maxage`/`stale-while-revalidate` from the browser-visible response; verify edge caching via `x-vercel-cache: HIT` + growing `age`.
- **PWA**: vite-plugin-pwa `autoUpdate`; workbox precaches all assets (woff2 included, but only `latin` subsets — `globIgnores` excludes `latin-ext`/`greek`) + NetworkFirst for `/api/`. Manifest is the static hand-edited `public/manifest.json` (`manifest: false` in VitePWA, `"orientation": "any"`) — edit the file, not the config.
- **Code splitting**: all tabs are `React.lazy()` with the named-export wrapper (see Gotchas). The `DashboardTab` chunk is `modulepreload`'d into `index.html` by the `preloadDashboardChunk` Vite plugin (same plugin injects `<link rel="preload" as="font">` for the 3 `latin` fonts). After first load, `App.tsx` prefetches History/Alerts/Settings (setTimeout 2 s after initial load).
- **Tab transitions use `AnimatePresence mode="popLayout"`** (enter 0.18 s / exit 0.09 s, ease `[0.32, 0.72, 0, 1]`): `mode="wait"` wouldn't mount the incoming tab until the outgoing exits, making the exit dead time. **Error Boundary**: `react-error-boundary` (+ `MotionConfig reducedMotion="user"`) wraps `<App />` in `main.tsx`.
- **Key files**: `src/App.tsx` (state hub), `src/components/` (tabs + shared), `src/lib/notifications.ts`, `src/lib/analytics.ts` (PostHog, lazy), `src/lib/rateHistory.ts`, `src/constants.ts`, `src/types.ts`, `src/assets/fonts/`, `src/components/RateChart.tsx` (hand-rolled SVG chart).

## Rate fetching (`shared/rates.ts`) — hard-earned

- **er-api is PRIMARY** for BCV USD/EUR; the monitor scrape (`monitordedivisavenezuela.com`) is only a *filler* (must never override valid er-api data). Binance P2P comes **directly from Binance** (see below), with the `usdt.com.ve` scrape only as fallback.
- **er-api needs TWO calls — do NOT derive EUR/VES from the USD response** (`rates.VES / rates.EUR`): the endpoints are internally inconsistent (2026-10-19: `/latest/USD` implied 989.01 VES/EUR, `/latest/EUR` + monitor scrape confirmed 991.16 — deriving caused a 0.22 % error). The calls run concurrently, so no wall-clock cost.
- **All sources resolve in ONE `Promise.all`** (er-api USD + er-api EUR + Binance P2P direct + monitor scrape); precedence is applied *after* they resolve. er-api updates daily (`time_next_update_utc` ~24 h out): authoritative BCV *reference*, not a tick feed. The P2P rate is the live one.
- **Binance P2P direct**: `POST https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search` (the legacy `v2/f2c/buy|sell` endpoints 403 from datacenter IPs; `friendly` answers with browser-like headers — Origin/Referer/User-Agent as in `shared/rates.ts`). Price = mean of the per-side **medians** of the first 10 ads (BUY and SELL fetched concurrently; one side failing still yields a price), rounded to 2 decimals — medians shrug off outlier ads (a lone 1140 ask among 1087s). Fallback chain: Binance direct → `usdt.com.ve` scrape (`usdtRate` mid, **rounded to 2 decimals** — raw can carry 4, e.g. `1008.9995`; gets a shorter 3.5s timeout since Binance may already have burned ~6s and the cold-start client aborts at 10s) → margin estimate. `source` labels the winner (`Binance P2P` / `USDT.com.ve`).
- **`isPlausible()` is mandatory on every incoming value** (500–1500 VES). The monitor emits corrupt 10×-smaller values (`68` instead of `773`); an out-of-range value must never reach the cache. Never remove the guard (raise the range only with justification as VES revalues).
- **`change` is measured from the last time the rate MOVED** (`changeVs()`, not raw `pctChange`): cache refreshes every 5 min but BCV moves ~every 2 days, so comparing against the previous *cache entry* reset the badge to `+0.00 %` minutes after the real move. `changeVs()` carries the reported change forward while price is unchanged. Change badges carry `title="Cambio desde la última actualización oficial de la tasa"`.
- **Fallback payloads must never be cached and must be surfaced**: when every source fails, `fetchRates()` returns random-walk *estimates* served with `Cache-Control: no-store`; `TopAppBar` shows `ESTIMADO`/`ESTIM.` (amber) instead of `EN VIVO`.
- **Every outbound fetch needs `signal: AbortSignal.timeout(6000)` AND `redirect: 'error'`** — copy the pattern (hung upstream wedges refresh ~5 min; redirects are an SSRF surface).
- **Scrapers MUST hit the `www.` host** (`https://www.monitordedivisavenezuela.com`, and `https://www.usdt.com.ve` for the P2P fallback): apex domains 307/308 → `www.`, which trips `redirect: 'error'`; then margin-computed P2P/parallel (`bcvUsd * 1.1911` / `* 1.1769`, marked `estimated: true`) is supplied instead. Symptom: no "Successfully scraped"/"Binance P2P direct" line in deploy logs.

## Client fetch layer (`App.tsx`) — hard-earned

- **Single-flight guard**: `inFlightRef` makes `updateRatesFromApi` a no-op mid-request (poll timer + `visibilitychange` + manual refresh can land together and race on `setRates`). **Burst gate**: `MIN_FETCH_GAP_MS` (15 s) blocks back-to-back refreshes from tab switches; manual refresh resets it (`lastFetchAtRef.current = 0`).
- **The polling effect must NOT depend on `isOffline`** — it reads connectivity via `isOfflineRef` (depending on it tore down the interval and fired duplicate requests on every transition). Per-attempt timeout: `AbortController` + `FETCH_TIMEOUT_MS` (10 s); retries back off (`API_RETRY_DELAY * attempt`).
- **Provenance**: `checkedAt` = when the server serialized the observation; `source` = provider per confirmed rate. Client labels results `Consultada`/`Guardada`/`Estimada`. Offline startup may make one request through an active SW to recover cached rates; workbox's `verified-rates` cache requires the `X-Venrate-Cacheable: yes` header, which full fallback responses omit.
- **Rates keep identity when unchanged** (`setRates` reuses the same objects, so `displayedRates` stays memoized). **State updaters stay pure**: toasts fire *outside* `setState` updaters via `alertsRef`/`widgetRateIdsRef` — side effects inside an updater double-fire under StrictMode.

## Performance & bundling

- **PostHog stays lazy**: `analytics.ts` dynamic-imports `posthog-js` in `requestIdleCallback` (fallback `setTimeout` 3 s); a static import pulls ~85 kB gz into the critical path. It only initializes with `VITE_POSTHOG_KEY` set, and without the key Vite tree-shakes it entirely — don't panic when the posthog chunk is missing from `dist/assets/`.
- **No heavy UI libraries** (`@headlessui/react`, `recharts` were removed for hand-rolled `CurrencySelect`/`RateChart`; `recharts` alone cost ~1.2 MB raw). **Don't reintroduce them** — measure any new dependency in the chunk before adding.
- **Fonts are self-hosted** variable woff2 in `src/assets/fonts/`, `@font-face` in `index.css` — **no Google Fonts request at all**; don't add one back. **`html-to-image` is a dynamic `import()`** in `handleShareAsImage` (static import costs ~34 kB in DashboardTab for a once-per-session feature). **`build.target: 'esnext'`** — don't lower without reason. Bundle sizes drift: re-measure with `npm run build` before claiming a regression.

## Design system & mobile

- Semantic tokens only (Tailwind 4 `@theme` vars; full list in `RULES.md` §4.1): `text-on-surface` (never `text-white`), `text-primary/secondary/tertiary/success/warning/error`, `bg-primary/10`, `border-primary/20`. Hardcoded hex / `text-cyan-400` etc. break light mode. Dark/light is `html.dark` (default) / `html.light`, toggled in `App.tsx`; overrides live in the `html.light { … }` block in `index.css`.
- Glass: `.glass` / `.glass-strong` / `.glass-card` in `index.css` (content → `glass-card`, fixed chrome → `glass-strong`); **don't hand-roll `backdrop-filter`**. Aurora orbs use `filter: blur(32px)` (24 px ≤768, 16 px ≤640) — the old 80 px cost ~11 FPS scrolling for identical visuals. Fonts: `font-display` (Space Grotesk) headings · `font-mono` (JetBrains Mono) data · `font-sans` (Inter) body.
- Scrollbars hidden globally — **don't reintroduce styled scrollbars** (`.no-scrollbar` for inner containers). `@media (prefers-reduced-motion: reduce)` neutralizes animations/orbs. **Never `space-y-*` + negative margins on the same element** (`space-y` specificity 0,1,0; a later negative margin wins and overlaps — put negative margins on a non-`space-y` wrapper).
- Motion: `layoutId` morphing (`nav-pill`, `desktop-nav-pill`, `time-pill`), spring entrances (`containerVariants`/`itemVariants`, stagger 0.04 s), toast progress bar over `TOAST_DURATION`; `Background` pauses orb/grain via `.aurora-paused` when the tab is hidden.
- **Safe areas**: `.pt-safe`/`.pb-safe` wrap `env(safe-area-inset-*)` (TopAppBar, BottomNavBar, `main` top offset, root bottom, toast, offline banner all use `calc(... + env(...))`) — any new fixed/overlay element needs the same. Keep `viewport-fit=cover`. Touch: `.touch-min` (44×44) under 640 px; buttons get `touch-action: manipulation`.
- **Navigation is state, not routes** (`tab` in `App.tsx`; sections are `React.lazy`): at `≥1024 px` (`lg`) one section shows at a time with tabs inside `TopAppBar` (`aria-label="Secciones"`, `layoutId="desktop-nav-pill"`, alert badge) and `BottomNavBar` is hidden (`lg:hidden`); below `lg` the `BottomNavBar` (`aria-label="Navegación principal"`) drives it. Switching sections scrolls to top. Keep one section at a time on desktop (not a multi-column dashboard) and don't add URL routes.
- **Mobile is the compact base; `sm:`/`lg:` restore up**: card interiors use `p-3 sm:p-6`, card h3 `text-base sm:text-lg`, converter inputs `text-lg sm:text-xl`, hero rate `text-[clamp(1.75rem,9vw,4rem)] lg:text-[3.5rem]`, grid gaps `gap-4 sm:gap-6`. When adjusting density, shrink the base class and restore at `sm:`/`lg:` (not the reverse) so phones stay compact.
- Responsive quirks: `ShareableConversionCard` is `w-full max-w-sm` (fixed px widths overflow 320–375 px); dashboard calculator/analysis pair is `grid-cols-1 sm:grid-cols-2 lg:grid-cols-5` with `lg:col-span-3`/`2` children kept in sync (hero stays single-column until `lg`); dev server binds `0.0.0.0`, so `PORT=3001 npm run dev` is phone-testable on the LAN.

## State persistence (localStorage)

| Key | Type | Set in |
|-----|------|--------|
| `venrate-alerts` | `PriceAlert[]` | Loaded on mount, saved on every change |
| `venrate-intelligent-alerts` | `IntelligentAlerts` | Loaded on mount, saved on every change |
| `isCompactView` / `isEqualizedToBcv` | boolean | Saved on toggle |
| `venrate-theme` | `dark` \| `light` | Loaded/saved in `App.tsx` |
| `venrate-rate-history-v1` | `RateObservation[]` | Only via `src/lib/rateHistory.ts` |
| `venrate-widgets` | `string[]` (rate ids) | Lifted to `App.tsx`, saved on toggle |

Ajustes → "Restaurar alertas iniciales" (with confirmation) resets saved price alerts + intelligent-alert prefs only; theme, widgets and rate history are separate.

## Components with quirks

- **`AnimatedNumber`**: spring via one `useMotionValue` + `animate()` + `useTransform`; snap-displays when `|value − current| < 0.01`. **HARD-EARNED: `animate()` takes `duration` in SECONDS** — ms clamps to the 10 s max and the number crawls. Cache `Intl.NumberFormat` per precision (building one per frame is wasteful).
- **`CurrencySelect`**: hand-rolled combobox (native `<select>` can't render icons/flags); green `₮` badge for USDT; keyboard `ArrowUp/Down`+`Enter`+`Escape` with combobox/listbox roles. Under `sm` the button shows only the code; panel is `right-0` + `max-w-[80vw]`. `excludeId` is unused (DashboardTab swaps instead).
- **`DashboardTab`**: converter can price with a historical rate via the "Tasa del" selector (Hoy en vivo + last 15 Caracas calendar days, today resolving to its last observation; each leg resolves to its last observation that day or the most recent before it, carry-forward — days before the first observation render disabled "sin datos"; equalized USDT resolves via BCV obs; resolution is memoized on `observations` with precomputed Caracas day keys via `formatToParts` — never re-format day keys per render/keystroke, dense 15d history made that ~146ms/render) — the context line then shows per-leg historical stamps (legs carry-forwarding to different days are both shown; today's entry is labeled "última observación" to distinguish it from live Hoy) instead of live status. Visible rates follow `widgetRateIds`; per-rate **Convertir** selects source, preserves amount, focuses origin (selecting current destination swaps). Result lists each rate's status. Quick amounts/**Limpiar** live in a native disclosure; Brecha states direction + VES/unit, scale expands beyond 10 %.
- **`ShareableConversionCard`**: capture includes rate statuses + consultation time; keep lazy `html-to-image` PNG export with Web Share fallback.
- **`HistoryTab` / `RateChart`**: real observations recorded on-device only while Venrate is open — fresh, sourced, non-estimated `/api/rates` responses, deduped by rate+timestamp, **rolling 15 days retention, no server backfill** (older days simply have no data; the daily section shows the last 15 days and the chart toggle is 24h/7d/15d). SVG: one currency, real timestamp spacing, solid line + area fill only inside observed segments, gaps >15 min bridged with a faint dotted line (no fill), markers where the rate changed. Y domain scales with the observed range (~20 % padding, nice 1/2/5×10ⁿ ticks) — never reintroduce the old fixed ±5 padding. Visible readout is value + delta-vs-previous only when changed (date/source via slider `aria-valuetext` only). The "Observaciones por día" 15-day strip (one cell per Caracas calendar day, dot when observed, disabled otherwise) selects a day for both list and chart (chart focuses that day's last point via `focusedIndex`, toggle jumps to 15d), falls back to all days when the day doesn't exist for the current currency, and auto-opens the selected day. Touch selects a point; native range slider exposes value to keyboard/AT; daily disclosures use first/last/max/min **observed** values, with consulta count, time range and a per-day sparkline split on >15min gaps (singletons render as dots). Daily list display is clipped to the strip's 15 calendar dates while `prevClose` still comes from the full rolling window (oldest displayed day keeps its trend basis). Daily trend (Alzas/Bajas) is close vs previous observed day's close. History exports the selected currency's 15-day window as CSV and can be wiped locally with a two-step confirm (`onClearHistory` in App). Compare mode (`BCV vs P2P`, USD/USDT only — EUR disables it, as does <2 points of the other leg in-window) plots both legs indexed to 100 via RateChart `seriesB`, with a dual readout suppressed when the nearest secondary point is >15min from the active one.
- **`AlertsTab`**: previews rate+threshold, validates positive ≤2-decimal amounts, rejects duplicates, saves immediately; `App.tsx` evaluates crossings on consulted rates while open. Notification permission is requested from explicit buttons (Alertas/Ajustes); intelligent-alert prefs have no trigger logic.
- **`SettingsTab`**: accessible switches (theme, compact, USDT equalization — display/conversions only; history/alerts use underlying rates). Inline checkboxes apply immediately, keep ≥1 rate visible.
- **`BottomNavBar`**: fixed edge-to-edge `glass-strong` bar, `lg:hidden` (95 % surface via `.bottom-tab-bar`, solid under reduced-transparency/high-contrast), equal-width hit areas, only the selected item accented + `aria-current="page"`, `pb-safe`. **`TopAppBar`**: rAF-throttled scroll elevation; hosts the desktop section tabs; hoist `Intl.DateTimeFormat` (never `toLocaleTimeString` with options in render); status shows time + `CONSULTA`/`GUARDADAS`/`ESTIMADO`/`SIN DATOS` (compact under `sm`).

## VES formatting (calculator) — hard-earned

`es-VE` (dot thousands, comma decimal) in `DashboardTab.tsx`: `formatVES` (2-dec display), `formatVESInput` (0–6-dec editing init), `parseVES` (strips dots, comma→dot), `resetVesEdit()` (clears raw/focus state on swap/currency change).

- Input type: VES → `type="text" inputMode="decimal"`; USD/EUR/USDT → `type="number" step="0.01"`.
- **Format-on-blur only**: focused VES input shows raw typed text; blur formats. Live-formatting on keystroke swallowed digits (typing "12" → "1,00") — the old bug.
- Non-VES result: 4 decimals when <1 (`1 Bs → 0.0013 USD`), else 2, so small conversions don't show `0.00`.

## Critical gotchas

### Lazy loading with named exports
```tsx
const DashboardTab = lazy(() => import('./components/DashboardTab').then(m => ({ default: m.DashboardTab })));
```

### Environment keys
Only these are read: `VITE_POSTHOG_KEY` (`src/lib/analytics.ts`), `VITE_SENTRY_DSN` + `VITE_APP_VERSION` (Sentry init in `src/main.tsx`, only when DSN set; set both in Vercel Project Settings and redeploy after changing), `PORT`/`NODE_ENV` (`server.ts`), `DISABLE_HMR` (`vite.config.ts`). The old AI-Studio leftovers (`@google/genai`, `sharp`, `metadata.json`, `GEMINI_API_KEY`/`APP_URL`) were removed in the Vercel migration — **don't reintroduce a Gemini integration.**

### Repo hygiene
- **npm only** (see top). No `opencode.json`/`.cursor` rules in repo; `AGENTS.md`/`RULES.md`/`MEMORY.md`/`architecture.md`/`design-system.md` are the guidance sources. **Stray `.zip` files break glob/grep tooling — delete them if they appear.**
