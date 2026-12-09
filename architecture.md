# Architecture — Venrate

Documento de arquitectura de **Venrate**, monitor de divisas venezolano (React 19 PWA + serverless Vercel).

---

## 1. Vista General

```
┌────────────────────────────  Cliente (PWA)  ────────────────────────────┐
│  React 19 SPA (Vite build, target esnext)                               │
│  ┌──────────┐  ┌────────────┐  ┌───────────┐  ┌────────────┐            │
│  │ Dashboard │  │  Historial │  │  Alertas  │  │  Ajustes   │  (lazy)   │
│  └─────┬────┘  └─────┬──────┘  └─────┬─────┘  └─────┬──────┘            │
│        │             App.tsx (estado central + toasts + alertas)         │
│        │  fetch('/api/rates')   Web Share · html-to-image · notifications │
└────────┼─────────────────────────────────────────────────────────────────┘
         │ HTTPS
┌────────┴──────────────────────  Servidor  ─────────────────────────────┐
│  Express (server.ts → dist/server.cjs via esbuild)                      │
│  ├─ /api/rates → cache pre-serializado + SWR (5 min) + rate limit 30/m │
│  ├─ /assets/*  → estáticos inmutable 1y                                 │
│  ├─ /sw.js, /  → no-cache                                               │
│  └─ fetchRates(): er-api (USD/EUR) + scrape www.usdt.com.ve + www monitor│
└────────┬─────────────────────────────────────────────────────────────────┘
         │ HTTPS (4 fetches externos, timeout 6s, redirect:error)
   ┌─────┴──────┐   ┌─────────────────────┐   ┌──────────────────┐
   │ open.er-api│   │ www.usdt.com.ve(2)  │   │ www.monitordediv…│
   └────────────┘   └─────────────────────┘   └──────────────────┘
```

---

## 2. Stack

| Capa | Tecnología | Notas |
|------|------------|-------|
| UI | React 19 + TypeScript | StrictMode, `React.memo` en componentes pesados |
| Build | Vite 6 (`build.target: 'esnext'`) | Sin soporte de navegadores viejos (intencional) |
| Estilos | Tailwind CSS 4 (`@tailwindcss/vite`) | Tokens `@theme`, dark variant |
| Backend | Serverless `/api/rates` (Vercel) + Express dev | Lógica compartida en `shared/rates.ts` |
| Animación | Motion v12 (`motion/react`) | — |
| Charts | SVG propio (`RateChart.tsx`) | AreaChart sin librería externa |
| Dropdowns | Componente propio | CurrencySelect (combobox accesible) |
| PWA | vite-plugin-pwa + Workbox | autoUpdate |
| Analítica | PostHog (lazy) | `src/lib/analytics.ts` |
| Seguridad | Headers en `vercel.json` + Helmet/express-rate-limit (solo Express) | — |
| Deploy | Vercel (CDN + serverless) | Keep-warm: GitHub Action cada 5 min |

---

## 3. Estructura del Repositorio

```
Venrate/
├── server.ts            # Express: API + serving estático (dev local únicamente)
├── api/
│   └── rates.js         # Bundle esbuild de shared/vercel-handler.ts (gitignored, generado en build)
├── shared/
│   ├── rates.ts         # Lógica de fetching de tasas (compartida por ambos runtimes)
│   └── vercel-handler.ts # Código fuente de la función serverless Vercel
├── vite.config.ts       # React + Tailwind + PWA + plugin preload dashboard
├── index.html           # HTML raíz, fonts preconnect, OG tags, html.dark
├── tsconfig.json
├── package.json         # Scripts: dev/build/start/lint/clean/preview
├── public/
│   ├── manifest.json    # Manifest PWA estático (editarlo directo, no vite.config)
│   ├── favicon.svg / logo.svg / og-image.svg
│   └── icon-{192,512}.png
├── src/
│   ├── main.tsx         # createRoot + ErrorBoundary
│   ├── App.tsx          # Hub de estado: rates, alerts, prefs, toasts
│   ├── types.ts         # ExchangeRate, PriceAlert, HistoricalDataPoint, IntelligentAlerts
│   ├── constants.ts     # Intervalos, thresholds, fallback rates
│   ├── index.css        # Tokens Aurora Night + utilities + keyframes
│   ├── lib/
│   │   ├── notifications.ts   # Notification API + vibración
│   │   └── analytics.ts       # PostHog lazy (requestIdleCallback)
│   └── components/
│       ├── DashboardTab.tsx       # Hero, calculadora, spread/forecast, share modal
│       ├── HistoryTab.tsx         # AreaChart + desglose OHLC (mock escalado)
│       ├── AlertsTab.tsx          # Form + lista + toggles inteligentes
│       ├── SettingsTab.tsx        # Preferencias, widgets, notificaciones
│       ├── TopAppBar.tsx / BottomNavBar.tsx / Background.tsx
│       ├── CurrencySelect.tsx / ShareableConversionCard.tsx
│       ├── AnimatedNumber.tsx / SkeletonCard.tsx / ErrorBoundary.tsx
└── dist/                # Build (gitignored)
```

---

## 4. Backend

### 4.0 Doble runtime (`shared/rates.ts`)

Toda la lógica de fetching de tasas vive en `shared/rates.ts` y la consumen **dos runtimes**:

| Runtime | Archivo | Cuándo se usa |
|---------|---------|---------------|
| Express | `server.ts` | Dev local (`npm run dev`); `npm start` = smoke test en prod |
| Vercel Node serverless | `shared/vercel-handler.ts` → bundle esbuild a `api/rates.js` (ESM, `--packages=external`) | Producción (`https://venrate-steel.vercel.app`) |

En Vercel la SPA es estática vía CDN; `/api/rates` es una función con cache en scope de módulo (por instancia caliente). Refresh en background vía `waitUntil` (`@vercel/functions`); el header `x-vercel-cron` refresca sincrónicamente. El keep-warm real es el GitHub Action `keep-warm.yml` (cron Hobby de Vercel = 1x/día). Headers de seguridad y cache-headers estáticos viven en `vercel.json`; sin rate-limit por IP en serverless (per-instancia, inútil — el edge de Vercel absorbe DDoS). El bundle va a `api/rates.js` porque Vercel no detecta `.cjs` como función; nunca editar `api/rates.js` directamente.

### 4.1 Inicio (server.ts, dev local)
1. `app.set('trust proxy', 1)` — keys el rate limiter en la IP real del cliente tras proxies de red (LAN). Legacy de Railway, se mantiene por paridad de dev. (No aplica en la función Vercel.)
2. `compression()` + `helmet()` con `contentSecurityPolicy: false` y `crossOriginEmbedderPolicy: false` (necesario para cargar fuentes/scripts externos y Web Share).
3. Rate limiter: 30 req/min por IP solo en `/api/`.
4. **Pre-warm**: `updateRatesInBackground()` al arrancar para que la primera request tenga cache.
5. En dev monta middleware Vite (HMR); en prod sirve `dist/`.

### 4.2 Caché con SWR

```ts
cache = { mainData, bcvData, timestamp, json }
```

- `CACHE_TTL = 300000` (5 min). `json` es la respuesta **pre-serializada** (`JSON.stringify` una sola vez por refresh).
- Endpoint `/api/rates`:
  1. Cache fresco → `res.send(cache.json)` (cero serialización, `Content-Type` fijo).
  2. Cache expirado → sirve stale **al instante** y dispara `updateRatesInBackground()` (stale-while-revalidate).
  3. Sin cache → `fetchRates()` síncrono (o fallback realista).
- Headers: `Cache-Control: public, max-age=30, stale-while-revalidate=300`.

### 4.3 Pipeline de fetch de tasas (`fetchRates`)

Orden de precedencia y validación:

1. **Primaria — er-api** (USD y EUR en paralelo via `Promise.all`): `open.er-api.com/v6/latest/USD|EUR` → `rates.VES`. Fuente confiable; nunca dejar que un scrape la sobreescriba.
2. **Secundarias en paralelo** (IIFEs async + `Promise.all`, ambas contra el host `www.` — el apex redirige (307/308) y eso rompe `redirect: 'error'`):
   - `www.usdt.com.ve` → regex `\"usdtRate\": ([\d.]+)` → Binance P2P. **El host debe ser `www.`** — el apex manda 307/308 que rompen `redirect: 'error'` (si el scrape falla, P2P/paralelo se muestran con margen fijo: `bcvUsd*1.1911`/`*1.1769`).
   - `www.monitordedivisavenezuela.com` → regex `"bcv": …,"euro": …,"parallel": …` (toma el último item válido). Solo rellena valores que er-api **no** proveyó.
3. **Guardia de plausibilidad** `isPlausible()`: rechaza valores fuera de **500–1500 VES** (corrige datos corruptos 10x menores, p. ej. `68` en vez de `773`).
4. **Completar huecos** con márgenes de mercado reales: `paralelo = bcvUsd * 1.1769`, `binance = bcvUsd * 1.1911`.
5. **Fallback final**: si todo falla y no hay cache → `getRealisticFallbackData()` (random walk ±0.15 sobre `BASE_RATES`).
6. **`change` real**: `pctChange(prev, cur)` compara contra el valor previo cacheado; 0 si no hay previo.

**Requisitos de todo fetch externo** (los 4): `signal: AbortSignal.timeout(6000)` + `redirect: 'error'` + User-Agent de navegador en los scrapes. Copiar este patrón para cualquier fuente nueva.

### 4.4 Forma de la respuesta

```json
{
  "main": { "monitors": { "bcv": {"price","change"}, "enparalelovzla": {…}, "binance": {…} } },
  "bcv":  { "monitors": { "usd": {"price","change"}, "eur": {"price","change"} } },
  "isFallback": false
}
```

El cliente mapea `bcv.monitors.usd.price` → BCV USD, `bcv.monitors.eur.price` → BCV EUR, `main.monitors.binance.price` → P2P USDT.

---

## 5. Frontend

### 5.1 Estado central (`App.tsx`)

Un solo componente raíz concentra estado y efectos:

| Estado | Fuente | Persistencia |
|--------|--------|--------------|
| `rates` | `/api/rates` + fallbacks | — |
| `alerts` | `venrate-alerts` | localStorage |
| `intelligentAlerts` | `venrate-intelligent-alerts` | localStorage |
| `widgetRateIds` | `venrate-widgets` | localStorage |
| `isCompactView` | `isCompactView` | localStorage |
| `isEqualizedToBcv` | `isEqualizedToBcv` | localStorage |
| `isDarkMode` | default `true` → toggles `html.dark/.light` | — |
| `toast` | local | — |

**Ciclo de vida de rates**:
1. Fetch inicial en mount.
2. `setInterval` cada `AUTO_REFRESH_INTERVAL` (60 s) **solo si** pestaña visible y online.
3. `visibilitychange` → refetch al volver.
4. Retry: `API_RETRY_ATTEMPTS` (3) con `API_RETRY_DELAY` (1.5 s).
5. `updateRatesFromApi()` actualiza `rates` mapeando el JSON; los campos faltantes caen a defaults.

### 5.2 Code Splitting y Carga

- **`React.lazy`** para los 4 tabs, con wrapper de named exports:
  ```tsx
  const DashboardTab = lazy(() => import('./components/DashboardTab').then(m => ({ default: m.DashboardTab })));
  ```
- **`DashboardTab` es `modulepreload`'d** en `index.html` por el plugin `preloadDashboardChunk` (`vite.config.ts`): el tab inicial pinta sin flash de Suspense.
- **Prefetch post-inicial**: tras el primer load, `App.tsx` importa dinámicamente History/Alerts/Settings (~2 s idle) → cambio de tab instantáneo.
- PostHog: lazy vía `requestIdleCallback` (fallback setTimeout 3 s), solo si `VITE_POSTHOG_KEY` está definido. Un import estático costaría ~85 kB gz en el camino crítico — no revertir.

### 5.3 Transición de Tabs

`AnimatePresence mode="popLayout"` keyed por `activeTab`, fade + slide + scale (0.18 s enter / 0.09 s exit). `popLayout` y no `wait`: con `wait` la pestaña entrante no se monta hasta que termina de salir la saliente (tiempo muerto); con `popLayout` el montaje es inmediato (~17 ms clic → render, sin layout shift). Dentro de cada tab, entradas escalonadas con `containerVariants`/`itemVariants`.

### 5.4 Sistema de Alertas (frontend)

- Evaluación en `App.tsx` mediante `prevRatesRef`: cuando `rates` cambia, compara el valor anterior vs. nuevo por alerta.
- Se dispara solo en **transición** de umbral (`triggered && !wasAlready`), evitando re-disparos.
- Acciones: toast `alert_triggered` + `sendNativeNotification()` (service worker → `registration.showNotification`, fallback `new Notification`) + `vibrateOnAlert()` (`[150, 80, 150]`).

### 5.5 Calculadora (`DashboardTab.tsx`)

- `CALCULATOR_CURRENCIES`: VES (1), USD_B, EUR, USDT — cada una con `getRate(rates)` y fallback numérico.
- Conversión: `convertedAmount = (calcAmount * fromRate) / toRate`.
- **Formato es-VE** (ver design-system §10): inputs VES `type="text"`, format-on-blur, `formatVESInput`/`parseVES` helpers; resultados < 1 con 4 decimales.
- Swap auto si se selecciona la misma divisa en ambos lados.
- Compartir imagen: `ShareableConversionCard` (forwardRef) → `toPng` (pixelRatio 2, fondo `#0a0d1a`) → Web Share con archivos → fallback descarga.

### 5.6 Historial (`HistoryTab.tsx`)

- Datos **mock** (`MOCK_*_HISTORY`) escalados a la tasa viva por ratio (`liveRate / raw[0].rate`).
- 24h: 12 puntos generados por `generate24hData` (onda seno + semilla por currency).
- `chartData` une las 3 series con los mismos timestamps. Dominio Y proporcional al rango observado (padding ~20% por lado, ticks nice 1/2/5×10^n); área bajo la línea dentro de los segmentos observados y puente punteado sin relleno en huecos >15 min.
- En modo ecualizado, USDT usa la tasa BCV.

### 5.7 PWA / Service Worker (`vite.config.ts`)

- `registerType: 'autoUpdate'`, `manifest: false` (el manifest es el archivo estático `public/manifest.json`).
- `workbox.globPatterns`: precache de js/css/html/ico/png/svg/json/woff2 (`globIgnores` excluye los subconjuntos `latin-ext` y `greek`).
- Runtime caching:
  - `/api/*` → **NetworkFirst** (timeout 10 s, cache 1 h, 50 entradas).
- Las fuentes son locales (`src/assets/fonts/`), no hay caching de terceros.
- `sw.js` y `index.html` se sirven con `no-cache` para permitir actualizaciones; `/assets` inmutable 1 año.

---

## 6. Flujo de Datos (Actualización de Tasas)

```
[App.tsx] setInterval 60s / visibility / refresh
   │ fetch('/api/rates')
   ▼
[server.ts /api/rates]
   ├─ cache fresco? ──► res.send(cache.json)      ← O(1), sin I/O
   ├─ cache expirado? ─► sirve stale + updateRatesInBackground()
   │                       └─ fetchRates() (paralelo, timeouts 6s)
   │                           ├─ er-api USD/EUR (primaria)
   │                           ├─ usdt.com.ve (P2P) ─┐ paralelo
   │                           ├─ monitordedivisa… ──┘
   │                           └─ isPlausible(500–1500) → completar → cache.json
   └─ sin cache? ─► fetchRates() síncrono o fallback realista
   ▼
[App.tsx] mapea JSON → rates → Dashboard hero flash / History ratio / alertas
```

---

## 7. Seguridad

| Riesgo | Mitigación |
|--------|-----------|
| Rate-limit DoS (IP compartida por proxy) | `app.set('trust proxy', 1)` + limiter 30 req/min. Confirmado como finding real. |
| SSRF / redirects a hosts internos | `redirect: 'error'` en todos los fetch externos. |
| Fetch colgado (upstream lento) | `AbortSignal.timeout(6000)` en los 4 fetches (un fetch sin timeout podía trabar el refresh ~5 min). |
| Datos corruptos del scraping | `isPlausible()` (500–1500 VES). |
| Dependencias muertas | `@google/genai` y `sharp` instalados pero **referenciados en ninguna parte** — no asumir integración Gemini. |
| Keys | Solo se leen `VITE_POSTHOG_KEY`, `PORT`, `NODE_ENV` (+ `DISABLE_HMR` en vite). `.env.example` tiene `GEMINI_API_KEY`/`APP_URL` muertos. |

---

## 8. Rendimiento y Bundling

| Optimización | Detalle |
|--------------|---------|
| Pre-serialización de cache | `res.send(cache.json)` nunca `res.json()` en el hot path. |
| Cache SWR | Stale servido en 0 ms; refresh en background. |
| Code splitting | 4 chunks lazy; dashboard modulepreload; prefetch de los otros 3 a ~2 s. |
| Fuentes autoalojadas | woff2 variables en `src/assets/fonts/` + `@font-face` en `index.css`. Sin peticiones a terceros. |
| PostHog lazy | `requestIdleCallback`/setTimeout 3 s; ~85 kB gz fuera del camino crítico. |
| `build.target: 'esnext'` | Navegadores modernos; bundle menor. |
| `<style>` tokens | Aurora usa CSS puro (sin librerías de partículas). |
| Shimmer skeletons | Durante el primer load. |

---

## 9. Despliegue (Vercel)

**Producción** — https://venrate-steel.vercel.app; auto-deploy en push a `main` (GitHub integration). `vercel.json` define todo:
- `framework: vite`, build `vite build` (`npm run build:vercel`) → `dist/` servido por CDN. **Sin rewrite catch-all**: no hay router cliente (tabs = estado); el SW cubre navegación offline con `NavigationRoute(index.html)`. Assets inexistentes 404 real sería el resultado correcto (en Express era `fallthrough:false`).
- Serverless function: source `shared/vercel-handler.ts`, bundlerada por esbuild a `api/rates.js` (ESM, `--packages=external`) en el buildCommand; committeada porque la detección de funciones es pre-build. Nunca bunderar `dist/server.cjs` al deploy (leaks el source full del server vía sourcemap).
- Headers estáticos: `/assets/*` 1y immutable, `sw.js` no-cache, `manifest.json` no-cache, security headers globales (nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy).
- Cron nativo 1x/día (`0 9 * * *`, límite del plan Hobby); el keep-warm real es el GitHub Action `.github/workflows/keep-warm.yml` (cada 5 min, secreto `WARM_URL`).
- Env var: `VITE_POSTHOG_KEY` (Production, visibilidad "config"). Redeploy necesario tras cambiarla.
- Rollback: `vercel rollback` o redeploy del commit anterior.

**Local** (paridad, ya sin Railway):
- Comandos de CI local: `npm run lint` (`tsc --noEmit`) → `npm run build` (vite + bundle función + esbuild server).
- `npm start` ejecuta `node dist/server.cjs` (smoke test local).
- `PORT`: `parseInt(process.env.PORT || '3000', 10)`; bind `0.0.0.0` (LAN testable).
- **Package manager**: solo npm. `bun.lock` está gitignored (Vercel lo detecta y cambiaría el package manager).
- **Windows**: `npm run clean` usa `rm -rf` (Unix only) — en PowerShell: `Remove-Item -Recurse -Force dist`.

---

## 10. Decisiones de Arquitectura (ADR resumido)

| Decisión | Por qué |
|----------|---------|
| Backend mínimo de una sola ruta | El producto es una SPA; `/api/rates` cubre el 100% del dato. Menos superficie = menos riesgo. |
| Cache pre-serializado + SWR en vez de BD/Redis | Las tasas cambian poco (5 min TTL) y el hit-rate es alto; una BD sería overkill y Redis añade latencia de red. |
| Scraping como fuente secundaria | er-api es confiable para BCV; los scrapes solo rellenan y jamás sobrescriben la fuente primaria válida. |
| Estado en localStorage, sin cuentas | MVP móvil-first sin backend de usuarios; sincronización cloud real es roadmap. |
| Historial mock escalado | Sin serie temporal persistida aún; el ratio sobre tasa viva da una gráfica creíble sin infraestructura de datos. |
| Tailwind 4 tokens en CSS, no JS | El theming (dark/light) vive en CSS variables; los componentes son agnósticos al tema. |
| `target: esnext` | La base de usuarios (Venezuela móvil) usa navegadores modernos; se prioriza tamaño/velocidad sobre compatibilidad legacy. |

---

## 11. Posibles Mejoras (Roadmap Técnico)

- Persistencia real de histórico (tabla por día → historial real en vez de mock).
- Sincronización de alertas server-side (hoy solo `localStorage` + notificaciones del navegador).
- Push remoto (Web Push + VAPID) para que las alertas lleguen con la app cerrada.
- Server-Sent Events / WebSocket para push de tasas en vez de polling 60 s.
- Tests automatizados (hoy: `tsc` + verificación manual).
- Observabilidad del pipeline de fetch (éxito/fallo por fuente).