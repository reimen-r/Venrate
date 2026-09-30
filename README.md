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

**Venrate** es un monitor de tasas de cambio venezolano que rastrea en **tiempo real** el precio del bolívar frente a las principales divisas. Consulta datos en vivo de **BCV (USD/EUR)** y **Binance P2P (USDT)**, y te ofrece una calculadora interactiva, alertas configurables con notificaciones nativas, gráficos históricos y análisis del spread entre el mercado oficial y el paralelo.

Diseñado como una **PWA instalable** con soporte offline — instálalo en tu teléfono y mantente informado incluso sin conexión.

## ✨ Funcionalidades

- **📈 Tasas en vivo** — BCV (USD), BCV (EUR) y Binance P2P (USDT) con actualización automática
- **🧮 Calculadora** — Convierte entre VES y cualquier divisa monitoreada
- **📊 Análisis de spread** — Medidor visual del diferencial entre mercado oficial y paralelo
- **🔔 Alertas de precio** — Disparadores "mayor que / menor que / igual a" con notificaciones nativas del navegador y vibración
- **🤖 Alertas inteligentes** — Fluctuaciones, resúmenes diarios y avisos de brecha BCV-paralelo (opt-in)
- **📉 Gráficos históricos** — Gráfica de área interactiva (Recharts) con vistas de 7 y 30 días
- **📱 PWA** — Instalable en móvil y escritorio, offline-first con caché de service worker
- **🌗 Modo oscuro / claro** — Sistema de diseño "Aurora Night" con tokens de color semánticos
- **👁 Vista compacta** — Alterna un layout minimalista para pantallas pequeñas
- **⚖️ Ecualización BCV** — Establece temporalmente todas las tasas al valor BCV para escenarios de precios uniformes
- **💾 Estado persistente** — Alertas y preferencias guardadas en localStorage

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
| **Gráficos** | [Recharts](https://recharts.org) |
| **Dropdowns** | [Headless UI](https://headlessui.com) (Listbox) |
| **Compartir imagen** | [html-to-image](https://github.com/bubkoo/html-to-image) |
| **Iconos** | [Lucide React](https://lucide.dev) |
| **PWA** | [vite-plugin-pwa](https://vite-pwa-org.netlify.app) + Workbox |
| **Seguridad** | Headers de seguridad en `vercel.json` · Helmet + express-rate-limit (30 req/min) en dev local |
| **Deploy** | [Vercel](https://vercel.com) (estático CDN + serverless) |

### 🎨 Sistema de diseño — "Aurora Night"

- Paneles de glassmorphism (`glass`, `glass-strong`, `glass-card`)
- Tokens de color semánticos (`text-on-surface`, `text-primary`, `text-secondary`, etc.)
- **Oscuro por defecto**, con soporte completo de modo claro vía clase `html.light`
- Soporte de movimiento reducido (`prefers-reduced-motion: reduce`)
- **Tipografías:** Space Grotesk (títulos), JetBrains Mono (datos), Inter (cuerpo)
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
npm run build
npm run start
```

Compila la SPA con Vite, empaqueta el servidor Express con esbuild y sirve todo desde `dist/`.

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

## 🌐 Fuentes de Datos

El endpoint `/api/rates` usa una cadena de respaldo de múltiples capas:

1. **Primaria:** `open.er-api.com` para tasas oficiales de BCV USD/EUR (fuente confiable)
2. **Complementaria:** `monitordedivisavenezuela.com` (scraping) y `usdt.com.ve` para datos del mercado venezolano
3. **Validación de plausibilidad:** los valores fuera del rango 500–1500 VES se rechazan para evitar datos corruptos del scraping
4. **Caché:** caché por instancia (memoria del server / lambda caliente) de 5 minutos con [Stale-While-Revalidate](https://web.dev/stale-while-revalidate/) — las cachés expiradas se sirven al instante mientras una petición en segundo plano las refresca
5. **Keep-warm:** GitHub Action cada 5 min (ver Deployment) mantiene una instancia lambda tibia con datos frescos

## 📦 Estructura del Proyecto

```
Venrate/
├── server.ts              # Servidor Express (dev local + respaldo Railway)
├── api/
│   └── rates.js           # Serverless function /api/rates (bundle generado por esbuild, gitignored)
├── shared/
│   ├── rates.ts           # Lógica de fetching de tasas compartida (server + serverless)
│   └── vercel-handler.ts  # Código fuente de la función serverless (se bundera a api/rates.js)
├── src/
│   ├── main.tsx           # Punto de entrada de React + error boundary
│   ├── App.tsx            # Centro de estado + routing lazy por tabs
│   ├── constants.ts       # Intervalos, umbrales, tasas de respaldo
│   ├── types.ts           # Interfaces TypeScript
│   ├── index.css          # Tailwind + tokens de diseño Aurora Night
│   ├── lib/
│   │   └── notifications.ts  # API de Notificación nativa + Vibración
│   └── components/
│       ├── DashboardTab.tsx          # Tasas en vivo, calculadora, spread
│       ├── CurrencySelect.tsx        # Dropdown de divisas (Headless UI)
│       ├── ShareableConversionCard.tsx # Tarjeta de conversión para compartir
│       ├── HistoryTab.tsx            # Gráficos históricos (Recharts)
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

### Rails de respaldo

Railway sigue configurado como respaldo (mismo repo, `server.ts` intacto). Si algún día quieres volver a Railway: `railway up --detach --service venrate` (el activo es `venrate`, no `Venrate`).

---

<div align="center">
  <sub>Hecho con <code>motion/react</code>, animaciones spring & mucho café ☕</sub>
</div>
