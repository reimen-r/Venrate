import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';

const rateFormatter = new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Gaps longer than this are not observed data: no solid line, no area fill. */
const GAP_MS = 15 * 60_000;

export interface ChartPoint {
  time: string;
  rate: number;
  checkedAt: number;
  description?: string;
}

interface RateChartProps {
  data: ChartPoint[];
  currency: string;
}

const PADDING = { top: 10, right: 10, bottom: 22, left: 48 };

/** Measures the container so the SVG can be drawn in real pixels (crisp text). */
function useElementSize(ref: React.RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = (width: number, height: number) => {
      setSize(prev => (prev.width === width && prev.height === height ? prev : { width, height }));
    };
    update(el.clientWidth, el.clientHeight);

    if (typeof ResizeObserver === 'undefined') {
      const onResize = () => update(el.clientWidth, el.clientHeight);
      window.addEventListener('resize', onResize);
      return () => window.removeEventListener('resize', onResize);
    }
    const ro = new ResizeObserver(entries => {
      const rect = entries[0]?.contentRect;
      if (rect) update(rect.width, rect.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);

  return size;
}

export const RateChart: React.FC<RateChartProps> = ({ data, currency }) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const { width, height } = useElementSize(wrapperRef);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const count = data.length;
  const plotW = Math.max(width - PADDING.left - PADDING.right, 0);
  const plotH = Math.max(height - PADDING.top - PADDING.bottom, 0);
  const baseY = PADDING.top + plotH;

  // Proportional domain instead of a fixed ±5: a 3 VES move used to occupy
  // ~14% of the height and looked flat. Padding scales with the observed
  // range (~20% per side) and ticks snap to a nice step (1/2/5 × 10^n), so
  // small real moves fill the chart without inventing a % axis. A flat
  // series keeps ~0.5% of the value as padding so the line sits mid-chart.
  const minRate = Math.min(...data.map(point => point.rate));
  const maxRate = Math.max(...data.map(point => point.rate));
  const rateRange = maxRate - minRate;
  const isFlat = rateRange === 0;
  const flatPad = Math.max(1, Math.abs(minRate) * 0.005);
  const paddedMin = minRate - (isFlat ? flatPad : rateRange * 0.2);
  const paddedMax = maxRate + (isFlat ? flatPad : rateRange * 0.2);
  const rawStep = (paddedMax - paddedMin) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalizedStep = rawStep / magnitude;
  const tickStep = (normalizedStep <= 1 ? 1 : normalizedStep <= 2 ? 2 : normalizedStep <= 5 ? 5 : 10) * magnitude;
  const domainMin = Math.floor(paddedMin / tickStep) * tickStep;
  const domainMax = Math.ceil(paddedMax / tickStep) * tickStep;
  const tickDecimals = tickStep >= 1 ? 0 : tickStep >= 0.1 ? 1 : 2;

  const firstTime = data[0].checkedAt;
  const timeSpan = data[count - 1].checkedAt - firstTime;
  const xAt = useCallback(
    (i: number) => PADDING.left + (timeSpan ? (data[i].checkedAt - firstTime) / timeSpan : 0.5) * plotW,
    [data, firstTime, timeSpan, plotW],
  );

  const yAt = useCallback(
    (v: number) => {
      const span = domainMax - domainMin;
      const ratio = span === 0 ? 0.5 : (v - domainMin) / span;
      return PADDING.top + (1 - ratio) * plotH;
    },
    [domainMin, domainMax, plotH],
  );

  // Segments split on >15 min gaps (no observation while the app was
  // closed). Solid line + area only inside a segment; gaps get a faint
  // dotted bridge so the trajectory stays readable without presenting the
  // unobserved stretch as data. Points where the rate actually changed
  // get a marker, so the eye lands on the moves, not on flat stretches.
  const { line, area, bridges, isolated, changePoints } = useMemo(() => {
    const isolated: number[] = [];
    const changePoints: number[] = [];
    const bridges: Array<{ key: number; x1: number; y1: number; x2: number; y2: number }> = [];
    const solidParts: string[] = [];
    const areaParts: string[] = [];

    const segments: number[][] = [];
    data.forEach((point, index) => {
      if (index > 0 && point.rate !== data[index - 1].rate) changePoints.push(index);
      if (index === 0 || point.checkedAt - data[index - 1].checkedAt > GAP_MS) segments.push([index]);
      else segments[segments.length - 1].push(index);
    });

    for (const segment of segments) {
      if (segment.length === 1) {
        isolated.push(segment[0]);
        continue;
      }
      const path = segment
        .map((index, position) => `${position === 0 ? 'M' : 'L'}${xAt(index).toFixed(2)},${yAt(data[index].rate).toFixed(2)}`)
        .join('');
      solidParts.push(path);
      areaParts.push(
        `${path}L${xAt(segment[segment.length - 1]).toFixed(2)},${baseY.toFixed(2)}L${xAt(segment[0]).toFixed(2)},${baseY.toFixed(2)}Z`,
      );
    }

    for (let index = 1; index < count; index++) {
      if (data[index].checkedAt - data[index - 1].checkedAt > GAP_MS) {
        bridges.push({
          key: data[index].checkedAt,
          x1: xAt(index - 1),
          y1: yAt(data[index - 1].rate),
          x2: xAt(index),
          y2: yAt(data[index].rate),
        });
      }
    }

    return { line: solidParts.join(' '), area: areaParts.join(' '), bridges, isolated, changePoints };
  }, [data, count, xAt, yAt, baseY]);

  // Horizontal grid + Y axis ticks (nice step computed above)
  const yTicks = useMemo(() => {
    if (plotH <= 0) return [];
    const ticks = Math.max(Math.round((domainMax - domainMin) / tickStep), 1);
    return Array.from({ length: ticks + 1 }, (_, i) => {
      const value = domainMin + tickStep * i;
      return { value, y: yAt(value) };
    });
  }, [domainMin, domainMax, tickStep, yAt, plotH]);

  // X axis labels — first/last always; a middle one only when the plot is
  // wide enough that date labels cannot collide with the edges.
  const xLabels = useMemo(() => {
    if (count === 0 || plotW <= 0) return [];
    if (count === 1) return [{ x: xAt(0), label: data[0].time }];
    const labels = [{ x: xAt(0), label: data[0].time }];
    if (count > 2 && plotW >= 420) {
      const middle = Math.floor(count / 2);
      labels.push({ x: xAt(middle), label: data[middle].time });
    }
    labels.push({ x: xAt(count - 1), label: data[count - 1].time });
    return labels;
  }, [data, count, xAt, plotW]);

  const selectPoint = (event: React.MouseEvent<SVGSVGElement>) => {
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
    let nearest = 0;
    for (let i = 1; i < count; i++) {
      if (Math.abs(x - xAt(i)) < Math.abs(x - xAt(nearest))) nearest = i;
    }
    setActiveIndex(nearest);
  };

  const gradientId = useId().replace(/:/g, '');

  const index = Math.min(activeIndex ?? count - 1, count - 1);
  const active = data[index];
  const markerX = xAt(index);
  const pointLabel = active ? `${rateFormatter.format(active.rate)} VES` : '';
  const activeDetail = active?.description ?? active?.time ?? '';
  const previousPoint = index > 0 ? data[index - 1] : undefined;
  const activeDelta = active && previousPoint ? active.rate - previousPoint.rate : null;
  const activeDeltaLabel =
    activeDelta === null || activeDelta === 0
      ? null
      : `${activeDelta > 0 ? '+' : ''}${rateFormatter.format(activeDelta)} VES vs. anterior`;

  return (
    <div className="min-w-0 space-y-2">
      <div ref={wrapperRef} className="h-48 w-full select-none sm:h-64 md:h-80">
        {width > 0 && height > 0 && (
          <svg
            width={width}
            height={height}
            aria-hidden="true"
            onClick={selectPoint}
            className="cursor-crosshair"
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-primary)" stopOpacity={0.28} />
                <stop offset="100%" stopColor="var(--color-primary)" stopOpacity={0} />
              </linearGradient>
            </defs>

            {/* Horizontal grid */}
            <g>
              {yTicks.map((tick, i) => (
                <line
                  key={i}
                  x1={PADDING.left}
                  x2={PADDING.left + plotW}
                  y1={tick.y}
                  y2={tick.y}
                  stroke="var(--color-outline)"
                  opacity={0.18}
                  strokeDasharray="3 3"
                />
              ))}
              <line
                x1={PADDING.left}
                x2={PADDING.left + plotW}
                y1={baseY}
                y2={baseY}
                stroke="var(--color-outline)"
                opacity={0.4}
              />
            </g>

            {/* Y axis labels */}
            <g>
              {yTicks.map((tick, i) => (
                <text
                  key={i}
                  x={PADDING.left - 6}
                  y={tick.y}
                  textAnchor="end"
                  dominantBaseline="middle"
                  fill="var(--color-on-surface-variant)"
                  fontSize={10}
                  fontFamily="var(--font-mono)"
                >
                  {tick.value.toLocaleString('es-VE', { minimumFractionDigits: tickDecimals, maximumFractionDigits: tickDecimals })}
                </text>
              ))}
            </g>

            {/* X axis labels */}
            <g>
              {xLabels.map((lbl, i) => (
                <text
                  key={i}
                  x={lbl.x}
                  y={height - 6}
                  textAnchor={i === 0 ? 'start' : i === xLabels.length - 1 ? 'end' : 'middle'}
                  fill="var(--color-on-surface-variant)"
                  fontSize={10}
                  fontFamily="var(--font-mono)"
                >
                  {lbl.label}
                </text>
              ))}
            </g>

            {/* Unobserved gaps: dotted bridge only — no area, no solid line */}
            <g stroke="var(--color-on-surface-variant)" strokeWidth={1.5} strokeLinecap="round" strokeDasharray="2 4" opacity={0.45}>
              {bridges.map(bridge => (
                <line key={bridge.key} x1={bridge.x1} y1={bridge.y1} x2={bridge.x2} y2={bridge.y2} />
              ))}
            </g>

            {area && (
              <motion.path
                d={area}
                fill={`url(#${gradientId})`}
                stroke="none"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.5, delay: 0.15, ease: 'easeOut' }}
              />
            )}

            {line && (
              <>
                <motion.path
                  d={line}
                  fill="none"
                  stroke="var(--color-primary)"
                  strokeWidth={7}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ opacity: 0, pathLength: 0 }}
                  animate={{ opacity: 0.12, pathLength: 1 }}
                  transition={{ duration: 0.7, ease: [0.32, 0.72, 0, 1] }}
                />
                <motion.path
                  d={line}
                  fill="none"
                  stroke="var(--color-primary)"
                  strokeWidth={3}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ opacity: 0, pathLength: 0 }}
                  animate={{ opacity: 1, pathLength: 1 }}
                  transition={{ duration: 0.7, ease: [0.32, 0.72, 0, 1] }}
                />
              </>
            )}

            {changePoints.map(i => (
              <circle
                key={`change-${data[i].checkedAt}`}
                cx={xAt(i)}
                cy={yAt(data[i].rate)}
                r={3.5}
                fill="var(--color-primary)"
                stroke="var(--color-background)"
                strokeWidth={1.5}
              />
            ))}
            {isolated.map(i => (
              <g key={`isolated-${data[i].checkedAt}`}>
                <circle cx={xAt(i)} cy={yAt(data[i].rate)} r={7} fill="var(--color-primary)" opacity={0.18} />
                <circle
                  cx={xAt(i)}
                  cy={yAt(data[i].rate)}
                  r={3.5}
                  fill="var(--color-primary)"
                  stroke="var(--color-background)"
                  strokeWidth={1.5}
                />
              </g>
            ))}
            {active && (
              <>
                <line
                  x1={markerX}
                  x2={markerX}
                  y1={PADDING.top}
                  y2={baseY}
                  stroke="var(--color-outline)"
                  strokeWidth={1.5}
                  strokeDasharray="3 3"
                  opacity={0.7}
                />
                <circle cx={markerX} cy={yAt(active.rate)} r={9} fill="var(--color-primary)" opacity={0.18} />
                <circle
                  cx={markerX}
                  cy={yAt(active.rate)}
                  r={4.5}
                  fill="var(--color-primary)"
                  stroke="var(--color-background)"
                  strokeWidth={2}
                />
              </>
            )}
          </svg>
        )}
      </div>
      {active && (
        <div className="space-y-1">
          <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
            <span className="font-mono font-semibold text-on-surface">{pointLabel}</span>
            {activeDeltaLabel && (
              <span className={activeDelta !== null && activeDelta > 0 ? 'text-success' : 'text-error'}>{activeDeltaLabel}</span>
            )}
          </p>
          {count > 1 && <input
            type="range"
            min={0}
            max={count - 1}
            value={index}
            aria-label={`Punto del gráfico de ${currency}`}
            aria-valuetext={activeDetail ? `${pointLabel}, ${activeDetail}` : pointLabel}
            onChange={event => setActiveIndex(event.currentTarget.valueAsNumber)}
            className="h-11 w-full accent-primary"
          />}
        </div>
      )}
    </div>
  );
};
