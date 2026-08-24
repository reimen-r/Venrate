# Venrate - Venezuelan Exchange Rate Monitor

## Tech Stack
- React 19 + Vite + Tailwind CSS 4 (PWA)
- Express backend (API + serving SPA)
- Deployed on Railway: https://venrate-production.up.railway.app
- Animation library: `motion` v12 (import from `motion/react`)
- `@headlessui/react` Listbox for the currency converter dropdowns (`CurrencySelect.tsx`)
- `html-to-image` (`toPng`) for generating the shareable conversion card

## Commands
| Command | Purpose |
|---------|---------|
| `npm run dev` | Dev server (tsx server.ts → Express + Vite middleware) |
| `npm run build` | Vite build + esbuild server.ts → dist/ |
| `npm run start` | Production server (node dist/server.cjs) |
| `npm run lint` | TS type check (tsc --noEmit) |
| `npm run clean` | Remove `dist/` + `server.js` (Unix only — uses `rm -rf`; on Windows run `Remove-Item -Recurse -Force dist, server.js`) |

Always verify changes with `npm run lint && npm run build`. No test framework exists.

## Architecture
- **Backend**: Express serves SPA from `dist/` + `/api/rates` endpoint. 5-min in-memory cache (`CACHE_TTL = 300000`), 30 req/min rate limit, SWR (stale-while-revalidate) cache refresh + background pre-warm on startup. Helmet has CSP and COEP disabled. Static assets: `/assets` cached 1y immutable, `sw.js` + `index.html` no-cache.
- **PWA**: vite-plugin-pwa with autoUpdate; workbox precaches all assets + NetworkFirst for `/api/`
- **Code Splitting**: `React.lazy()` for all tabs. Named exports require the `.then(m => ({ default: m.X }))` wrapper.
- **Error Boundary**: `react-error-boundary` wraps `<App />` in `main.tsx`
- **Analytics**: PostHog (`posthog-js`) initialized in `src/lib/analytics.ts`, imported in `main.tsx`. Requires `VITE_POSTHOG_KEY` env var — app runs fine without it (conditional init). Tracks pageviews, pageleaves, device, browser, country. Custom events via `posthog.capture('event_name')`.
- **File tree**: `src/App.tsx` (state hub), `src/components/` (tabs + shared), `src/lib/analytics.ts` (PostHog init), `src/lib/notifications.ts` (native browser notifications), `src/constants.ts`, `src/types.ts`

## Rate Fetching (server.ts) — hard-earned
- **er-api is the PRIMARY source** for BCV USD/EUR (reliable). Monitor scraping (`monitordedivisavenezuela.com`) is only a *secondary* filler and Binance P2P comes from `usdt.com.ve`.
- **Plausibility guard**: `isPlausible()` rejects any rate outside 500–1500 VES. This exists because the monitor scrape sometimes returns corrupt 10x-smaller values (e.g. `68` instead of `773`) that previously overwrote good data and showed wrong amounts in the UI.
- When changing rate sources, keep er-api first and never let scraped values override valid er-api data.
- **Every outbound fetch** (all 4: er-api USD/EUR, usdt.com.ve, monitordedivisavenezuela.com) must carry `signal: AbortSignal.timeout(6000)` and `redirect: 'error'` — copy this pattern for any new fetch source. These were added after an audit flagged a missing timeout (hung upstream wedges the refresh ~5 min) and redirect-following (SSRF class).
- **NEVER remove `app.set('trust proxy', 1)`** (server.ts:11). Without it, Express keys the 30 req/min rate limiter on Railway's proxy IP, collapsing all users into one shared bucket — a single attacker can exhaust it and DoS the whole `/api/rates` feed for everyone. This was a confirmed security finding.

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

## Animation Conventions
- Page transitions: `AnimatePresence mode="wait"` in `App.tsx`, keyed on `activeTab`. Fade + slide + scale (0.35s).
- `layoutId` morphing: bottom nav pill (`nav-pill`), timeframe slider (`time-pill`), spread/forecast tabs (`analysis-pill`).
- Staggered entrance: each tab uses `containerVariants` + `itemVariants` (spring, stagger 0.07–0.08s).
- Toasts: spring entrance + exit, progress bar animation via `motion.div width 100%→0%` over `TOAST_DURATION`.
- `Background` component: fixed `-z-10`, pointer-events-none, aurora orbs with CSS keyframe drift.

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
- **`AnimatedNumber`**: Spring count-up using `motion/react` `useMotionValue` + `useSpring` + `useTransform`. Requires `value` prop to change for re-animation.
- **`DashboardTab`**: Calculator swap button rotates 180° (spring). Hero rate flashes green/red on API update (ref comparison). Spread gauge bar animates via `motion.div left` with spring. Home rates are filtered by the `widgetRateIds` prop (the widgets selected in Settings).
- **Calculator amount inputs** use `type="text"` + `inputMode="decimal"` (NOT `type="number"` — that can't render thousands separators) with es-VE formatting: thousands `.`, decimals `,` (e.g. `5.000,50`). Module-scoped helpers `formatEsVe`/`parseEsVe` in `DashboardTab.tsx`; the editable "De" field keeps a `fromDraft`/`fromDraftFocused` state so the cursor doesn't jump while typing and decimal commas survive.
- **`CurrencySelect`**: `@headlessui/react` Listbox replacing native `<select>` (native `<option>` cannot render images). Currency icons are emoji flags (`🇺🇸🇪🇺🇻🇪`) + a green `₮` badge for USDT. Use `transition` on `Listbox.Options` (NOT `AnimatePresence` + `static` — that combination leaves the dropdown stuck open).
- **`ShareableConversionCard`**: Rendered as a `forwardRef` div, captured with `html-to-image` `toPng` via a `useRef` in `DashboardTab`, then shared through the Web Share API (falls back to download).
- **`HistoryTab`**: Chart uses Recharts `AreaChart`. Mock data scaled to live rates via ratio. `animationDuration` per series for staggered draw.
- **`AlertsTab`**: Form disables button during `isSubmitting` and `submitted` states (2s cooldown). Validation error shows inline `motion.p`.
- **`BottomNavBar`**: Floating pill container (`glass-strong rounded-3xl`). Active indicator uses `layoutId="nav-pill"` (spring stiffness 380, damping 28).
- **`TopAppBar`**: Scroll-aware elevation (`glass-strong` or transparent). Live pulse dot with CSS `animate-ping`. Refresh spinner uses `motion.div rotate 360 infinite linear`.

## Security (repo is PUBLIC) — hard-earned
- The repo is **public** on GitHub. Never commit real secrets.
- `.env.example` is **intentionally tracked** (`.gitignore` has `!.env.example`), but it must only contain **placeholders**. A real `GEMINI_API_KEY` was once committed there and exposed publicly — that triggered a full history rewrite.
- Real secrets live only in Railway/AI Studio secrets (env vars), not in any committed file.
- If a secret leaks: replace it in the file, then purge history with `git-filter-repo --replace-text` + force-push. `git-filter-repo` is installed via pip at `C:\Users\reimen\AppData\Roaming\Python\Python314\Scripts\git-filter-repo.exe` (not on PATH — invoke by full path). It removes the `origin` remote, so re-add it after.
- The user must **rotate/revoke** any leaked key — removing it from history does not un-expose it.

## Screenshots (README)
- Real app captures live in `screenshots/*.png` and are referenced in `README.md`. Keep filenames in sync (`dashboard/calculator/history/alerts/settings.png`).

## Critical Gotchas

### Lazy Loading with Named Exports
React.lazy() requires default exports. Components use named exports:
```tsx
const DashboardTab = lazy(() => import('./components/DashboardTab').then(m => ({ default: m.DashboardTab })));
```

### Light Mode
Never use hardcoded `text-white` or `text-[#eaecfa]`. Use `text-on-surface`. Never use `text-cyan-400`/`text-violet-400`/etc — use `text-primary`/`text-secondary` tokens so they adapt to light mode.

### Package Manager
- Use **npm only**. `bun.lock` is gitignored. Railway detects `bun.lock` and fails.

### Railway Deploy
- GitHub auto-deploys on push to main. CLI deploy: `railway up --detach --service venrate`
- Two services exist: `venrate` and `Venrate`. The active one for CLI deploys is `venrate`.
- PORT env var: `parseInt(process.env.PORT || '3000', 10)`
- **Required env var**: `VITE_POSTHOG_KEY` (PostHog API key, starts with `phc_`). Set in Railway → Settings → Variables. Without it, analytics silently skip (no crash). **Vite inlines it at build time** — changing the variable requires a redeploy, not just a restart.

### No Test Framework
Verify changes with `npm run lint && npm run build` then manual browser check.

### Windows Development
- `npm run clean` uses `rm -rf` (Unix only). On Windows PowerShell, run instead: `Remove-Item -Recurse -Force dist`
- The glob/grep tools may fail if `.zip` files exist in the repo (they try to auto-expand them). Delete any stray zip files.
