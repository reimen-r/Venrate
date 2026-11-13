# Design System — Aurora Night

Sistema de diseño de **Venrate**, monitor de divisas venezolano. Estética nocturna con glassmorphism, tokens de color semánticos, tipografías duales y animaciones spring.

- **Base**: Tailwind CSS 4 (`@theme` en `src/index.css`)
- **Oscuro por defecto**: `html.dark` (default en `index.html`); modo claro con `html.light`
- **Compatibilidad**: `prefers-reduced-motion: reduce` desactiva animaciones y esconde los orbes aurora

---

## 1. Principios

1. **Información primero**: los datos numéricos son la estrella — tipografía mono grande, máxima legibilidad, glifos de alta densidad.
2. **Profundidad atmosférica**: fondos aurora con blur, paneles de vidrio, glow sutil. Nada de sombras duras.
3. **Movimiento con propósito**: springs elásticos para retroalimentación, morphing con `layoutId` para continuidad, entradas escalonadas. Nada de animaciones decorativas que distraigan del dato.
4. **Semántico sobre literal**: el color significa estado (success/warning/error/primary), nunca es decorativo. Prohibido `text-white`/`text-cyan-400` a secas — rompe el modo claro.
5. **Móvil primero**: safe areas, targets ≥ 44px, sin scroll horizontal a 321px.

---

## 2. Tokens de Color

Definidos en el bloque `@theme` de `src/index.css`. Usar **siempre** las clases semánticas, nunca hex hardcodeados en componentes.

### Paleta (modo oscuro)

| Token | Hex | Uso |
|-------|-----|-----|
| `--color-background` | `#05060e` | Fondo de página |
| `--color-surface-dim` | `#080a14` | Superficies atenuadas |
| `--color-surface-bright` | `#12152a` | Superficies elevadas |
| `--color-surface-container-lowest` | `#03040a` | Fondo de modales/selects |
| `--color-surface-container-low` | `#0a0d1a` | Fondo de tarjetas base |
| `--color-surface-container` | `#0e1124` | Paneles estándar |
| `--color-surface-container-high` | `#161a36` | Paneles hover |
| `--color-surface-container-highest` | `#1e2347` | Elementos destacados |
| `--color-on-surface` | `#eaecfa` | **Texto principal** |
| `--color-on-surface-variant` | `#9094bf` | Texto secundario / gráficas |
| `--color-primary` | `#22d3ee` | Cyan — acción, marca, live |
| `--color-on-primary` | `#031b25` | Texto sobre primary |
| `--color-primary-container` | `#0e7490` | Fondo de primario |
| `--color-on-primary-container` | `#daf7ff` | Texto sobre container |
| `--color-secondary` | `#8b5cf6` | Violeta — alternativa, calculator |
| `--color-on-secondary` | `#10032c` | Texto sobre secondary |
| `--color-secondary-container` | `#5b21b6` | Fondo de secundario |
| `--color-on-secondary-container` | `#ede9fe` | Texto sobre container |
| `--color-tertiary` | `#ec4899` | Rosa — error/acento fuerte, alerta |
| `--color-on-tertiary` | `#2b0418` | Texto sobre tertiary |
| `--color-tertiary-container` | `#9d174d` | Fondo de terciario |
| `--color-on-tertiary-container` | `#fce7f3` | Texto sobre container |
| `--color-success` | `#34d399` | Verde — subidas, saludable, ok |
| `--color-warning` | `#fbbf24` | Ámbar — moderado, avisos |
| `--color-error` | `#fb7185` | Rojo — bajadas, errores |
| `--color-error-container` | `#450a1a` | Fondo de error |
| `--color-on-error` | `#2d0711` | Texto sobre error |
| `--color-on-error-container` | `#ffe4e6` | Texto sobre container de error |
| `--color-outline` | `#535882` | Bordes/bordes suaves |
| `--color-outline-variant` | `#383c60` | Bordes más suaves |
| `--color-surface-variant` | `#151934` | Variantes de superficie |

### Modo claro (`html.light { … }`)

Todos los tokens se sobrescriben con el mismo rol semántico pero valores claros (fondo `#f4f5fd`, texto `#0f172a`, primario `#0891b2`, etc.). **Los componentes no cambian**: el cambio de paleta es transparente vía token.

### Convenciones de uso

- Texto → `text-on-surface` (nunca `text-white`)
- Acentos → `text-primary` / `text-secondary` / `text-tertiary` / `text-success` / `text-warning` / `text-error`
- Fondos → `bg-primary/10`, `bg-secondary/10`, etc.
- Bordes → `border-primary/20`, `border-success/20`, etc.
- `html.light` ocasionalmente usa `text-slate-*` (p. ej. `text-slate-400/500`) como equivalente de `on-surface-variant` — aceptado, pero preferir tokens.

---

## 3. Tipografía

Autoalojadas en `src/assets/fonts/` como woff2 **variables** (latin / latin-ext / greek) y declaradas con `@font-face` en `src/index.css`. Un archivo por subconjunto cubre todos los pesos → 8 archivos en vez de los 68 que servía Google Fonts. Sin peticiones a terceros; además `html-to-image` puede leer `cssRules` (same-origin) y embebe las fuentes reales en la tarjeta compartida. **Nunca** volver a `@import` en CSS (render-blocking).

| Familia | Tokens | Uso |
|---------|--------|-----|
| **Space Grotesk** (500–700) | `--font-display` | Títulos, cifras grandes (hero) |
| **JetBrains Mono** (400–700) | `--font-mono` | Datos, tasas, etiquetas técnicas, timestamps |
| **Inter** (400–800) | `--font-sans` | Cuerpo, párrafos, controles |

### Escala práctica (sin sistema de steps formal)

| Rol | Clase | Ejemplo |
|-----|-------|---------|
| Tasa héroe | `font-display text-5xl md:text-7xl font-bold` | 773,31 |
| Título de sección | `font-display text-3xl/4xl font-bold tracking-tight` | "Tasas de Cambio" |
| Título de card | `font-display text-lg font-bold` | "Conversor Cambiario" |
| Monto calculadora | `font-mono text-2xl` | 1.200,00 |
| Etiqueta técnica | `font-mono text-[10px] uppercase tracking-widest` | "MERCADO EN VIVO" |
| Texto secundario | `font-sans text-[11px] text-slate-500` | descripciones |
| Cuerpo | `font-sans text-sm` | párrafos |

Regla de oro: **los números siempre en mono** (o display para el hero), las etiquetas técnicas en mono uppercase con letter-spacing, el cuerpo en sans.

---

## 4. Glassmorphism

Utilidades definidas en `index.css`. Son la base de todos los paneles de contenido.

| Utilidad | Blur | Borde | Sombra | Uso |
|----------|------|-------|--------|-----|
| `.glass` | 20px | `rgba(234,236,250,0.06)` | — | Elementos ligeros (chips, badges) |
| `.glass-strong` | 30px | `rgba(234,236,250,0.1)` | `0 4px 32px rgba(0,0,0,0.15)` + inset highlight | Chrome fijo (nav, top bar), modales, toasts |
| `.glass-card` | 16px | `rgba(234,236,250,0.08)` | `0 2px 24px rgba(0,0,0,0.12)` | Paneles de contenido |

- `.glass-card` tiene `hover` propio (borde primario + glow).
- **Mobile**: el blur se reduce a 8px bajo 768px (rendimiento en gpu integradas).
- **Modo claro**: `.glass-*` cambian a fondos blancos translúcidos (`rgba(255,255,255,0.55–0.7)`) y sombras sutiles.

Para paneles internos sobre tarjetas se usa el patrón `bg-white/[0.02] border border-white/[0.04]` (o `[0.03]`/`[0.06]` según elevación) — un "vidrio sobre vidrio" sin backdrop-filter adicional.

---

## 5. Iconografía

**Lucide React** (lucide-react v0.546). Convenciones:

- Iconos de sección dentro de un contenedor `w-11 h-11 rounded-xl bg-{color}/10 border border-{color}/20` con el icono `text-{color} w-5 h-5`.
- Iconos en botones `p-2.5 rounded-xl text-slate-400 hover:text-on-surface hover:bg-white/[0.06]`.
- Banderas de divisas como emojis (🇺🇸 🇪🇺 🇻🇪); USDT usa badge `₮` verde (`#26A17B`) — ver `CurrencySelect`.

---

## 6. Componentes

### Primitivas

| Componente | Archivo | Descripción |
|-----------|---------|-------------|
| `AnimatedNumber` | `src/components/AnimatedNumber.tsx` | Conteo con spring (`useMotionValue` + `useSpring` + `useTransform`). Snap cuando `|value - current| < 0.01` para evitar churn en deltas mínimos. Formato es-VE. |
| `SkeletonCard` / `SkeletonListRow` | `src/components/SkeletonCard.tsx` | Loading shimmer (`--shimmer` keyframes). Grid 3 col en desktop, lista en mobile. |
| `CurrencySelect` | `src/components/CurrencySelect.tsx` | Combobox propio con emojis de bandera. Mobile: solo código; `right-0 max-w-[80vw]`. Teclado: `ArrowUp/Down` + `Enter` + `Escape`; roles `combobox`/`listbox`/`option`. |
| `ShareableConversionCard` | `src/components/ShareableConversionCard.tsx` | Tarjeta `forwardRef` para captura `toPng`. `w-full max-w-sm` — nunca px fijo. |
| `ErrorFallback` | `src/components/ErrorBoundary.tsx` | Pantalla de error del boundary. |

### Estructuras (Tabs)

| Tab | Archivo | Contenido |
|-----|---------|-----------|
| Dashboard | `DashboardTab.tsx` | Hero de tasa, calculadora, spread/forecast |
| Historial | `HistoryTab.tsx` | Gráfica de área SVG 24h/7d (`RateChart.tsx`) + desglose OHLC |
| Alertas | `AlertsTab.tsx` | Form de alerta + lista + alertas inteligentes |
| Ajustes | `SettingsTab.tsx` | Toggles, notificaciones, widgets, reset |

### Chrome

| Componente | Características |
|-----------|-----------------|
| `TopAppBar` | Fijo, `pt-safe`. Transparente → `glass-strong` + sombra al hacer scroll (>10px). Live dot con `animate-ping`. Tiempo compacto < `sm`. |
| `BottomNavBar` | Píldora flotante `glass-strong rounded-3xl` fija al fondo, `pb-safe`. Píldora activa con `layoutId="nav-pill"`. |
| Toast | Fijo sobre el nav (`bottom-[calc(7rem+env(safe-area-inset-bottom,0px))]`), `glass-strong`, icono por tipo, barra de progreso `width 100%→0%` (4.5 s). |
| Offline banner | Fijo bajo el top bar, `bg-warning/10 border-warning/20`, dot ámbar pulsante. |

---

## 7. Animación (Motion v12)

Todas las animaciones usan `motion/react` (import `motion/react`, no `framer-motion`).

### Patrones globales

| Patrón | Valores | Dónde |
|--------|---------|-------|
| Transición de tabs | `AnimatePresence mode="popLayout"` keyed por `activeTab`; enter 0.18 s, exit 0.09 s, ease `[0.32, 0.72, 0, 1]` | `App.tsx` |
| Entrada escalonada | `containerVariants` (stagger 0.04 s) + `itemVariants` (spring stiffness 200, damping 22, mass 0.6) | Todos los tabs |
| Morphing `layoutId` | `nav-pill` (bottom nav), `time-pill` (24h/7d), `analysis-pill` (Brecha/Proyección). Spring stiffness 380–400, damping 28 | Nav, History, Dashboard |
| Botones | `whileHover={{ scale: 1.02–1.1 }}` + `whileTap={{ scale: 0.9–0.98 }}` | Global |
| Toggles | Knob con spring stiffness 500, damping 28 | Settings, Alerts |

### Micro-interacciones notables

- **Swap calculator**: `animate={{ rotate: swapped ? 180 : 0 }}` spring stiffness 260.
- **Hero flash**: `animate-ticker-flash-green/red` (CSS) al cambiar la tasa de la API.
- **Toast**: spring stiffness 400, damping 25; icono de alerta rebota `y: [0, -4, 0]`.
- **Gauge de spread**: `motion.div left` con spring stiffness 100, damping 18.
- **Refresh spinner**: `motion.div rotate: 360 infinite linear` (1.4 s) mientras `isFetching`.
- **Badge nav**: `initial={{ scale: 0 }} animate={{ scale: 1 }}`.
- **RateChart** (SVG propio): `pathLength` por serie (600/800/1000 ms) para el draw escalonado.

### Fondo aurora (CSS keyframes)

- `.aurora-orb-*`: 3 orbes radial-gradient blur(80px) con `aurora-drift-*` (19–26 s).
- `.aurora-grain`: textura de ruido SVG con `grain-shift` (8 s, steps).
- `.aurora-paused` congela todo cuando la pestaña está oculta (`visibilitychange` en `Background.tsx`).
- Mobile: blur reducido (60px ≤768px, 40px ≤640px).
- Light mode: opacidad y colores atenuados.

### Reduced motion

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
  .aurora-orb { display: none; }
  .aurora-grain { display: none; }
}
```

---

## 8. Espaciado, Radio y Elevación

### Radio

| Uso | Valor |
|-----|-------|
| Tarjetas de contenido | `rounded-2xl` / `rounded-3xl` |
| Botones, inputs | `rounded-xl` / `rounded-2xl` |
| Chips, badges | `rounded-full` |
| Nav píldora | `rounded-3xl` |

### Elevación

- Sombra por defecto del sistema: `.glass-card` (0 2px 24px) y `.glass-strong` (0 4px 32px).
- Glow de marca: `shadow-[0_0_24px_rgba(34,211,238,0.1)]` (primario) o violeta/rosa según contexto.
- `z-index` de capas: Background `-10` / aurora `0` · chrome `z-50` · offline banner `z-40` · modales `z-50` · share modal `z-[100]`.

### Layout responsive (grids clave)

| Grid | Clases |
|------|--------|
| Hero + calculadora/análisis | `grid-cols-1 sm:grid-cols-2 lg:grid-cols-5` con hijos `lg:col-span-3` / `lg:col-span-2` |
| Hero de tasa | Single column hasta `lg` (`text-7xl` no cabe en 2 cols a md) |
| Alertas | `lg:grid-cols-12` → form 7 / panel inteligente 5 |
| Form calculadora | `grid-cols-1 md:grid-cols-2` |

---

## 9. Mobile y Safe Areas

- **Safe areas**: `.pt-safe` / `.pb-safe` envuelven `env(safe-area-inset-*)`. Todo el chrome fijo debe usarlos:
  - `TopAppBar` → `pt-safe`
  - `main` → `pt-[calc(6rem+env(safe-area-inset-top,0px))]`
  - `BottomNavBar` → `pb-safe`
  - Toast y banner offline → `calc()` + env (bottom del toast: `calc(7rem + env(safe-area-inset-bottom,0px))`)
  - Root → `pb-[calc(7rem+env(safe-area-inset-bottom,0px))]`
- **Touch**: `.touch-min` (44×44) bajo 640px; `button, [role="button"] { touch-action: manipulation }` (elimina el delay de 300ms).
- **Scrollbars ocultos globalmente** (`scrollbar-width: none` + `*::-webkit-scrollbar { display: none }`). Utilidad `.no-scrollbar` para contenedores internos.
- **Manifest**: `orientation: "any"` (no fijar portrait; bloquea tablets landscape).

---

## 10. Formato de Números (es-VE)

Venezuela usa separador de miles `.` y decimal `,` (p. ej. `1.200,00`). Implementado con `Intl.NumberFormat('es-VE')` en `DashboardTab.tsx` y `AnimatedNumber.tsx`.

- **Display** (`formatVES`): 2 decimales siempre.
- **Input en edición** (`formatVESInput`): 0–6 decimales; se muestra el texto crudo mientras está enfocado (`fromRaw`/`toRaw`), se formatea al blur. **Nunca formatear en vivo** (traga dígitos).
- **Parse** (`parseVES`): `s.replace(/\./g, '').replace(',', '.')` → `parseFloat`.
- **Inputs**: VES → `type="text" inputMode="decimal"`; otras divisas → `type="number" step="0.01"`.
- **Resultados** < 1 → 4 decimales (`toFixed(4)`); resto → 2.

---

## 11. Accesibilidad

- `prefers-reduced-motion` (sección 7).
- `aria-label` en todos los botones de icono puro (refresh, share, swap, cerrar).
- Toast: `role="alert" aria-live="polite"`, `id="system-toast"`.
- Nav: `aria-current="page"` en el tab activo.
- Contraste: on-surface (#eaecfa) sobre surfaces oscuras cumple AA; en claro, #0f172a sobre #f4f5fd.
- Textos de error inline con icono (`AlertTriangle`) y animación suave.

---

## 12. Guía de Implementación (Checklist)

1. Usar tokens semánticos, nunca hex ni colores raw en componentes.
2. Datos numéricos en `font-mono` (o `font-display` solo para el hero).
3. Paneles de contenido → `glass-card`; chrome fijo → `glass-strong`.
4. Todo chrome fijo con safe-area insets.
5. Botones con `whileHover`/`whileTap`; no añadir animaciones que dupliquen las existentes.
6. Entradas de sección con `containerVariants` + `itemVariants`.
7. Verificar sin scroll horizontal a 321–375px.
8. Respetar `prefers-reduced-motion` (no aplicar animación infinita crítica).
9. No reintroducir scrollbars estilizados.
10. No negativos en hijos de `space-y` (gana el cascade sobre `:where`) — usar wrappers.