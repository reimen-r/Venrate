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
  /** Caracas calendar-day label (e.g. "30 nov. 2026"), precomputed by the parent. */
  day?: string;
}

interface RateChartProps {
  data: ChartPoint[];
  currency: string;
  /** Point to activate when it changes (e.g. last point of a searched day); null resets to latest. */
  focusedIndex?: number | null;
  /** Optional second series, plotted indexed to 100 at its first point (compare mode). */
  seriesB?: { data: ChartPoint[]; label: string } | null;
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

export const RateChart: React.FC<RateChartProps> = ({ data, currency, focusedIndex, seriesB }) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const { width, height } = useElementSize(wrapperRef);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  useEffect(() => {
    if (focusedIndex !== undefined) setActiveIndex(focusedIndex);
  }, [focusedIndex]);

  const count = data.length;
  const plotW = Math.max(width - PADDING.left - PADDING.right, 0);
  const plotH = Math.max(height - PADDING.top - PADDING.bottom, 0);
  const baseY = PADDING.top + plotH;

  // Proportional domain instead of a fixed ±5: a 3 VES move used to occupy
  // ~14% of the height and looked flat. Padding scales with the observed
  // range (~20% per side) and ticks snap to a nice step (1/2/5 × 10^n), so
  // small real moves fill the chart without inventing a % axis. A flat
  // series keeps ~0.5% of the value as padding so the line sits mid-chart.
  // Compare mode indexes both series to 100 at their first point so BCV and
  // P2P (different absolute levels) share one axis.
  const primaryValues = useMemo(
    () => (seriesB ? data.map(point => (point.rate / (data[0]?.rate || 1)) * 100) : data.map(point => point.rate)),
    [data, seriesB],
  );
  const secondaryValues = useMemo(
    () => (seriesB ? seriesB.data.map(point => (point.rate / (seriesB.data[0]?.rate || 1)) * 100) : []),
    [seriesB],
  );
  const minRate = Math.min(...primaryValues, ...secondaryValues);
  const maxRate = Math.max(...primaryValues, ...secondaryValues);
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
  const { line, lineB, bridgesB, isolatedB, area, bridges, isolated, changePoints } = useMemo(() => {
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
        .map((index, position) => `${position === 0 ? 'M' : 'L'}${xAt(index).toFixed(2)},${yAt(primaryValues[index]).toFixed(2)}`)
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
          y1: yAt(primaryValues[index - 1]),
          x2: xAt(index),
          y2: yAt(primaryValues[index]),
        });
      }
    }

    // Second series: same gap splitting, no area fill, x from its own timestamps.
    // Bridges + isolated dots mirror the primary so sparse B data stays readable.
    const secondaryParts: string[] = [];
    const bridgesB: Array<{ key: number; x1: number; y1: number; x2: number; y2: number }> = [];
    const isolatedB: Array<{ key: number; x: number; y: number }> = [];
    if (seriesB && seriesB.data.length > 1) {
      const xForTime = (t: number) =>
        PADDING.left + (timeSpan ? Math.min(1, Math.max(0, (t - firstTime) / timeSpan)) : 0.5) * plotW;
      const bSegments: number[][] = [];
      seriesB.data.forEach((point, index) => {
        if (index === 0 || point.checkedAt - seriesB.data[index - 1].checkedAt > GAP_MS) bSegments.push([index]);
        else bSegments[bSegments.length - 1].push(index);
      });
      for (const segment of bSegments) {
        if (segment.length === 1) {
          const only = seriesB.data[segment[0]];
          isolatedB.push({ key: only.checkedAt, x: xForTime(only.checkedAt), y: yAt(secondaryValues[segment[0]]) });
          continue;
        }
        secondaryParts.push(
          segment
            .map((index, position) => `${position === 0 ? 'M' : 'L'}${xForTime(seriesB.data[index].checkedAt).toFixed(2)},${yAt(secondaryValues[index]).toFixed(2)}`)
            .join(''),
        );
      }
      for (let index = 1; index < seriesB.data.length; index++) {
        if (seriesB.data[index].checkedAt - seriesB.data[index - 1].checkedAt > GAP_MS) {
          bridgesB.push({
            key: seriesB.data[index].checkedAt,
            x1: xForTime(seriesB.data[index - 1].checkedAt),
            y1: yAt(secondaryValues[index - 1]),
            x2: xForTime(seriesB.data[index].checkedAt),
            y2: yAt(secondaryValues[index]),
          });
        }
      }
    }

    return { line: solidParts.join(' '), lineB: secondaryParts.join(' '), bridgesB, isolatedB, area: areaParts.join(' '), bridges, isolated, changePoints };
  }, [data, count, xAt, yAt, baseY, primaryValues, secondaryValues, seriesB, firstTime, timeSpan, plotW]);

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
      const middleX = xAt(middle);
      if (middleX > xAt(0) + 90 && middleX < xAt(count - 1) - 90) {
        labels.push({ x: middleX, label: data[middle].time });
      }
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

  // Compare mode: nearest secondary point to the active primary timestamp.
  const secondaryIndex =
    seriesB && active
      ? seriesB.data.reduce(
          (best, point, i) =>
            Math.abs(point.checkedAt - active.checkedAt) < Math.abs(seriesB.data[best].checkedAt - active.checkedAt) ? i : best,
          0,
        )
      : -1;
  const secondaryPoint = secondaryIndex >= 0 ? seriesB?.data[secondaryIndex] : undefined;
  // Hide the secondary readout/marker when its nearest point is far in time:
  // pairing hours-apart values as simultaneous would mislead.
  const secondaryNearby =
    secondaryPoint && active && Math.abs(secondaryPoint.checkedAt - active.checkedAt) <= GAP_MS ? secondaryPoint : undefined;
  const secondaryX = secondaryPoint
    ? PADDING.left + (timeSpan ? Math.min(1, Math.max(0, (secondaryPoint.checkedAt - firstTime) / timeSpan)) : 0.5) * plotW
    : 0;
  const ariaValueText = [
    pointLabel,
    seriesB && secondaryNearby ? `${seriesB.label} ${rateFormatter.format(secondaryNearby.rate)} VES` : null,
    activeDetail || null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <div className="min-w-0 space-y-2">
      <div ref={wrapperRef} className="h-48 w-full select-none sm:h-64 md:h-72 lg:h-56">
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

            {bridgesB.length > 0 && (
              <g stroke="var(--color-secondary)" strokeWidth={1.5} strokeLinecap="round" strokeDasharray="2 4" opacity={0.45}>
                {bridgesB.map(bridge => (
                  <line key={bridge.key} x1={bridge.x1} y1={bridge.y1} x2={bridge.x2} y2={bridge.y2} />
                ))}
              </g>
            )}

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

            {lineB && (
              <path d={lineB} fill="none" stroke="var(--color-secondary)" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" opacity={0.9} />
            )}
            {isolatedB.map(point => (
              <circle key={`isolated-b-${point.key}`} cx={point.x} cy={point.y} r={3} fill="var(--color-secondary)" stroke="var(--color-background)" strokeWidth={1.5} />
            ))}

            {changePoints.map(i => (
              <circle
                key={`change-${data[i].checkedAt}`}
                cx={xAt(i)}
                cy={yAt(primaryValues[i])}
                r={3.5}
                fill="var(--color-primary)"
                stroke="var(--color-background)"
                strokeWidth={1.5}
              />
            ))}
            {isolated.map(i => (
              <g key={`isolated-${data[i].checkedAt}`}>
                <circle cx={xAt(i)} cy={yAt(primaryValues[i])} r={7} fill="var(--color-primary)" opacity={0.18} />
                <circle
                  cx={xAt(i)}
                  cy={yAt(primaryValues[i])}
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
                <circle cx={markerX} cy={yAt(primaryValues[index])} r={9} fill="var(--color-primary)" opacity={0.18} />
                <circle
                  cx={markerX}
                  cy={yAt(primaryValues[index])}
                  r={4.5}
                  fill="var(--color-primary)"
                  stroke="var(--color-background)"
                  strokeWidth={2}
                />
                {seriesB && secondaryNearby && secondaryIndex >= 0 && (
                  <circle
                    cx={secondaryX}
                    cy={yAt(secondaryValues[secondaryIndex])}
                    r={4.5}
                    fill="var(--color-secondary)"
                    stroke="var(--color-background)"
                    strokeWidth={2}
                  />
                )}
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
            {seriesB && secondaryNearby && (
              <span className="text-secondary">{seriesB.label}: {rateFormatter.format(secondaryNearby.rate)} VES</span>
            )}
          </p>
          {count > 1 && <input
            type="range"
            min={0}
            max={count - 1}
            value={index}
            aria-label={`Punto del gráfico de ${currency}`}
            aria-valuetext={ariaValueText}
            onChange={event => setActiveIndex(event.currentTarget.valueAsNumber)}
            className="h-11 w-full accent-primary"
          />}
        </div>
      )}
    </div>
  );
};
