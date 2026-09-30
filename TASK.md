# TASK — Venrate

Tablero de trabajo. **Regla: marcar ✅ solo cuando la verificación pasó** (`npm run lint && npm run build` + comprobación manual en navegador).

Leyenda: `[ ]` pendiente · `[~]` en curso · `[x]` hecho · `[!]` bloqueado

---

## Estado actual

| Área | Estado |
|------|--------|
| Tasas en vivo (BCV USD/EUR + P2P) | Funcional |
| Calculadora bidireccional | Funcional |
| Análisis de spread | Funcional |
| Alertas de precio (nativas) | Funcional |
| Alertas inteligentes | **UI only** (toggles sin lógica de disparo) |
| Historial | **Mock** escalado a tasa viva |
| Compartir imagen | Funcional |
| PWA / offline | Funcional |
| Modo claro | Funcional, con deuda técnica de colores (ver T-1) |
| Tests automatizados | **No existe** |
| Analytics | PostHog lazy, solo pageviews |

---

## Hecho (referencia, no rehacer)

- [x] Pipeline de fuentes con er-api primaria + 2 secundarias en paralelo
- [x] Cache pre-serializada con SWR (5 min TTL) + pre-warm al arrancar
- [x] Guardián de plausibilidad 500–1500 VES
- [x] `change` real contra cache previo
- [x] Timeouts 6 s + `redirect: 'error'` en los 4 fetches
- [x] `trust proxy` + rate limit 30/min (fix de DoS)
- [x] Code splitting de 4 tabs + `modulepreload` del dashboard
- [x] Prefetch de los otros 3 chunks a ~2 s idle
- [x] PostHog lazy (`requestIdleCallback`)
- [x] Fuentes por `<link>` con preconnect (desbloquea render)
- [x] PWA: manifest, autoUpdate, NetworkFirst `/api/`, CacheFirst fonts
- [x] Safe areas en todo el chrome fijo
- [x] Touch targets ≥ 44 px + `touch-action: manipulation`
- [x] Formato es-VE con format-on-blur (fix del bug "12" → "1,00")
- [x] VES como divisa seleccionable en la calculadora
- [x] Compartir conversión como imagen (`html-to-image` + Web Share)
- [x] Diseño responsive 321–375 px sin scroll horizontal

---

## Backlog abierto

### T-1 · Migrar colores hardcodeados a tokens 🔴
Viola `RULES.md` §4.1 y rompe el modo claro en pantallas específicas.

Ocurrencias:
- `src/components/DashboardTab.tsx:231, 255, 329` → `text-[#eaecfa]` → `text-on-surface`
- `src/components/DashboardTab.tsx` — gauge de spread: `bg-emerald-400` / `bg-amber-400` / `bg-rose-400` y dot `bg-emerald-400` → `bg-success` / `bg-warning` / `bg-tertiary`
- `src/App.tsx:36` — `LoadingFallback` con `border-t-cyan-400` → `border-t-primary`
- `src/components/SettingsTab.tsx:247` — `bg-cyan-500 border-cyan-500` (checkbox de widgets) → `bg-primary border-primary`
- `src/components/HistoryTab.tsx:174` — `bg-cyan-400` (dot) → `bg-primary`
- `src/components/BottomNavBar.tsx:58` — badge `bg-rose-500` → `bg-tertiary`

No tocar `ShareableConversionCard.tsx` (excepción justificada: se renderiza a PNG fuera del DOM).

**Verificación:** alternar modo claro/oscuro en los 5 tabs a 375 px; ningún texto ni badge debe quedar ilegible ni invisible.

---

### T-2 · Convertir alertas inteligentes en lógica real 🔴
Hoy los 3 toggles (`fluctuations`, `dailySummary`, `bcvParallelGap`) solo persisten la preferencia. No disparan nada.

Alcance:
- `fluctuations`: variación > 2% dentro de 1 h
- `dailySummary`: resumen al cierre (16:00)
- `bcvParallelGap`: brecha BCV vs P2P > 10%

**Decisión de diseño pendiente:** ¿evaluar en el cliente (como las alertas de precio, que ya usan `prevRatesRef`) o en el servidor? El cliente es gratis; el servidor es lo único que sobrevive a la app cerrada. Definir antes de implementar.

**Verificación:** alternar un toggle y verificar que se dispara la notificación correspondiente.

---

### T-3 · Historial real (persistir series diarias) 🟠
`HistoryTab` escala arrays mock (`MOCK_*_HISTORY`) por ratio contra la tasa viva. El gráfico se ve creíble pero no es histórico real.

Opciones:
- Guardar un snapshot diario en el servidor (tabla o archivo JSON) y exponer `/api/history`
- Descargar snapshots del BCV y precargar
- Mantener el mock y etiquetarlo como "simulado" en la UI

**Verificación:** los valores del gráfico coinciden con tasas reales de fechas pasadas.

---

### T-4 · Botón "Ver historial de 7 días" sin efecto 🟠
`HistoryTab.tsx:352` muestra el botón cuando `filteredDb.length > 3`, pero la base mock tiene 7 entradas y el filtro por defecto (`all`) las mantiene todas → la condición es casi siempre verdadera y el botón solo alterna entre 3 y 7 filas de datos inventados. Revisar la lógica de la condición y el copy del botón.

---

### T-5 · Texto falso en la pestaña Proyección 🟠
`DashboardTab.tsx:611` — la "Proyección Semanal" es copy fijo que menciona "últimas 72 horas" y "ajustes de liquidez semanal" sin ningún cálculo detrás. O se conecta a datos reales, o se reetiqueta como texto informativo genérico. No presentar dato inventado como análisis.

---

### T-6 · "Sincronización Cloud" simulada 🟠
`SettingsTab.tsx:52-56` — el sync es un `setTimeout` de 1.5 s con un toast de éxito. No hay backend. Etiquetar como local/prototipo o implementar de verdad (depende de T-2/T-3 para tener algo que sincronizar).

---

### T-7 · Indicador de variación hardcodeado en Historial 🟡
`HistoryTab.tsx:260` — cada tarjeta de divisa muestra `2.1%` fijo. Debería ser el `change` real de la tasa.

---

### T-8 · Lint más allá de tipos 🟡
`npm run lint` solo ejecuta `tsc --noEmit`. No hay ESLint ni Prettier. Valorar:
- `eslint` + reglas de React Hooks (detecta dependencia faltante en `useEffect`, que en `App.tsx` hay varias)
- `prettier` para formato consistente

---

### T-9 · Tests automatizados 🟡
No existe framework. Orden de valor:
1. `vitest` para `parseVES` / `formatVES` / `isPlausible` / `pctChange` (lógica pura, sin DOM)
2. Test de regresión del bug de format-on-blur ("12" → "12,00", no "1,00")
3. Test de la transición de alertas (no re-dispara si ya estaba fuera del umbral)

---

### T-10 · Observabilidad del pipeline de fuentes 🟡
Hoy solo hay `console.log`. Sin visibilidad de qué fuente está fallando en producción. Valorar logging estructurado o endpoint de health con estado por fuente.

---

### T-11 · Limpieza de dependencias muertas 🟡
`@google/genai` (~instalado, sin referencias) y `sharp` (sin referencias) inflan el install y confunden (`AGENTS.md` §Environment). `.env.example` conserva `GEMINI_API_KEY` y `APP_URL` que no se leen. O se implementa la integración, o se eliminan.

---

### T-12 · Verificar `tailwindcss` y `autoprefixer` como devDependencies 🟡
Tailwind 4 corre como plugin de Vite (`@tailwindcss/vite`), sin PostCSS. `autoprefixer` puede estar sin uso. Revisar `package.json` antes de decidir.

---

## Deuda técnica menor

- [ ] `AlertsTab` usa `<select>` nativo (correcto, no necesita imágenes) — pero el `ChevronDown` está posicionado con `top-3.5`, asumir que se ve desalineado con fuentes con altura distinta
- [ ] `HistoryTab` `CustomTooltip` está tipado como `any` (línea 8)
- [ ] `server.ts` usa `any` en los tipos de cache y de `mainData`/`bcvData`
- [ ] `HistoryTab` accede a OHLC con `(item as any)[label]` — se puede tipar con un helper
- [ ] `CurrencySelect` `excludeId` existe en la API pero no se usa en ningún lado (`DashboardTab` resuelve el caso igualando por swap)
- [ ] `constants.ts` exporta `CACHE_TTL` y `FALLBACK_RATES` que el cliente no usa (el `CACHE_TTL` real vive en `server.ts:40`) —fuente de confusión entre cliente y servidor
- [ ] `preloadDashboardChunk` muta `dist/index.html` a mano; si el nombre del chunk cambia, el prewarm falla en silencio (solo `console.error`)

---

## Nunca hacer

- Quitar `app.set('trust proxy', 1)`
- Dejar un fetch externo sin `AbortSignal.timeout` o sin `redirect: 'error'`
- Dejar que un scrape sobreescriba un valor válido de er-api
- Quitar el guardián `isPlausible()`
- Poner import estático de `posthog-js`
- Poner `@import` de fuentes en `index.css`
- Aplicar `text-white` o colores raw a algo que se vea en modo claro
- Poner márgenes negativos en hijos de `space-y`
- Introducir un ancho px fijo en contenido móvil
- Cambiar el package manager a bun/pnpm/yarn
- Introducir `bun.lock`

---

## Verificación estándar antes de cerrar cualquier tarea

```bash
npm run lint && npm run build
```

Después, en navegador:
- [ ] 375 px y 321 px: sin scroll horizontal
- [ ] Modo claro y oscuro sin texto invisible
- [ ] Consola sin errores ni warnings nuevos
- [ ] `prefers-reduced-motion` no rompe la función
- [ ] Tasa mostrada siempre entre 500 y 1500 VES
