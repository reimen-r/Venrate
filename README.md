<div align="center">

<img src="public/logo.svg" alt="Venrate Logo" width="200" />

# Venrate

### Monitor de Divisas Venezolano — BCV, Euro & Binance P2P en tiempo real

<a href="https://vercel.com"><img src="https://img.shields.io/badge/deploy-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white" alt="Vercel" /></a>
<img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=white" alt="React 19" />
<img src="https://img.shields.io/badge/PWA-ready-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white" alt="PWA" />
<img src="https://img.shields.io/badge/Tailwind-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
<img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />

**🌐 Live app:** [venrate-steel.vercel.app](https://venrate-steel.vercel.app)

---

</div>

## 🚀 ¿Qué es Venrate?

**Venrate** es un monitor de tasas de cambio venezolano que rastrea el precio del bolívar frente a las principales divisas. Consulta datos de **BCV (USD/EUR)** y **Binance P2P (USDT)**, y te ofrece una calculadora interactiva, alertas configurables con notificaciones nativas, gráficos históricos y análisis del spread entre el mercado oficial y el paralelo.

Diseñado como una **PWA instalable** con soporte offline — instálalo en tu teléfono y mantente informado incluso sin conexión.

> **Sobre la frescura de los datos:** el tipo P2P se actualiza continuamente, mientras que la referencia del BCV se publica una vez al día (el BCV actualiza su tasa cada ~2 días). Por eso cada tarjeta muestra el % **desde el último movimiento real** de esa tasa, y la app etiqueta sus valores como `ESTIMADO` —nunca `EN VIVO`— si ninguna fuente responde.

## ✨ Funcionalidades

- **📈 Tasas en vivo** — BCV (USD), BCV (EUR) y Binance P2P (USDT) con actualización automática
- **📊 Cambio real por tasa** — Cadabadge muestra el % desde el último movimiento real de esa tasa (la del BCV se mueve cada ~2 días, no cada refresco)
- **🧮 Calculadora** — Convierte entre VES y cualquier divisa monitoreada
- **📊 Análisis de spread** — Medidor visual del diferencial entre mercado oficial y paralelo
- **🔔 Alertas de precio** — Disparadores "mayor que / menor que / igual a" con notificaciones nativas del navegador y vibración
- **🤖 Alertas inteligentes** — Fluctuaciones, resúmenes diarios y avisos de brecha BCV-paralelo (opt-in)
- **📉 Gráficos históricos** — Gráfica de área SVG interactiva con vistas de 24 horas y 7 días
- **📱 PWA** — Instalable en móvil y escritorio, offline-first con caché de service worker
- **🌗 Modo oscuro / claro** — Sistema de diseño "Aurora Night" con tokens de color semánticos
- **👁 Vista compacta** — Alterna un layout minimalista para pantallas pequeñas
- **⚖️ Ecualización BCV** — Establece temporalmente todas las tasas al valor BCV para escenarios de precios uniformes
- **💾 Estado persistente** — Alertas y preferencias guardadas en localStorage
- **🛟 Estado de datos honesto** — Si ninguna fuente responde, la app marca las tasas como `ESTIMADO` en vez de presentarlas como en vivo

## 📸 Capturas de pantalla

| Dashboard | Calculadora | Historial |
|:---------:|:-----------:|:---------:|
| <img src="screenshots/dashboard.png" width="220" /> | <img src="screenshots/calculator.png" width="220" /> | <img src="screenshots/history.png" width="220" /> |

| Alertas | Ajustes | |
|:-------:|:--------:|:--------:|
| <img src="screenshots/alerts.png" width="220" /> | <img src="screenshots/settings.png" width="220" /> | |

## 🛠 Tech Stack

| Capa | Tecnología |
|------|------------|
| **Frontend** | React 19 · TypeScript · Tailwind CSS 4 · Vite |
| **Backend** | Serverless function `/api/rates` (Vercel) · Express para dev local |
| **Animación** | [Motion](https://motion.dev) (antes Framer Motion) |
| **Gráficos** | SVG propio (`src/components/RateChart.tsx`) — sin librería de charts |
| **Dropdowns** | Componente propio accesible (`role="combobox"` / `listbox` / `option`) |
| **Tipografías** | Inter · JetBrains Mono · Space Grotesk — woff2 variables autoalojados |
| **Compartir imagen** | [html-to-image](https://github.com/bubkoo/html-to-image) (carga diferida bajo demanda) |
| **Iconos** | [Lucide React](https://lucide.dev) |
| **PWA** | [vite-plugin-pwa](https://vite-pwa-org.netlify.app) + Workbox |
| **Seguridad** | Headers de seguridad en `vercel.json` · Helmet + express-rate-limit (30 req/min) en dev local |
| **Deploy** | [Vercel](https://vercel.com) (estático CDN + serverless) |

### 🎨 Sistema de diseño — "Aurora Night"

- Paneles de glassmorphism (`glass`, `glass-strong`, `glass-card`)
- Tokens de color semánticos (`text-on-surface`, `text-primary`, `text-secondary`, etc.)
- **Oscuro por defecto**, con soporte completo de modo claro vía clase `html.light`
- Soporte de movimiento reducido (`prefers-reduced-motion: reduce`)
- **Tipografías:** Space Grotesk (títulos), JetBrains Mono (datos), Inter (cuerpo) — autoalojadas en `src/assets/fonts/` (woff2 variables, sin peticiones a terceros)
- Fondo aurora animado con deriva de keyframes CSS

## 🚀 Empezando

### Prerrequisitos

- [Node.js](https://nodejs.org) 18+
- npm (incluido con Node)

### Instalación

```bash
# Clonar el repositorio
git clone https://github.com/reimen-r/Venrate.git
cd Venrate

# Instalar dependencias
npm install
```

### Desarrollo

```bash
npm run dev
```

Abre en `http://localhost:3000`. El servidor Express proxya Vite para HMR durante el desarrollo.

### Build de producción

```bash
npm run build        # vite build + bundle de la función + esbuild del server Express
npm run start        # sirve dist/ con el server Express (smoke test local)
```

`npm run build:vercel` es lo que ejecuta Vercel: `vite build` + el bundle de `api/rates.js` (sin el `dist/server.cjs`, que filtraría el código del servidor en la CDN).

### Linting

```bash
npm run lint
```

Ejecuta el chequeo de tipos de TypeScript (`tsc --noEmit`).

## 🔧 Variables de Entorno

| Variable | Requerida | Descripción |
|----------|-----------|-------------|
| `PORT` | No | Puerto del servidor dev (por defecto `3000`) |
| `VITE_POSTHOG_KEY` | No | PostHog analytics (Inicialización lazy en cliente si está definida) |
| `WARM_URL` | Solo GitHub Action | URL del endpoint a pinguear en el keep-warm (`.../api/rates`) |

## ⚡ Rendimiento

La app se optimizó para arrancar y responder lo más rápido posible en móvil. Mediciones tomadas con Chromium headless a 390×844.

### Tamaño del bundle (gzip)

| Chunk | Antes | Ahora | |
|-------|------:|------:|---|
| `index` (runtime) | 112,6 kB | 112,8 kB | — |
| `DashboardTab` (pestaña inicial) | 47,2 kB | **9,5 kB** | **−80 %** |
| `HistoryTab` | 108,8 kB | **5,9 kB** | **−95 %** |
| `html-to-image` | dentro del chunk inicial | **5,4 kB diferido** | se carga al compartir |
| **Ruta crítica total** | **159,8 kB** | **122,3 kB** | **−23 %** |
| Precache del service worker | 992 KiB | **657 KiB** | −34 % |

### Qué lo hizo posible

- **Cero librerías pesadas.** `@headlessui/react` arrastraba floating-ui + react-aria + react-stately (396 kB raw / ~110 kB gzip) para un menú de 4 opciones → dropdown propio. `recharts` arrastraba redux + d3 + immer (1,2 MB raw) para un gráfico → SVG propio.
- **Tipografías autoalojadas.** Las tres familias son *variable fonts*: un archivo por subconjunto cubre todos los pesos, así que 8 woff2 reemplazan a los 68 que servía Google Fonts. Sin peticiones a terceros y `html-to-image` puede embeber las fuentes reales en la tarjeta compartida (con el CSS cross-origin de Google caía a fuentes del sistema).
- **Carga diferida real.** `html-to-image` se importa dinámicamente al compartir; el chunk del dashboard va precargado con `modulepreload`; el resto de pestañas se precargan en idle.
- **Transiciones sin tiempo muerto.** `AnimatePresence mode="popLayout"` monta la pestaña entrante de inmediato: **~17 ms** entre el clic y el render, sin layout shift.
- **Una sola petición a la vez.** Guarda de *single-flight*, timeout por intento y rate-limit de ráfagas: cambiar de pestaña 8 veces seguidas = **0** llamadas extra a `/api/rates`.
- **Renderizados que no se repiten.** `setRates` conserva la identidad de los objetos cuando el valor no cambia, así que un poll cada 60 s no dispara una cascada de re-renders.
- **Menos rasterizado.** El blur del fondo aurora bajó de 80 px a 32 px (los degradados ya son suaves): el scroll pasó de **46,8 a 60,4 FPS**.

### Latencias medidas

| Interacción | Antes | Ahora |
|-------------|------:|------:|
| Scroll (FPS) | 46,8 | **60,4** |
| Número hero estabilizándose | 3,15 s | **0,52 s** |
| Cambio de pestaña (clic → render) | — | **17 ms** |
| Arranque en frío del endpoint | ~12 s | **~6 s** (410 ms con fuentes calientes) |

## 🌐 Fuentes de Datos

El endpoint `/api/rates` consulta **cuatro fuentes en paralelo** y aplica una precedencia strictta:

1. **Primaria:** `open.er-api.com` para las tasas oficiales de BCV USD y EUR (fuente confiable, se actualiza 1× al día). Necesita **dos** peticiones: sus endpoints son internamente inconsistentes entre sí, así que derivar el EUR/VES desde la respuesta en USD introduce un error del 0,22 %.
2. **Complementaria:** `monitordedivisavenezuela.com` (scraping) y `usdt.com.ve` para el mercado P2P — esta última es la fuente realmente en vivo (expone `usdtRate`, `buyRate`, `sellRate` y su propio `brecha`).
3. **Validación de plausibilidad:** los valores fuera del rango 500–1500 VES se rechazan para evitar datos corruptos del scraping.
4. **Caché:** caché por instancia (memoria del server / lambda caliente) de 5 minutos con [Stale-While-Revalidate](https://web.dev/stale-while-revalidate/) — las cachés expiradas se sirven al instante mientras una petición en segundo plano las refresca.
5. **Keep-warm:** GitHub Action cada 5 min (ver Deployment) mantiene una instancia lambda tibia con datos frescos.
6. **Honestidad del estado:** si *ninguna* fuente responde, la API devuelve valores estimados marcados con `isFallback`, se sirven **sin caché** (`Cache-Control: no-store`) y la app los etiqueta como `ESTIMADO` en vez de `EN VIVO`.
7. **Cambio por tasa:** el porcentaje se mide desde el último movimiento real de cada tasa, no contra el refresco anterior — si no, la del BCV (que se mueve cada ~2 días) mostraría `+0,00 %` casi siempre.

## 📦 Estructura del Proyecto

```
Venrate/
├── server.ts              # Servidor Express (dev local: tsx + vite middleware)
├── api/
│   └── rates.js           # Serverless function /api/rates (bundle esbuild, versionado en git)
├── shared/
│   ├── rates.ts           # Lógica de fetching de tasas compartida (server + serverless)
│   └── vercel-handler.ts  # Código fuente de la función serverless (se bundera a api/rates.js)
├── src/
│   ├── main.tsx           # Punto de entrada de React + error boundary
│   ├── App.tsx            # Centro de estado + routing lazy por tabs
│   ├── constants.ts       # Intervalos, umbrales, tasas de respaldo
│   ├── types.ts           # Interfaces TypeScript
│   ├── index.css          # Tailwind + tokens de diseño Aurora Night + @font-face
│   ├── assets/
│   │   └── fonts/         # woff2 variables autoalojados (latin / latin-ext / greek)
│   ├── lib/
│   │   ├── analytics.ts   # PostHog lazy (solo si VITE_POSTHOG_KEY está definida)
│   │   └── notifications.ts  # API de Notificación nativa + Vibración
│   └── components/
│       ├── DashboardTab.tsx          # Tasas en vivo, calculadora, spread
│       ├── CurrencySelect.tsx        # Dropdown de divisas (propio, accesible)
│       ├── ShareableConversionCard.tsx # Tarjeta de conversión para compartir
│       ├── HistoryTab.tsx            # Historial de tasas
│       ├── RateChart.tsx             # Gráfica de área SVG (sin librería externa)
│       ├── AlertsTab.tsx             # Alertas de precio + toggles inteligentes
│       ├── SettingsTab.tsx           # Modo oscuro, vista compacta, widgets
│       ├── TopAppBar.tsx             # Header con elevación al hacer scroll
│       ├── BottomNavBar.tsx          # Navegación flotante
│       ├── Background.tsx            # Animación de orbes aurora
│       ├── AnimatedNumber.tsx        # Componente de conteo con spring
│       ├── SkeletonCard.tsx          # Placeholder de carga
│       └── ErrorBoundary.tsx         # Wrapper de error boundary
└── public/
    ├── favicon.svg
    ├── logo.svg
    ├── og-image.svg
    ├── manifest.json
    └── icon-{192,512}.png
```

## ▲ Deployment (Vercel)

La app se despliega en **Vercel**: la SPA se sirve desde la CDN y `/api/rates` corre como función serverless (source en `shared/vercel-handler.ts`, bunderada a `api/rates.js` por esbuild en el buildCommand).

```bash
# Primer deploy / deploy manual
vercel --prod

# Post-deploy: configurar variable de entorno
#   VITE_POSTHOG_KEY → Settings > Environment Variables
```

### Keep-warm (GitHub Action)

El plan Hobby de Vercel solo permite crons 1x/día, así que un GitHub Action (`.github/workflows/keep-warm.yml`) hace ping a `/api/rates` cada 5 minutos para mantener la cache de tasas caliente y fresca.

**Configuración requerida:** en el repo de GitHub → *Settings > Secrets and variables > Actions*, crea el secreto `WARM_URL` con la URL del deploy (ej. `https://venrate-steel.vercel.app/api/rates`).

---

<div align="center">
  <sub>Hecho con <code>motion/react</code>, animaciones spring & mucho café ☕</sub>
</div>
