# Venrate - Venezuelan Exchange Rate Monitor

## Tech Stack
- React 19 + Vite + Tailwind CSS 4 (PWA)
- Vercel (SPA estática en CDN + serverless function `/api/rates`); Express solo para dev local
- Deployed on Vercel: https://venrate-steel.vercel.app
- Animation library: `motion` v12 (import from `motion/react`)
- Custom lightweight dropdown for the currency converter (`CurrencySelect.tsx`) — no headless-ui dependency
- `html-to-image` (`toPng`) for generating the shareable conversion card

## Commands
| Command | Purpose |
|---------|---------|
| `npm run dev` | Dev server (tsx server.ts → Express + Vite middleware) |
| `npm run build` | Full local build: vite + `bundle:function` + esbuild server.ts → dist/ |
| `npm run build:vercel` | What Vercel runs: vite build + serverless bundle only (NO `dist/server.cjs` — see Architecture) |
| `npm run bundle:function` | esbuild-bundles `shared/vercel-handler.ts` → `api/rates.js` (tracked in git) |
| `npm run start` | Production smoke test (node dist/server.cjs) — local only |
| `npm run lint` | TS type check (tsc --noEmit) |
| `npm run clean` | Remove `dist/` + `server.js` only — never delete `api/rates.js` (tracked artifact) |

Always verify changes with `npm run lint && npm run build`. No test framework exists.

## Architecture
- **Dual runtime**: `shared/rates.ts` holds ALL rate-fetching logic (sources, plausibility, serialization) and is imported by BOTH `server.ts` (Express dev local) and `shared/vercel-handler.ts` (Vercel serverless). Never fork the logic — change it only in `shared/rates.ts`.
- **Vercel**: static SPA from CDN via `vercel.json` (`vite build` → `dist/`); `/api/rates` is a Node serverless function sourced from `shared/vercel-handler.ts` — the buildCommand esbuild-bundles it to `api/rates.js` (ESM, `--packages=external`; Vercel can only route `/api/*` to `.js`/`.ts` files, `.cjs` is NOT detected). `api/rates.js` is tracked in git (Vercel detects functions from the pre-build tree, so git deploys need it present; the buildCommand esbuild-bundles a fresh copy from `shared/vercel-handler.ts` on every deploy, so the committed artifact can't go stale) — never edit `api/rates.js` directly, edit `shared/vercel-handler.ts`. Cache headers: `/assets/*` 1y immutable, `sw.js` no-cache + security headers. **There is NO SPA fallback rewrite on purpose** (no client router exists, tabs are state) — don't add a catch-all `/(.*) → /index.html` rewrite: it turns missing assets into 200 HTML (soft-404), which breaks stale-SW chunk loads. Navigation offline is covered by the SW's `NavigationRoute`. Also never bundle `dist/server.cjs` into the Vercel build (`build:vercel` skips it) — `dist/` is the public CDN dir and the bundle + sourcemap leak the full server source. Hobby crons are 1x/day — real keep-warm is the GitHub Action `.github/workflows/keep-warm.yml` (pings `/api/rates` every 5 min; needs `WARM_URL` secret).
- **Express (dev local only)**: serves SPA from `dist/` + `/api/rates` endpoint. 5-min in-memory cache (`CACHE_TTL = 300000`), 30 req/min rate limit, SWR (stale-while-revalidate) cache refresh + background pre-warm on startup. Helmet has CSP and COEP disabled. Static assets: `/assets` cached 1y immutable, `sw.js` + `index.html` no-cache.
- **`/api/rates`**: GET/HEAD only. Responds with the pre-serialized `cache.json` string via `res.send()` (never `res.json()` on the hot path) + `Cache-Control: public, max-age=30, s-maxage=300, stale-while-revalidate=600` (single send site in `resolveJson()`). HEAD returns 200 + headers, no body — monitoring tools (UptimeRobot, `curl -I`) otherwise report the API as down. The edge honors `s-maxage` 5 min and revalidates in background; Vercel strips `s-maxage`/`stale-while-revalidate` from the response the browser sees (verify edge caching via `x-vercel-cache: HIT` + growing `age`, not via the public header). **Fallback payloads (`isFallback: true`) get `Cache-Control: no-store` instead** — estimated rates must not sit in the edge cache.
- **PWA**: vite-plugin-pwa with autoUpdate; workbox precaches all assets (woff2 included, but only the `latin` subsets — `globIgnores` excludes `latin-ext`/`greek`) + NetworkFirst for `/api/`. Fonts are self-hosted, so the old `google-fonts` runtime-cache rule is gone. The manifest is the static hand-edited `public/manifest.json` (`manifest: false` in VitePWA) — edit the file directly, not the Vite config.
- **Code Splitting**: `React.lazy()` for all tabs. Named exports require the `.then(m => ({ default: m.X }))` wrapper. The `DashboardTab` chunk is `modulepreload`'d in `index.html` via the `preloadDashboardChunk` Vite plugin (initial tab paints without a Suspense flash). After the initial load, `App.tsx` prefetches the History/Alerts/Settings chunks (~2s idle) so tab switches are instant.
- **Tab transitions use `AnimatePresence mode="popLayout"`**: with `mode="wait"` the incoming tab is not mounted until the outgoing one finishes exiting, so the exit animation is dead time. `popLayout` pops the exiting tab out of flow and mounts the new one immediately — measured click → new tab rendered is ~17 ms, and there is no layout shift.
- **`html-to-image` is a dynamic `import()`** inside `handleShareAsImage` — a static import would put ~34 kB in the initial DashboardTab chunk for a feature that is used once per session.
- **Error Boundary**: `react-error-boundary` wraps `<App />` in `main.tsx`
- **File tree**: `src/App.tsx` (state hub), `src/components/` (tabs + shared), `src/lib/notifications.ts` (native browser notifications), `src/lib/analytics.ts` (PostHog, lazily loaded — see below), `src/constants.ts`, `src/types.ts`

## Performance & Bundling
- **PostHog must stay lazy**: `analytics.ts` dynamic-imports `posthog-js` inside a `requestIdleCallback` (fallback `setTimeout` 3s). A static top-level import pulls ~85 kB gz into the critical path — don't revert it. Only initializes if `VITE_POSTHOG_KEY` is set, and when the key is absent Vite **tree-shakes PostHog entirely** (0 refs, no lazy chunk in the local build) — don't panic when you can't find the posthog chunk in `dist/assets/`.
- **Fonts are self-hosted** in `src/assets/fonts/` (variable woff2 — latin/latin-ext/greek subsets) and declared with `@font-face` inside `index.css`. No Google Fonts request at all. All three families are *variable* fonts: one file per subset covers every weight, so 8 files replace the 68 the Google stylesheet would have served. Bonus: `html-to-image` can now read `cssRules` (same-origin) and embeds the real fonts in the shareable card — with the cross-origin Google CSS it silently fell back to system fonts. The `preloadDashboardChunk` Vite plugin also injects `<link rel="preload" as="font">` for the 3 `latin` files.
- **`build.target: 'esnext'`** in `vite.config.ts` — assumes modern browsers; don't lower it without a reason.

## Rate Fetching (shared/rates.ts) — hard-earned
- **er-api is the PRIMARY source** for BCV USD/EUR (reliable). Monitor scraping (`monitordedivisavenezuela.com`) is only a *secondary* filler and Binance P2P comes from `usdt.com.ve`.
- **Plausibility guard**: `isPlausible()` rejects any rate outside 500–1500 VES. This exists because the monitor scrape sometimes returns corrupt 10x-smaller values (e.g. `68` instead of `773`) that previously overwrote good data and showed wrong amounts in the UI.
- **`change` is real**: `pctChange()` computes the % change against the previous cached rate, not random. Returns 0 when there's no prior cache.
- **`change` is measured from the last time the rate actually MOVED** (`changeVs()`): the cache refreshes every 5 minutes but the BCV rate only moves every ~2 days, so comparing against the previous *cache entry* reset the badge to `+0.00%` minutes after the real move — the user would never see it. `changeVs()` carries the already-reported change forward while the price is unchanged, and re-bases it on the next real move. The previous `RateEntry` (`{ price, change }`) already holds both values, so no extra state is needed. The dashboard badges show a `title="Cambio desde la última actualización oficial de la tasa"` tooltip to explain the semantics.
- **Secondary sources run in parallel**: the usdt.com.ve scrape and the monitor scrape are wrapped in async IIFEs and awaited via `Promise.all` (each with its own timeout), so cold-cache builds take ~6s max instead of ~12s.
- **ALL FOUR sources run in one `Promise.all`** (er-api USD + er-api EUR + usdt.com.ve + monitor scrape). They used to run in two *sequential* groups — er-api first, then the scrapers — which doubled the cold-start latency. The sources are independent, so the source precedence is applied *after* they all resolve.
- **er-api needs TWO calls — do NOT derive EUR/VES from the USD response.** `rates.VES / rates.EUR` looks equivalent but er-api's endpoints are internally inconsistent: on 2026-10-19 `/latest/USD` reported `rates.EUR = 0.890861` (implying 989.01 VES/EUR) while `/latest/EUR` reported 991.16 VES/EUR, and the independent monitor scrape confirmed **991.16**. Deriving it introduced a 0.22 % error in the BCV EUR rate. The two calls are concurrent, so the extra request costs no wall-clock time.
- **er-api updates daily, not live**: `time_next_update_utc` is ~24 h out. It is the authoritative *BCV* reference (the monitor scrape returns the same 881.0664), but it is not a tick-by-tick market feed. The P2P rate from usdt.com.ve is the live one.
- **usdt.com.ve exposes more than `usdtRate`**: the page also carries `bcvRate` (881.0664 — same source as er-api), `buyRate`, `sellRate` and its own `brecha` (the gap %, which matches the app's spread calculation). The app uses `usdtRate` (the mid), not the buy/sell edges. The scraped value is rounded to 2 decimals — the raw field can carry 4 (`1008.9995`) and it leaked into the UI.
- **The `isFallback` payload must never be cached and must be surfaced**: when every source fails, `fetchRates()` returns random-walk *estimated* values. The client used to ignore `isFallback` entirely and showed them as live rates, while the server/edge cached them for up to 10 minutes. Now the server sends `Cache-Control: no-store` for fallback payloads and the `TopAppBar` shows `ESTIMADO` / `ESTIM.` (amber) instead of `EN VIVO`.
- When changing rate sources, keep er-api first and never let scraped values override valid er-api data.
- **Every outbound fetch** (all 4: er-api USD, er-api EUR, usdt.com.ve, monitordedivisavenezuela.com) must carry `signal: AbortSignal.timeout(6000)` and `redirect: 'error'` — copy this pattern for any new fetch source. These were added after an audit flagged a missing timeout (hung upstream wedges the refresh ~5 min) and redirect-following (SSRF class).
- **Both scrapers MUST hit the `www.` host** (`https://www.usdt.com.ve`, `https://www.monitordedivisavenezuela.com`). The apex domains send 307/308 → `www.` which trips `redirect: 'error'` — when the scrapes fail, the UI silently shows margin-computed P2P/parallel (`bcvUsd * 1.1911` / `* 1.1769`) instead of real data (this shipped as "stale Binance P2P"). Symptom to watch: no "Successfully scraped" log line in deploy logs.
- **`trust proxy` only matters on Express** (server.ts:52, dev local behind LAN proxies). It keys the 30 req/min rate limiter on the real client IP instead of a proxy IP; harmless locally, part of the legacy Railway setup kept for dev parity. The Vercel function has no per-IP rate limiting — Vercel's edge absorbs DDoS; don't try to port express-rate-limit there (it's per-instance and useless serverless).

## Client Fetch Layer (App.tsx) — hard-earned
- **Single-flight guard**: `inFlightRef` makes `updateRatesFromApi` a no-op while a request is in flight. The poll timer, the `visibilitychange` listener and the manual refresh button can all land in the same window; without the guard they stacked up and raced on `setRates`.
- **Burst rate limit**: `MIN_FETCH_GAP_MS` (15 s) blocks back-to-back refreshes caused by tab switches. The manual refresh resets the gate (`lastFetchAtRef.current = 0`) so the button always hits the network.
- **The polling effect must NOT depend on `isOffline`**: it reads connectivity through `isOfflineRef` instead. When it was a dependency, every online/offline transition tore down the interval and fired a duplicate request.
- **Per-attempt timeout**: `AbortSignal` + a `FETCH_TIMEOUT_MS` (10 s) timer, so a hung edge can never leave the refresh spinner running forever. Retries use exponential backoff (`API_RETRY_DELAY * attempt`).
- **Rates keep their identity when unchanged**: `setRates` maps to the *same objects* when the values are identical, so `displayedRates` stays memoized and the tab components don't re-render on every poll. A new array identity here re-runs the alert-detection effect and every `useMemo` in `HistoryTab`.
- **State updaters must stay pure**: toasts are fired *outside* `setState` updaters (they use `alertsRef` / `widgetRateIdsRef` for the current value). Side effects inside an updater double-fire in StrictMode.

## Design System (Aurora Night)
- **Theme tokens** use Tailwind 4 `@theme` CSS variables. Always use semantic classes:
  - Text: `text-on-surface` (NOT `text-white` — breaks light mode)
  - Accents: `text-primary` / `text-secondary` / `text-tertiary` / `text-success` / `text-warning` / `text-error`
  - Borders: `border-primary/20`, `border-secondary/20`, etc.
  - Backgrounds: `bg-primary/10`, `bg-secondary/10`, etc.
- **Glass utilities**: `glass`, `glass-strong`, `glass-card` (defined in `index.css`). Use `glass-card` for content panels.
- **Aurora orbs use a small blur**: `filter: blur(32px)` (24px under 768px, 16px under 640px). The gradients are already soft, so the old `blur(80px)` was pure cost — it cost ~11 FPS while scrolling because the filter is re-rasterised for a viewport-sized layer on every composite. Visually identical at 32px.
- **Fonts**: `font-display` (Space Grotesk) for headings, `font-mono` (JetBrains Mono) for data, `font-sans` (Inter) for body.
- **Dark/light**: `html.dark` (default) / `html.light` toggle via `App.tsx`. CSS token overrides in `html.light { … }` block.
- **Reduced motion**: `@media (prefers-reduced-motion: reduce)` disables all animations + hides aurora orbs.
- **Scrollbars are hidden globally** (`scrollbar-width: none` + `*::-webkit-scrollbar { display: none }` in `index.css`). Don't reintroduce a styled scrollbar; page and containers still scroll normally. `.no-scrollbar` utility exists for internal containers.

## Mobile & Responsive (Aurora Night on small screens) — hard-earned
- **Safe areas**: `.pt-safe` / `.pb-safe` utilities in `index.css` wrap `env(safe-area-inset-*)`. All fixed chrome must account for the notch: TopAppBar is `pt-safe`; `main` uses `pt-[calc(6rem+env(safe-area-inset-top,0px))]`; BottomNavBar is `pb-safe`; the toast, offline banner, and root `pb-[calc(7rem+env(safe-area-inset-bottom,0px))]` all use `calc()` + env. Any new fixed/overlay element needs the same treatment.
- **TopAppBar live time**: below `sm` only the compact form (`EN VIVO · HH:MM`, no seconds) renders — the full `HH:MM:SS PM` string wrapped to two lines at 375px. Both variants exist as sibling spans toggled with `hidden sm:inline` / `sm:hidden`.
- **CurrencySelect on mobile**: the button shows only the currency code under `sm` (full names like "USD BCV (Oficial)" squeeze the row); the options panel is `right-0` + `max-w-[80vw]` so the dropdown can't overflow the screen edge.
- **Touch**: `.touch-min` (44×44 min) applies under 640px; buttons globally get `touch-action: manipulation` (kills the 300ms tap delay).
- **Never fix px widths on the share card**: `ShareableConversionCard` is `w-full max-w-sm` — a fixed `w-[320px]` overflowed 320–375px screens.
- **Dashboard grids**: the calculator/analysis pair is `grid-cols-1 sm:grid-cols-2 lg:grid-cols-5` with `lg:col-span-3` / `lg:col-span-2` children — keep the col-spans in sync with the parent. The hero rate card stays single-column until `lg` (`text-7xl` doesn't fit two columns at md).
- **Orientation**: `public/manifest.json` is `"orientation": "any"` (was `portrait`; locked rotation hurt landscape tablets).
- **Verification**: no test framework — check layouts at 321–375px and assert no horizontal scroll programmatically (`document.documentElement.scrollWidth === window.innerWidth`). The dev server binds `0.0.0.0`, so `PORT=3001 npm run dev` is testable from a phone on the LAN.

## Animation Conventions
- Page transitions: `AnimatePresence mode="wait"` in `App.tsx`, keyed on `activeTab`. Fade + slide + scale (enter 0.2s, exit 0.15s).
- `layoutId` morphing: bottom nav pill (`nav-pill`), timeframe slider (`time-pill`), spread/forecast tabs (`analysis-pill`).
- Staggered entrance: each tab uses `containerVariants` + `itemVariants` (spring, stagger 0.04s).
- Toasts: spring entrance + exit, progress bar animation via `motion.div width 100%→0%` over `TOAST_DURATION`.
- `Background` component: fixed `-z-10`, pointer-events-none, aurora orbs with CSS keyframe drift. Pauses all orb/grain animations via `.aurora-paused` when the tab is hidden (`visibilitychange` in `Background.tsx`).

## State Persistence (localStorage)
| Key | Type | Set in |
|-----|------|--------|
| `venrate-alerts` | `PriceAlert[]` | Load on mount, save on every change |
| `venrate-intelligent-alerts` | `IntelligentAlerts` | Load on mount, save on every change |
| `isCompactView` | boolean | Already persisted |
| `isEqualizedToBcv` | boolean | Already persisted |
| `venrate-widgets` | `string[]` (rate ids) | Lifted to `App.tsx`, saved on toggle |

Reset via Settings → "Reiniciar Alertas por Defecto" (sets defaults, persistence effect re-saves them).

## Components with Quirks
- **`AnimatedNumber`**: Spring count-up using a single `motion/react` `useMotionValue` + `animate()` + `useTransform`. Requires the `value` prop to change for re-animation. Snap-displays the value (no spring) when `|value - current| < 0.01` to avoid useless animation churn on negligible rate deltas. **HARD-EARNED: `animate()`'s public API takes `duration` in SECONDS** (same unit as `transition={{duration}}`); passing ms clamps to the 10 s max and the number crawls for 10 s. The `Intl.NumberFormat` is cached per precision — `toLocaleString` with options builds a new formatter on every call, and this runs on every animation frame.
- **`DashboardTab`**: Calculator swap button rotates 180° (spring). Both currency dropdowns list all 4 currencies — VES is selectable as source directly; picking the same currency on both sides auto-swaps (`handleFromChange`/`handleToChange`). Hero rate flashes green/red on API update (ref comparison). Spread gauge bar animates via `motion.div left` with spring. Home rates are filtered by the `widgetRateIds` prop (the widgets selected in Settings). Calculator inputs use dynamic `type` (`"text"` for VES, `"number"` for others) — see VES Formatting below.
- **`CurrencySelect`**: hand-rolled dropdown (native `<select>` can't render icons; `@headlessui/react` cost 396 kB raw / ~110 kB gzip for a 4-option menu — floating-ui + react-aria + react-stately). Currency icons are emoji flags (`🇺🇸🇪🇺🇻🇪`) + a green `₮` badge for USDT. Keyboard: `ArrowUp/Down` + `Enter` + `Escape`, with `role="combobox"` / `role="listbox"` / `role="option"`. The `excludeId` prop is optional and currently unused (DashboardTab guards same-currency by swapping instead).
- **`ShareableConversionCard`**: Rendered as a `forwardRef` div, captured with `html-to-image` `toPng` via a `useRef` in `DashboardTab`, then shared through the Web Share API (falls back to download).
- **`HistoryTab`**: chart is `src/components/RateChart.tsx`, a hand-rolled SVG area chart (Recharts pulled redux + d3 + immer for ~1.2 MB raw / 109 kB gzip). Same three series, gradients, grid, axes and tooltip; `pathLength` animation staggers the draw per series. Mock data scaled to live rates via ratio.
- **`AlertsTab`**: Form disables button during `isSubmitting` and `submitted` states (2s cooldown). Validation error shows inline `motion.p`.
- **`BottomNavBar`**: Floating pill container (`glass-strong rounded-3xl`). Active indicator uses `layoutId="nav-pill"` (spring stiffness 380, damping 28).
- **`TopAppBar`**: Scroll-aware elevation (`glass-strong` or transparent). Live pulse dot with CSS `animate-ping`. Refresh spinner uses `motion.div rotate 360 infinite linear`.

## VES Formatting (Calculator Inputs) — hard-earned
The calculator inputs in `DashboardTab` use locale-aware formatting for VES (`es-VE`: dot thousands separator, comma decimal):
- **Helpers** at the top of `DashboardTab.tsx`: `formatVES` (2 decimals, for display), `formatVESInput` (0–6 decimals, for editing init) and `parseVES` (strips dots, comma→dot, then `parseFloat`).
- **Dynamic type**: VES inputs use `type="text" inputMode="decimal"`, other currencies use `type="number" step="0.01"`.
- **Format-on-blur (critical)**: while a VES input is focused it shows the raw typed text (`fromRaw`/`toRaw`); on blur it formats to `formatVES`. Do NOT format live on every keystroke — the old code did and swallowed digits (typed "12" → "1,00" because the forced ",00" suffix became a rounded decimal). `resetVesEdit()` clears the raw/focus state on swap and currency change.
- **Result decimals**: the non-VES result input shows `parseFloat(convertedAmount.toFixed(convertedAmount < 1 ? 4 : 2))` — 4 decimals for sub-1 results (1 Bs → 0.0013 USD), 2 otherwise. Keeps small conversions from displaying `0.00`.
- When modifying calculator inputs, preserve this pattern: text input for VES, number input for USD/EUR/USDT.

## Critical Gotchas

### Tailwind 4 `space-y` + negative margins
`space-y-*` compiles to `:where(& > :not(:last-child))`, so its specificity is just the class (0,1,0). A negative-margin utility (`-my-3`) declared later on the same element **wins the cascade** — it's not overridden. This caused the calculator swap button to overlap the currency inputs on mobile (it used `-my-3 relative z-10`). The swap wrapper is now a plain `flex justify-center`. Don't reintroduce negative margins on `space-y` children; put them on a non-`space-y` wrapper instead.

### Lazy Loading with Named Exports
React.lazy() requires default exports. Components use named exports:
```tsx
const DashboardTab = lazy(() => import('./components/DashboardTab').then(m => ({ default: m.DashboardTab })));
```

### Light Mode
Never use hardcoded `text-white` or `text-[#eaecfa]`. Use `text-on-surface`. Never use `text-cyan-400`/`text-violet-400`/etc — use `text-primary`/`text-secondary` tokens so they adapt to light mode.

### Environment Keys
- Only three env vars are actually read: `VITE_POSTHOG_KEY` (`src/lib/analytics.ts`), `PORT` and `NODE_ENV` (`server.ts`). `vite.config.ts` also honors `DISABLE_HMR=true`.
- The old AI-Studio leftovers (`@google/genai`, `sharp`, `metadata.json`, `GEMINI_API_KEY`/`APP_URL`) were removed in the Vercel migration — don't reintroduce or "wire up" a Gemini integration.

### Package Manager
- Use **npm only**. `bun.lock` is gitignored — Vercel auto-detects it and would switch the package manager.

### Vercel Deploy
- GitHub auto-deploys on push to main (project linked: `venrate` in `reimen-rs-projects`). First deploy: `vercel --prod`. Set `VITE_POSTHOG_KEY` in Project Settings > Environment Variables (needs a redeploy after changing).
- Function source: `shared/vercel-handler.ts` → bundled to `api/rates.js` by the buildCommand (`npm run build:vercel`).
- Keep-warm action needs the `WARM_URL` secret (full `/api/rates` URL). GitHub scheduled runs can lag ~1h after adding a workflow / sometimes get skipped — verify with a manual `gh workflow run keep-warm.yml`, not just by waiting for `schedule` events.

### No Test Framework
Verify changes with `npm run lint && npm run build` then manual browser check.

### Windows Development
- `npm run clean` uses `rm -rf` (Unix only). On Windows PowerShell, run instead: `Remove-Item -Recurse -Force dist`
- The glob/grep tools may fail if `.zip` files exist in the repo (they try to auto-expand them). Delete any stray zip files.
