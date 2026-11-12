<div align="center">

<a href="https://venrate-steel.vercel.app">
  <img src="screenshots/github-banner.png" alt="Venrate — Monitor de Divisas Venezolano" width="100%" />
</a>

<br />

# Venrate

**Monitor de divisas para Venezuela — BCV (USD / EUR) y Binance P2P (USDT) en una PWA rápida y offline-first.**

<p>
  <a href="https://venrate-steel.vercel.app"><img src="https://img.shields.io/badge/Live_App-venrate--steel.vercel.app-0ea5e9?style=for-the-badge&logo=vercel&logoColor=white" alt="Demo en vivo" /></a>
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=0f172a" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript 5.8" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
  <img src="https://img.shields.io/badge/PWA-Offline_Ready-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white" alt="PWA Ready" />
</p>

<p>
  <a href="#-descripción">Descripción</a> ·
  <a href="#-funcionalidades">Funcionalidades</a> ·
  <a href="#-capturas-de-pantalla">Capturas</a> ·
  <a href="#-arquitectura-y-fuentes-de-datos">Arquitectura</a> ·
  <a href="#-rendimiento">Rendimiento</a> ·
  <a href="#-desarrollo-local">Desarrollo local</a> ·
  <a href="#-despliegue">Despliegue</a>
</p>

</div>

---

## 📌 Descripción

**Venrate** centraliza en una sola interfaz móvil-first la referencia oficial del **Banco Central de Venezuela (USD y EUR)** y la cotización del mercado **Binance P2P (USDT)** frente al bolívar (`VES`).

Está construida como una **Progressive Web App (PWA)** ligera, instalable y pensada para redes móviles lentas o intermitentes, con énfasis en la **honestidad de los datos**:

- **Estado explícito de las tasas:** la barra superior y cada tarjeta distinguen entre tasas **Consultadas** (`CONSULTA`), recuperadas desde caché offline (`GUARDADAS`) o valores de respaldo (`ESTIMADO`), junto con la hora de consulta en horario de Caracas (`America/Caracas`).
- **Variación real por divisa:** cada indicador porcentual mide el cambio **desde el último movimiento real** de esa tasa (el BCV actualiza aproximadamente cada 2 días, mientras que el mercado P2P es intradía), evitando mostrar `+0,00 %` tras cada refresco de caché.
- **Sin valores estimados en caché:** cuando todas las fuentes externas fallan, `/api/rates` responde con `Cache-Control: no-store` para no contaminar la caché CDN ni el historial local.

---

## ✨ Funcionalidades

### 💱 Monitor de tasas y análisis de brecha
- **Tasas monitoreadas:** **BCV USD**, **BCV EUR** y **Binance P2P (USDT)** con actualización automática cada 60 s (solo con pestaña visible y conexión) más refresco manual.
- **Widgets configurables:** elige desde *Ajustes* qué tasas mostrar en *Inicio* (con al menos una siempre activa).
- **Análisis de brecha (Spread):** compara la tasa oficial frente al mercado P2P en porcentaje y en `VES` por unidad, con escala visual adaptativa más allá del 10 %.

### 🧮 Calculadora y tarjeta compartible
- **Conversión bidireccional:** convierte entre `VES`, `USD (BCV)`, `EUR (BCV)` y `USDT (P2P)` con atajo **Convertir** directo desde cada tarjeta de tasa.
- **Formato `es-VE` preciso:** separador de miles con punto y decimales con coma; formateo al perder el foco (*on-blur*) para no interrumpir la escritura, y 4 decimales automáticos en resultados menores a `1`.
- **Exportación como imagen:** genera tarjetas PNG (`html-to-image` cargado bajo demanda) con tipografías autoalojadas y las comparte mediante **Web Share API** (con descarga directa como respaldo).

### 📉 Historial local real
- **Observaciones del dispositivo:** registra automáticamente las consultas verificadas recibidas mientras la app está abierta (`localStorage`), filtrando estimaciones y deduplicando por divisa y timestamp del servidor en una ventana móvil de **7 días**.
- **Gráfica SVG propia (`RateChart.tsx`):** espaciado temporal real, cortes visuales en brechas mayores a 15 minutos, interacción táctil y control deslizante nativo accesible por teclado.
- **Desglose diario:** resumen por fecha con apertura, cierre, máximo y mínimo observados, con filtros de tendencia.

### 🔔 Alertas y personalización
- **Alertas de precio:** configura umbrales (`>`, `<`, `=`) con validación de hasta 2 decimales y prevención de duplicados; al cruzar el umbral mientras la app está abierta emite toast, notificación nativa del navegador y vibración.
- **Preferencias persistentes:** tema oscuro/claro (**Aurora Night**), vista compacta y opción de **igualar USDT al BCV** para escenarios de precios uniformes (sin alterar el historial ni las alertas de precio subyacentes).

---

## 📸 Capturas de pantalla

| Inicio | Calculadora | Historial |
| :---: | :---: | :---: |
| <img src="screenshots/dashboard.png" alt="Pantalla de inicio con tasas BCV y P2P" width="240" /> | <img src="screenshots/calculator.png" alt="Calculadora bidireccional es-VE" width="240" /> | <img src="screenshots/history.png" alt="Historial de tasas con gráfica SVG" width="240" /> |

| Alertas | Ajustes |
| :---: | :---: |
| <img src="screenshots/alerts.png" alt="Configuración de alertas de precio" width="240" /> | <img src="screenshots/settings.png" alt="Ajustes de apariencia y widgets" width="240" /> |

---

## 🏗 Arquitectura y fuentes de datos

Venrate comparte exactamente la misma lógica de obtención y validación de tasas (`shared/rates.ts`) entre el servidor de desarrollo local (`server.ts`) y la función serverless de producción (`shared/vercel-handler.ts` → `api/rates.js`):

```text
Cliente PWA (React 19 + Workbox)
   │  GET /api/rates (single-flight + timeout 10s + burst guard 15s)
   ▼
Endpoint /api/rates (Vercel Serverless o Express local)
   │  Caché en memoria 5 min · Stale-While-Revalidate · JSON pre-serializado
   ├──► open.er-api.com (/latest/USD y /latest/EUR)  ──► Primaria BCV USD / EUR
   ├──► www.usdt.com.ve                              ──► Primaria Binance P2P (USDT)
   └──► www.monitordedivisavenezuela.com             ──► Relleno secundario / paralelo
```

### Garantías del pipeline (`shared/rates.ts`)
1. **Concurrencia total:** las 4 consultas externas se ejecutan en paralelo dentro de un único `Promise.all`, reduciendo la latencia de arranque en frío a ~6 s en el peor caso (~410 ms con fuentes calientes).
2. **Precedencia estricta:** `open.er-api.com` (consultado por separado para USD y EUR para evitar inconsistencias internas de cruce) es la fuente primaria para BCV y nunca es sobrescrita por el scraping.
3. **Resiliencia y seguridad SSRF:** cada petición saliente exige `AbortSignal.timeout(6000)` y `redirect: 'error'`; los valores fuera del rango plausible (**500–1500 VES**) se descartan antes de llegar a caché.
4. **Caché inteligente:** en producción usa `public, max-age=30, s-maxage=300, stale-while-revalidate=600` y añade `X-Venrate-Cacheable: yes` para que Workbox cachee únicamente respuestas confirmadas.

---

## 🛠 Stack tecnológico

| Capa | Tecnología | Detalles |
| :--- | :--- | :--- |
| **Frontend** | React 19 · TypeScript 5.8 · Vite 6 | Code splitting por pestaña, `modulepreload` en `DashboardTab` |
| **Estilos** | Tailwind CSS 4 (`@tailwindcss/vite`) | Sistema **Aurora Night** con tokens `@theme` y modo claro/oscuro |
| **Animaciones** | Motion (`motion/react`) | `AnimatePresence mode="popLayout"`, soporte `prefers-reduced-motion` |
| **Visualización y UI** | SVG propio · Combobox propio · Lucide React | Sin librerías pesadas de charts o menús |
| **Tipografías** | Space Grotesk · JetBrains Mono · Inter | Fuentes variables `.woff2` autoalojadas (0 peticiones externas) |
| **Exportación** | `html-to-image` | Importación dinámica solo al compartir tarjeta |
| **PWA** | `vite-plugin-pwa` · Workbox | Precaché de assets (`latin`) + `NetworkFirst` en `/api/` |
| **Backend / API** | Vercel Serverless · Express 4 (dev local) | Helmet, compresión y `express-rate-limit` (30 req/min en local) |
| **Analítica** | PostHog (`posthog-js`) | Carga diferida vía `requestIdleCallback` solo si `VITE_POSTHOG_KEY` existe |

---

## ⚡ Rendimiento

Medido en Chromium headless (`390×844`):

| Métrica | Antes | Actual | Mejora |
| :--- | ---: | ---: | :---: |
| Chunk inicial `DashboardTab` (gzip) | 47,2 kB | **9,5 kB** | **−80 %** |
| Chunk `HistoryTab` (gzip) | 108,8 kB | **5,9 kB** | **−95 %** |
| Ruta crítica total (gzip) | 159,8 kB | **122,3 kB** | **−23 %** |
| Precaché del Service Worker | 992 KiB | **657 KiB** | **−34 %** |
| Fluidez de scroll | 46,8 FPS | **60,4 FPS** | **+29 %** |
| Estabilización del número principal | 3,15 s | **0,52 s** | **−83 %** |

---

## 💻 Desarrollo local

### Requisitos previos
- **Node.js** 20 o superior (recomendado Node 22 LTS)
- **npm** (gestor único del proyecto)

### Instalación y arranque

```bash
git clone https://github.com/reimen-r/Venrate.git
cd Venrate
npm install
npm run dev
```

La aplicación estará disponible en `http://localhost:3000` (enlazada en `0.0.0.0` para pruebas desde dispositivos móviles en la misma red local).

### Scripts disponibles

| Comando | Descripción |
| :--- | :--- |
| `npm run dev` | Inicia el servidor Express + middleware de Vite en el puerto `3000` |
| `npm run lint` | Ejecuta el chequeo estricto de tipos con TypeScript (`tsc --noEmit`) |
| `npm run build` | Build completo local: Vite SPA + bundle de función + `dist/server.cjs` |
| `npm run build:vercel` | Build de producción para Vercel (SPA estática + `api/rates.js`) |
| `npm run bundle:function` | Compila `shared/vercel-handler.ts` → `api/rates.js` con esbuild |
| `npm run start` | Sirve el build local de producción (`node dist/server.cjs`) |
| `npm run clean` | Elimina artefactos de compilación locales (`dist/`) |

### Variables de entorno

Ninguna variable es obligatoria para ejecutar la aplicación en local. Consulta `.env.example`:

| Variable | Entorno | Descripción |
| :--- | :--- | :--- |
| `PORT` | Local | Puerto del servidor Express (por defecto `3000`) |
| `VITE_POSTHOG_KEY` | Cliente (opcional) | Clave de proyecto PostHog; si se omite, el SDK se excluye del bundle |
| `WARM_URL` | GitHub Actions | URL completa de `/api/rates` usada por el workflow `keep-warm.yml` |

---

## 📁 Estructura del proyecto

```text
Venrate/
├── api/
│   └── rates.js                     # Función serverless empaquetada para Vercel
├── public/
│   ├── manifest.json                # Manifiesto PWA estático
│   ├── favicon.svg / logo.svg       # Identidad visual y meta OpenGraph
│   └── icon-{192,512}.png
├── screenshots/                     # Banner y capturas de pantalla de la app
├── shared/
│   ├── rates.ts                     # Lógica compartida de fetching y validación de tasas
│   └── vercel-handler.ts            # Handler serverless de /api/rates
├── src/
│   ├── assets/fonts/                # Fuentes variables .woff2 autoalojadas
│   ├── components/                  # Tabs lazy (Dashboard, History, Alerts, Settings) y UI
│   ├── lib/
│   │   ├── analytics.ts             # Inicialización lazy de PostHog
│   │   ├── notifications.ts         # Notificaciones nativas y vibración
│   │   └── rateHistory.ts           # Persistencia local de observaciones reales (7 días)
│   ├── App.tsx                      # Estado global, polling single-flight y alertas
│   ├── constants.ts                 # Intervalos y umbrales de configuración
│   ├── index.css                    # Tailwind CSS 4 + sistema de diseño Aurora Night
│   ├── main.tsx                     # Entrada React + ErrorBoundary + MotionConfig
│   └── types.ts                     # Definiciones de tipos TypeScript
├── server.ts                        # Servidor Express para desarrollo y smoke test local
├── vercel.json                      # Configuración de build, headers de seguridad y caché
└── vite.config.ts                   # Configuración de Vite, PWA y preload de chunks
```

---

## ▲ Despliegue

El proyecto está configurado para desplegarse automáticamente en **Vercel** mediante `vercel.json`:

- **Build command:** `npm run build:vercel` (genera `dist/` para el CDN y actualiza `api/rates.js`, evitando exponer el servidor Express local en el directorio público).
- **Seguridad HTTP:** cabeceras `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` e inmutabilidad de 1 año para `/assets/*`.
- **Keep-warm automático:** el workflow [`.github/workflows/keep-warm.yml`](.github/workflows/keep-warm.yml) realiza un ping cada 5 minutos a `/api/rates` usando el secreto `WARM_URL` de GitHub Actions para mantener la caché caliente.

```bash
# Despliegue manual a producción con Vercel CLI
vercel --prod
```

---

<div align="center">
  <sub>Venrate · Monitor de Divisas para Venezuela</sub>
</div>
