# MEMORY — Venrate

Contexto durable: por qué el código es como es, qué decisiones se tomaron, qué trampas existen. Lo que **no** se deduce leyendo el código.

> Complemento de `AGENTS.md` (convenciones), `RULES.md` (invariantes), `TASK.md` (trabajo pendiente), `architecture.md` (cómo funciona) y `design-system.md` (cómo se ve).

---

## 1. Identidad del producto

- **Venrate** — monitor de tasas de cambio到一起. App PWA en español venezolano. Deploy: https://venrate-steel.vercel.app
- Versión mostrada en UI: **v4.2.0** (SettingsTab). `package.json` sigue en `0.0.0` — la versión de UI es la que importa para el usuario.
- Nombre de paquete interno: `react-example` (residuo del template original). No afecta nada, pero confunde.
- Existe también una marca/versión "Enterprise Edition" hardcodeada en el footer de Ajustes (texto decorativo, no es un plan real).

---

## 2. Contexto de mercado (Venezuela)

Esto condiciona decisiones de producto que parecen arbitrarias:

- La tasa BCV es **legalmente vinculante** para cobros. De ahí el texto de "Recomendación" en la pestaña de spread y el modo "Igualar Tasas al BCV" (`isEqualizedToBcv`): es una necesidad real de comercios que facturan a tasa oficial.
- El bolívar se revalúa; el rango de plausibilidad 500–1500 VES se chose con los valores de 2026. **Si la tasa real del mercado sale del rango, hay que subirlo con justificación** (ver T-4 en `RULES.md` §2.4). No eliminar el guard.
- Hay un mercado paralelo conspread estructural de ~5–20% sobre el oficial. El spread de 2% / 6% / 10% (`SPREAD_HEALTHY_THRESHOLD` / `SPREAD_MODERATE_THRESHOLD` / `SPREAD_MAX_SCALE`) está calibrado a esa realidad, no a un mercado genérico.
- El público objetivo es **mobile-first en redes lentas e inestables**. De ahí: code splitting agresivo, blur reducido en mobile, PWA offline, sin imágenes pesadas.
- Formato monetario es-VE: punto para miles, coma para decimales. La UI está en español; no traducir a formato en-US.

---

## 3. Fuentes de datos (memorias de por qué)

| Fuente | Rol | Por qué |
|--------|-----|---------|
| `open.er-api.com/v6/latest/USD` y `/EUR` | **Primaria** BCV | Confiable, estable, entrega `rates.VES`. Se consulta dos veces porque er-api no da VES cruzado (necesita la base USD→VES y EUR→VES). |
| `usdt.com.ve` | Secundaria, Binance P2P | Se scrapea `usdtRate` del HTML. Requiere User-Agent de navegador. |
| `monitordedivisavenezuela.com` | Secundaria, relleno | Regex sobre JSON embebido. **Emite valores corruptos 10x menores con frecuencia** (68 en vez de 773) — razón de existir `isPlausible()`. |

- **El scrape del monitor nunca sobreescribe er-api.** Solo rellena huecos. Esto se rompió antes y se corrigió.
- **Los dos scrapes corren en paralelo** (IIFEs async + `Promise.all`) para que el cold-cache baje de ~12 s a ~6 s.
- **Margenes de completitud** cuando falta un valor: `paralelo = bcvUsd * 1.1769`, `binance = bcvUsd * 1.1911`. Son márgenes empíricos del mercado venezolano, no constantes de diseño.
- **`BASE_RATES` en `server.ts`** (773.31 / 896.03 / 900 / 921.46) son las tasas base del fallback con random walk. **Desactualizadas**: los defaults del cliente (`constants.ts` `FALLBACK_RATES` 685.94 / 783.78 / 817.00) son **más viejos todavía**. Deberían estar sincronizados y revisados periódicamente.
- `getRealisticFallbackData()` genera `change` aleatorio. Es el único punto del sistema donde el `change` no es real, y solo se usa cuando no hay ninguna fuente. Aceptable como último recurso, no como dato de mercado.

---

## 4. Historial de bugs (por qué existen estas reglas)

Cada regla de `RULES.md` nace de un fallo real. No revertirlas sin entender el coste.

| Incidente | Síntoma | Regla que previene |
|-----------|---------|---------------------|
| **Rate limit DoS** | Sin `trust proxy`, todos los usuarios comparten un bucket → un atacante tumba `/api/rates` | §1.1 |
| **Fetch sin timeout** | upstream colgado trababa el refresh ~5 min | §1.2 |
| **Redirects seguidos** | Superficie SSRF en los 4 fetches | §1.2 |
| **Datos corruptos del scrape** | `68` en vez de `773` sobreescribía datos buenos → montos erróneos en la calculadora | §2.1 + §2.2 |
| **`change` aleatorio** | La UI mostraba variaciones que no correspondían al movimiento real | §2.3 |
| **Inputs VES que tragan dígitos** | escribir "12" producía "1,00" — el `,00` forzado redondeaba el decimal en vivo | §6.1 |
| **Botón swap solapado** | `space-y` + `-my-3`: la utilidad de margen negativo ganaba el cascade y el botón montaba sobre los inputs en mobile | §4.3 |
| **Tarjeta de compartir desbordada** | `w-[320px]` fijo rompía 320–375 px | §5.2 |
| **Top bar con hora en dos líneas** | la versión completa (`HH:MM:SS PM`) no cabía a 375 px → variantes compactas bajo `sm` | AGENTS.md Mobile |
| **Fuentes render-blocking** | `@import` en CSS retrasaba las fuentes hasta después del parse | §3.2 |
| **PostHog inflando el bundle** | import estático metería ~85 kB gz en el camino crítico | §3.1 |
| **Flash de Suspense en el dashboard** | primer tab lazy pintaba loader antes de la tasa → `modulepreload` del chunk | §3.3 |
| **ScrollbarFeo en webviews móviles** | scrollbars por defecto arruinaban el look glass → ocultos globalmente | §4.4 |

---

## 5. Decisiones de arquitectura (y alternativas descartadas)

| Decisión | Alternativa descartada | Motivo |
|----------|------------------------|--------|
| **Un solo endpoint `/api/rates`** | API REST con recursos por divisa | El producto es una SPA de lectura; una ruta cubre el 100% del dato. Menos superficie = menos riesgo. |
| **Cache en memoria + SWR** | Redis / Postgres | TTL de 5 min y hit-rate altísimo. Redis añade latencia de red; una BD es overkill. Se pierde la caché al reiniciar → mitigado con el pre-warm al arrancar. |
| **Estado en `localStorage`, sin cuentas** | Backend con auth + sync | MVP móvil-first. El coste: las alertas viven en un dispositivo. La "Sincronización Cloud" de Ajustes es una demo de `setTimeout`, no una función. |
| **Historial mock escalado por ratio** | Persistir series | Da una gráfica creíble con cero infraestructura de datos. El coste: **los datos no son reales** y hay que decirlo si se shippea así. |
| **Tailwind 4 con tokens en CSS** | Theme en JS / styled-components | El theming dark/light vive en CSS variables; los componentes son agnósticos al tema. Menos JS en el bundle. |
| **`build.target: 'esnext'`** | `es2018` / `es2015` | Base de usuarios moderna. Bundle menor. |
| **Pre-serializar el JSON de la respuesta** | `res.json(cache)` | `res.json` re-serializa en cada request. El hot path envía una string ya construida. |
| **Sin CSP en Helmet** | CSP completo | Rompería las fuentes y scripts externos y el Web Share. Aceptado como riesgo consciente; revisar si el superficie de XSS crece. |
| **Notificaciones del navegador, no push remoto** | Web Push + VAPID | Cero infraestructura (claves, servicio, permisos). El coste: **las alertas no llegan con la app cerrada**. Es el gap funcional más grande del producto. |
| **Deploy estático + 1 serverless function** | Expresar el backend como multi-endpoint o framework | El 100% del dato es `/api/rates`; en Vercel la CDN sirve la SPA y el edge cachea la respuesta. |

---

## 6. Trampas del entorno

- **No hay framework de tests.** `npm run lint` = `tsc --noEmit`. La verificación es manual: `npm run lint && npm run build` + abrir el navegador.
- **Solo npm.** `bun.lock` está gitignored a propósito: Vercel lo detecta y cambiaría el package manager.
- **Windows**: `npm run clean` usa `rm -rf`. En PowerShell: `Remove-Item -Recurse -Force dist`.
- **Los archivos `.zip` en el repo rompen** las herramientas de glob/grep del entorno. Borrar los que aparezcan.
- **`DISABLE_HMR=true`** desactiva el HMR de Vite (útil si el watcher entra en loop en algunos sistemas).
- **`PORT`** se parsea con `parseInt(process.env.PORT || '3000', 10)` y el server bindea `0.0.0.0` → se puede probar desde un teléfono en la LAN con `PORT=3001 npm run dev`.
- **PostHog** solo se inicializa si `VITE_POSTHOG_KEY` está definida. Sin la key, el import no ocurre — se puede verificar en el Network tab que no hay request a posthog.
- **Deploy = Vercel** (SPA en CDN + `api/rates.js` serverless; source en `shared/vercel-handler.ts`). Railway eliminado — `server.ts` queda solo para dev local.

---

## 7. Dependencias: Alive vs. Muertas

**Vivas** (usadas): react 19 · vite 6 · tailwindcss 4 (+ `@tailwindcss/vite`) · motion v12 · lucide-react · html-to-image · express · helmet · express-rate-limit · compression · dotenv · vite-plugin-pwa · workbox-window · posthog-js · typescript · tsx · esbuild · @vitejs/plugin-react · @types/*

**Eliminadas** (reemplazadas por componentes propios, ver `AGENTS.md` §Performance): `recharts` → `src/components/RateChart.tsx` · `@headlessui/react` → `src/components/CurrencySelect.tsx` · Google Fonts → woff2 variables en `src/assets/fonts/`.

**Muertas** (instaladas, referenciadas en ningún lado):
- `@google/genai` — resto del template de AI Studio
- `sharp` — sin uso (se usaba para generar los iconos PWA, ya hechos)
- `autoprefixer` — Tailwind 4 corre como plugin de Vite, sin PostCSS

**`.env.example` miente**: lista `GEMINI_API_KEY` y `APP_URL` que nadie lee. Solo existen `VITE_POSTHOG_KEY`, `PORT`, `NODE_ENV` (+ `DISABLE_HMR` en vite). Ver T-11 / T-12 en `TASK.md`.

---

## 8. Layout: notas que no están en el código

- **Safe areas**: el chrome fijo vive en el borde de la pantalla → cualquier overlay nuevo necesita `env(safe-area-inset-*)`. Los patrones exactos están en `RULES.md` §5.1.
- **`TopAppBar`**: transparente arriba, `glass-strong` + sombra al pasar 10 px de scroll. El reloj tiene dos variantes (completa `sm:inline`, compacta `sm:hidden`).
- **`BottomNavBar`**: píldora flotante `max-w-md` centrada, no barra completa. El badge de alertas es un `motion.span` con `initial/animate scale`.
- **Dashboard**: la tarjeta héroe es single-column hasta `lg` porque `text-7xl` no cabe en dos columnas a `md`. Debajo, calculadora (3 col) + panel de análisis (2 col) en `lg:grid-cols-5`.
- **Overlays**: el share modal usa `z-[100]` (por encima del toast `z-50`); el banner offline usa `z-40` (debajo del chrome).

---

## 9. Animación: el "por qué" del estilo

- **Spring sobre tween** para casi todo: la app se siente elástica, no mecánica. Valores de referencia: botones 200–300 stiffness, nav pill 380/28, contador 50/22.
- **`layoutId` para continuidad** entre elementos que se reemplazan (nav, timeframe, tabs de análisis). Da la sensación de que la misma forma se mueve, en vez de un crossfade.
- **Entrada escalonada** (`staggerChildren: 0.04`) — la información aparece en cascada, lo que guía la lectura de arriba abajo.
- **`AnimatedNumber` con snap**: si el delta es < 0.01, hace `mv.set()` sin animar. Sin esto, tasas que se mueven 0.001 غياب del spark continuo (ruido visual).
- **Aurora en CSS puro** (keyframes, no JS): 3 orbes con blur + grain de ruido SVG. Se pausan con `.aurora-paused` cuando la pestaña está oculta (`visibilitychange`) para no quemar CPU/batería en background.
- **Barra de progreso del toast** (`width 100%→0%` en 4.5 s): comunica el tiempo restante sin un botón de cerrar.

---

## 10. Deuda conceptual conocida (contexto para T-2/T-3)

- **Las alertas inteligentes mienten en la UI**: Ajustes/Alertas las presenta como activas con descripciones ("notificar si hay cambios > 2% en 1 h", "resumen a las 4:00 PM"), pero **nada las dispara**. Solo persisten la preferencia. El usuario que las activa espera avisos que nunca llegan. Es la inconsistencia más seria a nivel de producto.
- **"Sincronización Cloud" no existe**: `SettingsTab` simula un sync de 1.5 s. No hay backend multi-dispositivo.
- **La pestaña "Proyección" es texto fijo**: análisis inventado presentado como tal.
- **El historial es simulado**: mock escalado, sin histórico real. La pestaña se llama "Historial de Tasas" y sugiere datos verificables.
- **Indicador `2.1%` fijo** en las tarjetas de divisa de Historial, independiente de la tasa real.

Todos estos están en `TASK.md` como T-2 a T-7. La decisión de producto para cada uno: **implementar de verdad, o reetiquetar honestamente** ("demostración", "prototipo", "simulado"). Decidir antes de invertir en más código.

---

## 11. Estado de git / flujo de trabajo

- Rama principal: `main`. Auto-deploy a Vercel en cada push.
- Estilo de commits observed: `tipo(ámbito): descripción` en inglés convencional (`feat`, `fix`, `perf`, `docs`, `refactor`), con los mensajes de `docs` en español.
- Serie reciente de commits = trabajo de pulido móvil y performance (safe areas, code splitting, PostHog lazy, timeouts, rate limit). El proyecto está en una fase de **endurecimiento sobre features ya construidas**, no de nuevas features.
- `git log` es la mejor fuente para el "por qué" reciente cuando una decisión de código no está documentada aquí.
