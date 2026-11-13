# PRD — Venrate

**Product Requirements Document**
Monitor de Divisas Venezolano — BCV, Euro & Binance P2P en tiempo real

| Campo | Valor |
|-------|-------|
| **Producto** | Venrate |
| **Versión del documento** | 1.0 |
| **Versión de la app** | v4.2.0 |
| **Estado** | En producción |
| **Deploy** | https://venrate-steel.vercel.app |
| **Última actualización** | 2026-09-25 |

---

## 1. Resumen Ejecutivo

Venrate es una **PWA instalable** de monitoreo de tasas de cambio venezolanas que rastrea en tiempo real el precio del bolívar (VES) frente a las principales divisas: **USD BCV (oficial)**, **EUR BCV (oficial)** y **USDT Binance P2P**. Además de mostrar tasas en vivo, ofrece una calculadora bidireccional, alertas de precio configurables con notificaciones nativas, alertas inteligentes opt-in, análisis del spread oficial vs. paralelo y gráficos históricos.

El producto resuelve el problema de la **fragmentación de la información cambiaria en Venezuela**: el ciudadano y el comercio necesitan conocer simultáneamente la tasa oficial (BCV), que es la legalmente vinculante, y la tasa de mercado (paralelo/P2P), que es la que realmente se usa en transacciones. Venrate unifica ambas en una sola pantalla con datos validados.

---

## 2. Problema

1. **Información dispersa**: el BCV publica su tasa en un portal, los monitores paralelos en sitios distintos y Binance P2P es un mercado descentralizado. No existe una sola fuente que consolide lo oficial y lo de mercado.
2. **Datos poco fiables**: los sitios de scraping a veces devuelven valores corruptos (p. ej. `68` en lugar de `773` VES/USD), lo que genera montos erróneos en calculadoras.
3. **Venezuela tiene inflación y devaluación estructurales**: la tasa cambia varias veces al día; un usuario que consulta un valor "de hace horas" opera con información desactualizada.
4. **Obligación legal**: los cobros en Venezuela deben regirse por la tasa oficial del BCV. Comercios y consumidores necesitan conocer ambos valores y su brecha.

---

## 3. Usuarios Objetivo

| Segmento | Descripción | Necesidad principal |
|----------|-------------|---------------------|
| **Consumidor final** | Personas que compran/venden divisas o fijan precios en VES | Saber cuánto vale hoy el dólar oficial y el P2P, y convertir montos |
| **Comercios / Pymes** | Negocios que facturan y cobran en VES/USD | Fijar precios según BCV, monitorear la brecha, recibir alertas de movimiento |
| **Trabajadores remotos / freelancers** | Reciben pagos en USD/USDT | Convertir su ingreso a VES y activar alertas para cambiar en el mejor momento |
| **Inversionistas en cripto** | Usuarios de Binance P2P | Seguir el USDT en VES y las fluctuaciones intradía |

---

## 4. Metas y No-Metas

### Metas (Goals)
- Proporcionar tasas **confiables y plausibles** de BCV USD/EUR y Binance P2P con actualización automática (60 s en cliente, 5 min de caché en servidor).
- Ofrecer una **calculadora bidireccional** con formato monetario es-VE correcto (miles con punto, decimales con coma).
- Permitir **alertas de precio** (`>`, `<`, `=`) con notificación nativa + vibración.
- Ofrecer **alertas inteligentes** opt-in: fluctuaciones, resumen diario y brecha BCV-paralelo.
- Ser **instalable y usable offline** (PWA con service worker y caché).
- Cargar rápido en **conexiones móviles lentas** (code splitting, lazy loading, bundle reducido).

### No-Metas (Non-Goals)
- **No es un exchange**: no ejecuta transacciones, ni compra/venta de divisas.
- **No es una fuente oficial**: es un agregador; la fuente de verdad legal es el BCV.
- **No hay cuenta de usuario**: no tiene autenticación, cuentas ni backend por usuario (el estado vive en localStorage).
- **No hay datos históricos reales**: el historial es mock escalado a la tasa viva (fuera de alcance por ahora).
- **No hay servidor de push real**: las notificaciones son del navegador, no push remotas.

---

## 5. Funcionalidades (Requisitos Funcionales)

### FR-1 Tasas en Vivo
- **FR-1.1** Mostrar tres tasas: BCV USD (oficial), BCV EUR (oficial) y Binance P2P USDT.
- **FR-1.2** Actualización automática cada 60 segundos (`AUTO_REFRESH_INTERVAL`) solo si la pestaña está visible y hay conexión.
- **FR-1.3** Actualización manual vía botón de refresco en la barra superior.
- **FR-1.4** Mostrar variación porcentual real (`change`) contra el valor previo cacheado.
- **FR-1.5** Indicador de último fetch (`EN VIVO · HH:MM[:SS]`) en la barra superior (formato compacto < `sm`).
- **FR-1.6** Banner "Sin conexión" cuando `navigator.onLine` es falso.
- **FR-1.7** Tarjeta héroe con flash verde/rojo al cambiar la tasa en cada actualización de API.
- **FR-1.8** Widgets configurables: el usuario elige qué tasas mostrar en el inicio (`venrate-widgets`). Se exige al menos una.

### FR-2 Calculadora de Conversión
- **FR-2.1** Conversión bidireccional entre VES y USD/EUR/USDT (todas las combinaciones; VES es seleccionable como origen).
- **FR-2.2** Formato es-VE: inputs VES usan `type="text" inputMode="decimal"` con formato-al-blur (nunca formatear en vivo); los demás usan `type="number" step="0.01"`.
- **FR-2.3** Resultados < 1 muestran 4 decimales (1 Bs → 0.0013 USD); el resto 2 decimales.
- **FR-2.4** Botón de invertir dirección con rotación 180° (spring); al elegir la misma divisa en ambos lados se intercambian automáticamente.
- **FR-2.5** Preajustes rápidos (Bs 500/1000/2000/5000 ó $10/50/100/500 según origen).
- **FR-2.6** Línea de referencia `1 X ≈ Y Z` con 4 decimales.

### FR-3 Análisis de Spread (Brecha)
- **FR-3.1** Medir la brecha BCV oficial vs. Binance P2P en % y en VES.
- **FR-3.2** Clasificar el nivel: `Sin Brecha` (0%), `Saludable` (< 2%), `Moderado` (< 6%), `Elevado` (≥ 6%).
- **FR-3.3** Barra de gauge animada sobre escala 0–10% (`SPREAD_MAX_SCALE`).
- **FR-3.4** Pestaña "Proyección" con recomendación textual y CTA a configurar alertas inteligentes.

### FR-4 Alertas de Precio
- **FR-4.1** Crear alerta sobre BCV USD, BCV EUR o Binance P2P con condición `>`, `<` o `=`.
- **FR-4.2** Validación: valor objetivo debe ser número mayor que 0 (error inline animado).
- **FR-4.3** Evaluación por transición: la alerta se dispara solo cuando se **cruza** el umbral (no se re-dispara estando ya más allá).
- **FR-4.4** Al dispararse: toast `alert_triggered`, notificación nativa (`Notification` / service worker) y vibración `[150, 80, 150]`.
- **FR-4.5** Lista de alertas activas con borrado (animación de salida).
- **FR-4.6** Persistencia en `localStorage` (`venrate-alerts`); reset a defaults desde Ajustes.

### FR-5 Alertas Inteligentes (opt-in)
- **FR-5.1** Fluctuaciones significativas (cambios > 2% en < 1 hora).
- **FR-5.2** Resumen diario al cierre (4:00 PM).
- **FR-5.3** Brecha BCV vs. Binance que supere el 10%.
- **FR-5.4** Toggles persistidos en `localStorage` (`venrate-intelligent-alerts`). Defaults: fluctuaciones ✓, resumen ✓, brecha ✗.
- **FR-5.5** Nota: actualmente son preferencias de UI; la lógica de disparo automático de los inteligentes es un roadmap (solo el de precio FR-4 está implementado de punta a punta).

### FR-6 Historial
- **FR-6.1** Gráfica de área (SVG propio, `RateChart.tsx`) con vistas **24h** (12 puntos generados) y **7 días** (mock escalado a la tasa viva).
- **FR-6.2** Tres series simultáneas (BCV USD, BCV EUR, P2P USDT) con tooltip custom y animación escalonada.
- **FR-6.3** Tarjetas de divisa seleccionables para filtrar el desglose diario.
- **FR-6.4** Desglose diario con OHLC, filtro Todos/Alzas/Bajas y expandir "Ver Historial de 7 Días".

### FR-7 Compartir
- **FR-7.1** Compartir tasa individual (Web Share API → fallback clipboard).
- **FR-7.2** Compartir la app (Web Share → fallback clipboard).
- **FR-7.3** Generar **imagen** de conversión (`html-to-image` `toPng`, pixelRatio 2) con nota opcional (máx. 160 chars) y compartir por Web Share con archivos → fallback descarga `.png`.
- **FR-7.4** La tarjeta es `w-full max-w-sm` (nunca ancho fijo; desbordaba en 320–375px).

### FR-8 Preferencias
- **FR-8.1** Modo oscuro/claro (`html.dark` por defecto / `html.light`).
- **FR-8.2** Vista compacta.
- **FR-8.3** **Ecualización BCV**: iguala todas las tasas USD al valor BCV para escenarios de precios uniformes; el spread muestra 0.00% y el historial USDT usa el BCV.
- **FR-8.4** Gestión de widgets del inicio.
- **FR-8.5** Permiso de notificaciones nativas (solicitud + estado).
- **FR-8.6** Reset de alertas por defecto.

### FR-9 PWA / Instalación
- **FR-9.1** Manifest estático `public/manifest.json` (`display: standalone`, `orientation: any`, iconos 192/512 + maskable).
- **FR-9.2** Service worker con autoUpdate (`registerType: 'autoUpdate'`).
- **FR-9.3** Precaché de assets (incluye los woff2 de las fuentes autoalojadas); `NetworkFirst` para `/api/`.
- **FR-9.4** `sw.js` y `index.html` se sirven con `no-cache` para permitir actualizaciones.

---

## 6. Requisitos No Funcionales

| Categoría | Requisito |
|-----------|-----------|
| **Rendimiento** | Tiempo hasta primer paint del dashboard sin flash de Suspense (chunk `DashboardTab` `modulepreload`'d). Chunks de History/Alerts/Settings prefetch a ~2s idle. |
| **Bundle** | PostHog **siempre lazy** (`requestIdleCallback`, fallback 3 s) — un import estático agrega ~85 kB gz al camino crítico. |
| **Red** | Tasa servida con `Cache-Control: public, max-age=30, stale-while-revalidate=300`. Respuesta pre-serializada (sin `JSON.stringify` por request). |
| **Disponibilidad** | Servidor aguanta caídas de las fuentes externas con fallback realista + SWR. |
| **Seguridad** | Timeouts de 6 s en todos los fetches, `redirect: 'error'`, headers de seguridad en `vercel.json` (nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy) y rate limit en el Express de dev. |
| **Accesibilidad** | `prefers-reduced-motion: reduce` desactiva animaciones y orbes aurora. `aria-label` en botones de icono. Toast con `role="alert" aria-live="polite"`. |
| **Responsive** | Sin scroll horizontal a 321–375px; safe areas (notch) en todo el chrome fijo; targets táctiles ≥ 44×44px. |
| **Compatibilidad** | `build.target: 'esnext'` (navegadores modernos). |
| **Idioma** | UI 100% en español venezolano. |

---

## 7. Experiencia de Usuario

### Flujo principal
1. **Aterrizaje**: el usuario ve la tarjeta héroe con la tasa principal (BCV USD), el badge "Mercado Abierto", y las tasas secundarias seleccionadas como widgets.
2. **Conversión**: baja a la calculadora, selecciona divisas (dropdown con banderas), escribe el monto → resultado en vivo.
3. **Análisis**: pestaña Brecha muestra la diferencia BCV vs. P2P y una recomendación legal.
4. **Alerta**: crea una alerta; al cruzar el umbral recibe toast + notificación + vibración.
5. **Historial**: consulta la gráfica 24h/7d.
6. **Compartir**: genera una imagen de la conversión y la comparte por WhatsApp/redes.

### Navegación
- **BottomNavBar flotante** (píldora `glass-strong`) con 4 tabs: Inicio / Historial / Alertas / Ajustes. Indicador activo con `layoutId="nav-pill"`. Badge con el número de alertas activas.
- Transición de tabs con `AnimatePresence mode="popLayout"` (fade + slide + scale, sin tiempo muerto al cambiar de tab).

---

## 8. Criterios de Aceptación (Mínimo Viable)

1. `npm run lint && npm run build` pasan sin errores.
2. En una red móvil lenta, el dashboard pinta la tasa principal sin flash de carga.
3. Al crear una alerta `>` y cruzar el valor objetivo en una actualización, aparece toast + notificación nativa + vibración, y **no se re-dispara** si el valor sigue arriba.
4. Escribir "12" en un input VES produce 12,00 Bs (no 1,00) — el formato-al-blur no traga dígitos.
5. `document.documentElement.scrollWidth === window.innerWidth` a 321px y 375px.
6. Sin PostHog key, la app funciona igual (PostHog no se inicializa).
7. Con el rate limiter, más de 30 requests/min desde una IP devuelven 429.
8. La tasa mostrada nunca es < 500 ni > 1500 VES (guardia de plausibilidad).

---

## 9. Métricas de Éxito

| Métrica | Objetivo |
|---------|----------|
| Tasa de error del endpoint `/api/rates` | < 1% (fallback SWR absorbe caídas de fuentes) |
| Tiempo de respuesta p50 del dashboard | < 2 s en 3G |
| Tasa de instalación PWA / visita | Creciente (móvil-first) |
| Alertas creadas por usuario activo | > 0 (proxy de engagement) |
| Notificaciones habilitadas | > 20% de los usuarios activos |
| Puntuación Lighthouse Performance | ≥ 90 (mobile) |

---

## 10. Fuera de Alcance (Roadmap Futuro)

- Datos históricos reales (persistencia server-side de series diarias).
- Notificaciones push remotas reales (no solo navegador).
- Alertas inteligentes con lógica de disparo real en backend.
- Cuentas de usuario y sincronización cloud real (hoy "Sincronización Cloud" es una demo local).
- Soporte de más monedas (COP, MXN) y más exchanges P2P.
- i18n (inglés).

---

## 11. Stack Técnico (Referencia)

| Capa | Tecnología |
|------|------------|
| Frontend | React 19 · TypeScript · Vite 6 · Tailwind CSS 4 |
| Backend | Express (SPA + `/api/rates`) |
| Animación | Motion v12 (`motion/react`) |
| Gráficos | SVG propio (`RateChart.tsx`) |
| Dropdowns | Componente propio (`CurrencySelect.tsx`) |
| Fuentes | woff2 variables autoalojadas |
| Imagen para compartir | html-to-image |
| PWA | vite-plugin-pwa + Workbox |
| Analítica | PostHog (lazy) |
| Seguridad | Helmet + express-rate-limit |
| Deploy | Vercel (CDN estática + serverless `/api/rates`; keep-warm por GitHub Action) |