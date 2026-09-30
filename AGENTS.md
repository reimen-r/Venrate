# Venrate - Venezuelan Exchange Rate Monitor

## Tech Stack
- React 19 + Vite + Tailwind CSS 4 (PWA)
- Vercel (SPA estática en CDN + serverless function `/api/rates`); Express solo para dev local
- Deployed on Vercel: https://venrate-steel.vercel.app
- Animation library: `motion` v12 (import from `motion/react`)
- `@headlessui/react` Listbox for the currency converter dropdowns (`CurrencySelect.tsx`)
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
- **`/api/rates`**: GET/HEAD only. Responds with the pre-serialized `cache.json` string via `res.send()` (never `res.json()` on the hot path) + `Cache-Control: public, max-age=30, s-maxage=300, stale-while-revalidate=600` (single send site in `resolveJson()`). HEAD returns 200 + headers, no body — monitoring tools (UptimeRobot, `curl -I`) otherwise report the API as down. The edge honors `s-maxage` 5 min and revalidates in background; Vercel strips `s-maxage`/`stale-while-revalidate` from the response the browser sees (verify edge caching via `x-vercel-cache: HIT` + growing `age`, not via the public header).
- **PWA**: vite-plugin-pwa with autoUpdate; workbox precaches all assets + NetworkFirst for `/api/` + CacheFirst for Google Fonts (`google-fonts`, 1y). The manifest is the static hand-edited `public/manifest.json` (`manifest: false` in VitePWA) — edit the file directly, not the Vite config.
- **Code Splitting**: `React.lazy()` for all tabs. Named exports require the `.then(m => ({ default: m.X }))` wrapper. The `DashboardTab` chunk is `modulepreload`'d in `index.html` via the `preloadDashboardChunk` Vite plugin (initial tab paints without a Suspense flash). After the initial load, `App.tsx` prefetches the History/Alerts/Settings chunks (~2s idle) so tab switches are instant.
- **Error Boundary**: `react-error-boundary` wraps `<App />` in `main.tsx`
- **File tree**: `src/App.tsx` (state hub), `src/components/` (tabs + shared), `src/lib/notifications.ts` (native browser notifications), `src/lib/analytics.ts` (PostHog, lazily loaded — see below), `src/constants.ts`, `src/types.ts`

## Performance & Bundling
- **PostHog must stay lazy**: `analytics.ts` dynamic-imports `posthog-js` inside a `requestIdleCallback` (fallback `setTimeout` 3s). A static top-level import pulls ~85 kB gz into the critical path — don't revert it. Only initializes if `VITE_POSTHOG_KEY` is set, and when the key is absent Vite **tree-shakes PostHog entirely** (0 refs, no lazy chunk in the local build) — don't panic when you can't find the posthog chunk in `dist/assets/`.
- **Google Fonts load via `<link rel="stylesheet">` in `index.html`** (with preconnect), NOT via CSS `@import`. The old `@import` in `index.css` was render-blocking (fonts fetched only after the CSS parse).
- **`build.target: 'esnext'`** in `vite.config.ts` — assumes modern browsers; don't lower it without a reason.

## Rate Fetching (shared/rates.ts) — hard-earned
- **er-api is the PRIMARY source** for BCV USD/EUR (reliable). Monitor scraping (`monitordedivisavenezuela.com`) is only a *secondary* filler and Binance P2P comes from `usdt.com.ve`.
- **Plausibility guard**: `isPlausible()` rejects any rate outside 500–1500 VES. This exists because the monitor scrape sometimes returns corrupt 10x-smaller values (e.g. `68` instead of `773`) that previously overwrote good data and showed wrong amounts in the UI.
- **`change` is real**: `pctChange()` computes the % change against the previous cached rate, not random. Returns 0 when there's no prior cache.
- **Secondary sources run in parallel**: the usdt.com.ve scrape and the monitor scrape are wrapped in async IIFEs and awaited via `Promise.all` (each with its own timeout), so cold-cache builds take ~6s max instead of ~12s.
- When changing rate sources, keep er-api first and never let scraped values override valid er-api data.
- **Every outbound fetch** (all 4: er-api USD/EUR, usdt.com.ve, monitordedivisavenezuela.com) must carry `signal: AbortSignal.timeout(6000)` and `redirect: 'error'` — copy this pattern for any new fetch source. These were added after an audit flagged a missing timeout (hung upstream wedges the refresh ~5 min) and redirect-following (SSRF class).
- **Both scrapers MUST hit the `www.` host** (`https://www.usdt.com.ve`, `https://www.monitordedivisavenezuela.com`). The apex domains send 307/308 → `www.` which trips `redirect: 'error'` — when the scrapes fail, the UI silently shows margin-computed P2P/parallel (`bcvUsd * 1.1911` / `* 1.1769`) instead of real data (this shipped as "stale Binance P2P"). Symptom to watch: no "Successfully scraped" log line in deploy logs.
- **`trust proxy` only matters on Express** (server.ts:52, dev local behind LAN proxies). It keys the 30 req/min rate limiter on the real client IP instead of a proxy IP; harmless locally, part of the legacy Railway setup kept for dev parity. The Vercel function has no per-IP rate limiting — Vercel's edge absorbs DDoS; don't try to port express-rate-limit there (it's per-instance and useless serverless).

## Design System (Aurora Night)
- **Theme tokens** use Tailwind 4 `@theme` CSS variables. Always use semantic classes:
  - Text: `text-on-surface` (NOT `text-white` — breaks light mode)
  - Accents: `text-primary` / `text-secondary` / `text-tertiary` / `text-success` / `text-warning` / `text-error`
  - Borders: `border-primary/20`, `border-secondary/20`, etc.
  - Backgrounds: `bg-primary/10`, `bg-secondary/10`, etc.
- **Glass utilities**: `glass`, `glass-strong`, `glass-card` (defined in `index.css`). Use `glass-card` for content panels.
- **Fonts**: `font-display` (Space Grotesk) for headings, `font-mono` (JetBrains Mono) for data, `font-sans` (Inter) for body.
- **Dark/light**: `html.dark` (default) / `html.light` toggle via `App.tsx`. CSS token overrides in `html.light { … }` block.
- **Reduced motion**: `@media (prefers-reduced-motion: reduce)` disables all animations + hides aurora orbs.
- **Scrollbars are hidden globally** (`scrollbar-width: none` + `*::-webkit-scrollbar { display: none }` in `index.css`). Don't reintroduce a styled scrollbar; page and containers still scroll normally. `.no-scrollbar` utility exists for internal containers.

## Mobile & Responsive (Aurora Night on small screens) — hard-earned
- **Safe areas**: `.pt-safe` / `.pb-safe` utilities in `index.css` wrap `env(safe-area-inset-*)`. All fixed chrome must account for the notch: TopAppBar is `pt-safe`; `main` uses `pt-[calc(6rem+env(safe-area-inset-top,0px))]`; BottomNavBar is `pb-safe`; the toast, offline banner, and root `pb-[calc(7rem+env(safe-area-inset-bottom,0px))]` all use `calc()` + env. Any new fixed/overlay element needs the same treatment.
- **TopAppBar live time**: below `sm` only the compact form (`EN VIVO · HH:MM`, no seconds) renders — the full `HH:MM:SS PM` string wrapped to two lines at 375px. Both variants exist as sibling spans toggled with `hidden sm:inline` / `sm:hidden`.
- **CurrencySelect on mobile**: the button shows only the currency code under `sm` (full names like "USD BCV (Oficial)" squeeze the row); `Listbox.Options` is `right-0` + `max-w-[80vw]` so the dropdown can't overflow the screen edge.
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
- **`AnimatedNumber`**: Spring count-up using `motion/react` `useMotionValue` + `useSpring` + `useTransform`. Requires `value` prop to change for re-animation. Snap-displays the value (no spring) when `|value - current| < 0.01` to avoid useless animation churn on negligible rate deltas.
- **`DashboardTab`**: Calculator swap button rotates 180° (spring). Both currency dropdowns list all 4 currencies — VES is selectable as source directly; picking the same currency on both sides auto-swaps (`handleFromChange`/`handleToChange`). Hero rate flashes green/red on API update (ref comparison). Spread gauge bar animates via `motion.div left` with spring. Home rates are filtered by the `widgetRateIds` prop (the widgets selected in Settings). Calculator inputs use dynamic `type` (`"text"` for VES, `"number"` for others) — see VES Formatting below.
- **`CurrencySelect`**: `@headlessui/react` Listbox replacing native `<select>` (native `<option>` cannot render images). Currency icons are emoji flags (`🇺🇸🇪🇺🇻🇪`) + a green `₮` badge for USDT. Use `transition` on `Listbox.Options` (NOT `AnimatePresence` + `static` — that combination leaves the dropdown stuck open). The `excludeId` prop is optional and currently unused (DashboardTab guards same-currency by swapping instead).
- **`ShareableConversionCard`**: Rendered as a `forwardRef` div, captured with `html-to-image` `toPng` via a `useRef` in `DashboardTab`, then shared through the Web Share API (falls back to download).
- **`HistoryTab`**: Chart uses Recharts `AreaChart`. Mock data scaled to live rates via ratio. `animationDuration` per series for staggered draw.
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
