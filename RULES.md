# RULES — Venrate

Reglas no negociables del proyecto. Cada regla indica **por qué** existe y **qué se rompe** si se incumple.

> Documento complementario a `AGENTS.md` (convenciones de trabajo) y `architecture.md` (cómo está construido). Aquí solo va lo que **no se puede violar**.
> Orden de prioridad: 🔴 crítico > 🟠 importante > 🟡 convención.

---

## 1. Seguridad 🔴

### 1.1 `app.set('trust proxy', 1)` es intocable
`server.ts` (search `trust proxy`), **solo en el Express de dev local**. Sin esto, `express-rate-limit` ve la IP del proxy de la LAN para **todos** los usuarios de la red → un solo bucket compartido. En la función Vercel no hay rate limit por IP (per-instancia, inútil); el edge de Vercel absorbe DDoS.

### 1.2 Todo fetch externo necesita `AbortSignal.timeout(6000)` **y** `redirect: 'error'`
Aplica a los 4 fetches actuales (er-api USD, er-api EUR, usdt.com.ve, monitordedivisavenezuela) y a cualquier fuente futura.
- Sin timeout: un upstream colgado traba el refresh hasta ~5 min.
- Con redirects: superficie SSRF (redirección a host interno).

Copiar el patrón, no reescribirlo.

### 1.3 El rate limiter no se toca
30 req/min solo en `/api/`. Es la única barrera contra abuso de un endpoint público sin auth.

### 1.4 No loguear ni versionar secretos
Solo existen 3 env vars reales: `VITE_POSTHOG_KEY`, `PORT`, `NODE_ENV` (+ `DISABLE_HMR` en vite). Nada de keys en el código, en commits o en el service worker.

---

## 2. Integridad de datos 🔴

### 2.1 er-api es la fuente primaria; ningún scrape la sobreescribe
El scrape del monitor es un **relleno**, no una fuente. Solo asigna un valor si la fuente primaria no lo entregó. El orden importa: revertirlo reintroduce datos corruptos.

### 2.2 `isPlausible()` es mandatory en todo valor entrante
Rango 500–1500 VES. Existe porque el monitor emite valores corruptos ~10x menores (68 en vez de 773) que antes sobreescribían datos buenos y mostraban montos erróneos en la UI. Un valor fuera de rango nunca llega a `cache`.

### 2.3 `change` se calcula contra el último movimiento real de la tasa
`changeVs(prev, cur)` — no aleatorio, no inventado. Compara contra la entrada de caché anterior (`RateEntry = { price, change }`) y, si el precio **no cambió**, arrastra el cambio ya reportado en vez de volver a 0.

Por qué: la caché se refresca cada 5 min pero la tasa del BCV solo se mueve cada ~2 días, así que comparar contra la entrada anterior reseteaba el badge a `+0.00 %` minutos después del movimiento real — el usuario nunca lo veía.

Si alguna vez se ve un `change` que no cuadra con el movimiento real, el cálculo está mal, no el dato.

### 2.4 Nunca tocar `MIN_PLAUSIBLE_RATE` / `MAX_PLAUSIBLE_RATE` sin revisar la tasa real del mercado
El bolívar se revalúa. Si la tasa BCV sale del rango, **subir el rango con justification explícita** — nunca eliminar el guard.

### 2.5 El fallback estimado nunca se cachea ni se presenta como tasa real
Si *ninguna* fuente responde, `fetchRates()` devuelve valores estimados (random walk) marcados con `isFallback: true`.
- El servidor debe mandarlos con `Cache-Control: no-store` (Vercel y Express). Con `s-maxage` el edge los habría servido hasta 10 min a todos los usuarios.
- El cliente debe leer la bandera y etiquetarlos: `TopAppBar` muestra `ESTIMADO` / `ESTIM.` en ámbar en vez de `EN VIVO`.
- Agregar una fuente nueva no cambia esto: el fallback es el peor caso, no el camino normal.

---

## 3. Performance de carga 🟠

### 3.1 PostHog debe seguir siendo lazy
`src/lib/analytics.ts` importa `posthog-js` dentro de `requestIdleCallback` (fallback `setTimeout` 3 s). Un import top-level estático mete ~85 kB gz en el camino crítico. Solo inicializa si `VITE_POSTHOG_KEY` está definido.

### 3.2 Las fuentes están autoalojadas — no reintroducir Google Fonts
Las tres familias (Inter, JetBrains Mono, Space Grotesk) viven en `src/assets/fonts/` como woff2 **variables** y se declaran con `@font-face` en `src/index.css`. Un archivo por subconjunto (latin / latin-ext / greek) cubre todos los pesos: 8 archivos reemplazan a los 68 que servía Google Fonts.
- Sin peticiones a terceros: se elimina el handshake DNS/TLS extra y el stylesheet render-blocking.
- `html-to-image` puede leer `cssRules` (same-origin) y embebe las fuentes reales en la tarjeta compartida. Con el CSS cross-origin de Google caía silenciosamente a fuentes del sistema.
- No volver al `<link rel="stylesheet">` a `fonts.googleapis.com` ni usar `@import` en CSS.

### 3.3 Los 4 tabs son `React.lazy`; el dashboard se `modulepreload`ea
- No convertir los tabs a imports estáticos.
- No quitar el plugin `preloadDashboardChunk` (`vite.config.ts`) ni la línea que inyecta el `<link rel="modulepreload">`.
- El wrapper de named exports es obligatorio: `.then(m => ({ default: m.DashboardTab }))`.

### 3.4 `/api/rates` responde con `res.send(cache.json)`, nunca `res.json()`
El `json` del cache es una string pre-serializada. Re-serializar por request es trabajo inútil en el hot path. `Content-Type: application/json` se fija una vez.

### 3.5 No bajar `build.target: 'esnext'` sin motivo
Asume navegadores modernos. Bajarlo infla el bundle; cambiarlo solo con una razón real de compatibilidad.

### 3.6 No reintroducir librerías de UI pesadas
`@headlessui/react` costó 396 kB raw / ~110 kB gzip (floating-ui + react-aria + react-stately) por un menú de 4 opciones; `recharts` costó ~1.2 MB raw (redux + d3 + immer) por un gráfico. Ambos se reemplazaron por componentes propios (`CurrencySelect.tsx`, `RateChart.tsx`).
- Antes de agregar una dependencia, medir lo que pesa en el chunk, no en el `node_modules`.
- Referencias (headless-ui, recharts) = 0 en `package.json`.
- `html-to-image` sí se usa, pero con `import()` dinámico: no lo conviertas en import estático.

---

## 4. Sistema de diseño 🟠

### 4.1 Prohibido `text-white`, `text-[#eaecfa]`, `text-cyan-400`, `text-violet-400`, `text-emerald-400`, `text-rose-400` en componentes
Romppen el modo claro. Usar siempre tokens semánticos:
`text-on-surface` · `text-primary` · `text-secondary` · `text-tertiary` · `text-success` · `text-warning` · `text-error`.

Excepción única: `ShareableConversionCard` (colores fijos en `style` inline) — se renderiza a PNG fuera del DOM, no puede leer tokens CSS.

### 4.2 Paneles de contenido → `glass-card`; chrome fijo → `glass-strong`
No inventar `backdrop-filter` suelto. Las utilidades ya resuelven blur, borde, sombra y la variante de light mode.

### 4.3 Prohibido `space-y-*` + márgenes negativos en el mismo elemento
`space-y-*` compila a `:where(& > :not(:last-child))` (especificidad 0,1,0). Una utilidad de margen negativo declarada después **gana** el cascade. Ya rompió el botón de swap de la calculadora en mobile (se solapaba con los inputs). Si necesitas separar de forma negativa, ponla en un wrapper que no sea hijo de `space-y`.

### 4.4 No reintroducir scrollbars estilizados
Ocultos globalmente (`scrollbar-width: none` + `*::-webkit-scrollbar { display: none }`). `.no-scrollbar` existe para contenedores internos. La página sigue scrolleando normalmente.

### 4.5 `prefers-reduced-motion` es respetado por defecto
Nada de animación infinita que sea crítica para la lectura. El bloque de `index.css` ya neutraliza duraciones y esconde los orbes aurora.

### 4.6 Animación: springs para feedback, `layoutId` para continuidad
- Entrada de sección: `containerVariants` + `itemVariants` (stagger 0.04 s, spring 200/22).
- Continuidad entre elementos: `layoutId` (`nav-pill`, `time-pill`, `analysis-pill`), nunca crossfade improvisado.
- Botones: `whileHover`/`whileTap` consistentes (scale 1.02–1.1 / 0.9–0.98).

---

## 5. Mobile y safe areas 🟠

### 5.1 Todo el chrome fijo lleva safe-area inset
Un notch sin esto = contenido bajo la muesca. Patrones ya establecidos:
- `TopAppBar` → `pt-safe`
- `BottomNavBar` → `pb-safe`
- `main` → `pt-[calc(6rem+env(safe-area-inset-top,0px))]`
- raíz → `pb-[calc(7rem+env(safe-area-inset-bottom,0px))]`
- toast → `bottom-[calc(7rem+env(safe-area-inset-bottom,0px))]`
- banner offline → `top-[calc(4rem+env(safe-area-inset-top,0px))]`

Cualquier elemento fijo u overlay nuevo usa el mismo tratamiento.

### 5.2 Nunca anchos fijos px en contenido móvil
`ShareableConversionCard` es `w-full max-w-sm`. Un `w-[320px]` fijo desbordó pantallas de 320–375 px.

### 5.3 Grids: los `col-span` se mantienen en sync con el padre
Calculadora/análisis = `grid-cols-1 sm:grid-cols-2 lg:grid-cols-5` con hijos `lg:col-span-3` / `lg:col-span-2`. La tarjeta héroe sigue single-column hasta `lg` (`text-7xl` no cabe en dos columnas a `md`).

### 5.4 Bajo `sm`, el `CurrencySelect` muestra solo el código
Los nombres completos ("USD BCV (Oficial)") aprietan la fila. El dropdown es `right-0` + `max-w-[80vw]`.

### 5.5 Verificar 321–375 px sin scroll horizontal
Comprobación obligatoria antes de dar por terminada cualquier tocar de layout:
`document.documentElement.scrollWidth === window.innerWidth`.

---

## 6. Comportamiento de la calculadora 🟠

### 6.1 Formato es-VE: format-on-blur, nunca en vivo
While-focused un input VES muestra el texto crudo (`fromRaw`/`toRaw`); al blur se formatea con `formatVES`. El código anterior formateaba en cada keystroke y **se tragaba dígitos**: escribir "12" producía "1,00" porque el sufijo forzado `,00` redondeaba el decimal. `resetVesEdit()` limpia el estado raw/focus al cambiar de divisa o al invertir.

### 6.2 Tipo de input dinámico
- VES → `type="text" inputMode="decimal"`
- USD / EUR / USDT → `type="number" step="0.01"`

### 6.3 Decimales del resultado
`toFixed(4)` cuando el resultado es < 1 (1 Bs → 0,0013 USD), `toFixed(2)` en el resto. Sin esto las conversiones pequeñas muestran `0.00`.

---

## 7. Flujo de trabajo 🟡

### 7.1 Verificar siempre antes de dar por terminado
```bash
npm run lint && npm run build
```
No hay framework de tests. `npm run lint` es `tsc --noEmit`.

### 7.2 Solo npm
`bun.lock` está gitignored. Vercel detecta `bun.lock` y cambiaría el package manager. No cambiar el package manager.

### 7.3 No commitear sin que lo pidan explícitamente
Revisar `git status`, `git diff`, `git log --oneline -10` antes de cada commit. Solo stagear lo intencional.

### 7.4 No reintroducir la integración de Gemini
`@google/genai` y `sharp` **fueron eliminados** en la migración a Vercel (no están en `package.json` ni en `node_modules`) y `.env.example` ya no tiene `GEMINI_API_KEY` ni `APP_URL`. No reintroducirlos ni "conectar" una integración de Gemini.

### 7.5 Limpieza en Windows
`npm run clean` usa `rm -rf` (solo Unix). En PowerShell: `Remove-Item -Recurse -Force dist`.

### 7.6 Sin archivos `.zip` en el repo
Rompen las herramientas de glob/grep del entorno de desarrollo. Borrar cualquier zip suelto.

### 7.7 `manifest.json` se edita directo
`vite.config.ts` tiene `manifest: false`. El manifest es el archivo estático `public/manifest.json` — no añadir manifest al config de Vite.

---

## 8. Checklist pre-merge

- [ ] `npm run lint && npm run build` en verde
- [ ] Sin `text-white` / hex / colores raw nuevos (fuera de `ShareableConversionCard`)
- [ ] Sin scroll horizontal a 321 y 375 px
- [ ] Todo fetch nuevo con `timeout` + `redirect: 'error'`
- [ ] Todo valor entrante pasa por `isPlausible()`
- [ ] Todo overlay nuevo con safe-area inset
- [ ] `prefers-reduced-motion` no rompe la función
- [ ] Sin márgenes negativos en hijos de `space-y`
- [ ] Sin secretos en el diff
