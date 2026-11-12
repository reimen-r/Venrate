import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';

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

const PADDING = { top: 10, right: 10, bottom: 22, left: 40 };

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

  // Same breathing room the previous recharts YAxis used: [floor(min - 5), ceil(max + 5)]
  const domainMin = Math.floor(Math.min(...data.map(point => point.rate)) - 5);
  const domainMax = Math.ceil(Math.max(...data.map(point => point.rate)) + 5);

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

  const { line, isolated } = useMemo(() => {
    const isolated: number[] = [];
    const path = data.map((point, index) => {
      const begins = index === 0 || point.checkedAt - data[index - 1].checkedAt > 15 * 60_000;
      const ends = index === count - 1 || data[index + 1].checkedAt - point.checkedAt > 15 * 60_000;
      if (begins && ends) isolated.push(index);
      return `${begins ? 'M' : 'L'}${xAt(index).toFixed(2)},${yAt(point.rate).toFixed(2)}`;
    }).join('');
    return { line: path, isolated };
  }, [data, count, xAt, yAt]);

  // Horizontal grid + Y axis ticks
  const yTicks = useMemo(() => {
    if (plotH <= 0) return [];
    const ticks = 4;
    const step = (domainMax - domainMin) / ticks;
    return Array.from({ length: ticks + 1 }, (_, i) => {
      const value = domainMin + step * i;
      return { value, y: yAt(value) };
    });
  }, [domainMin, domainMax, yAt, plotH]);

  // X axis labels — thinned out so they never collide on narrow screens
  const xLabels = useMemo(() => {
    if (count === 0 || plotW <= 0) return [];
    return count === 1
      ? [{ x: xAt(0), label: data[0].time }]
      : [{ x: xAt(0), label: data[0].time }, { x: xAt(count - 1), label: data[count - 1].time }];
  }, [data, count, xAt, plotW]);

  const selectPoint = (event: React.MouseEvent<SVGSVGElement>) => {
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
    let nearest = 0;
    for (let i = 1; i < count; i++) {
      if (Math.abs(x - xAt(i)) < Math.abs(x - xAt(nearest))) nearest = i;
    }
    setActiveIndex(nearest);
  };

  const index = Math.min(activeIndex ?? count - 1, count - 1);
  const active = data[index];
  const markerX = xAt(index);
  const pointLabel = active ? `${active.description ?? active.time} · ${active.rate.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} VES` : '';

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
            {/* Horizontal grid */}
            <g>
              {yTicks.map((tick, i) => (
                <line
                  key={i}
                  x1={PADDING.left}
                  x2={PADDING.left + plotW}
                  y1={tick.y}
                  y2={tick.y}
                  stroke="currentColor"
                  opacity={0.03}
                  strokeDasharray="3 3"
                />
              ))}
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
                  {tick.value.toFixed(0)}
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

            <motion.path
              d={line}
              fill="none"
              stroke="var(--color-primary)"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
            />
            {isolated.map(i => (
              <circle key={data[i].checkedAt} cx={xAt(i)} cy={yAt(data[i].rate)} r={3} fill="var(--color-primary)" />
            ))}
            {active && (
              <>
                <line x1={markerX} x2={markerX} y1={PADDING.top} y2={baseY} stroke="var(--color-outline)" strokeDasharray="3 3" />
                <circle cx={markerX} cy={yAt(active.rate)} r={4} fill="var(--color-primary)" />
              </>
            )}
          </svg>
        )}
      </div>
      {active && (
        <div className="space-y-1">
          <p className="text-sm text-on-surface-variant">{pointLabel}</p>
          {count > 1 && <input
            type="range"
            min={0}
            max={count - 1}
            value={index}
            aria-label={`Punto del gráfico de ${currency}`}
            aria-valuetext={pointLabel}
            onChange={event => setActiveIndex(event.currentTarget.valueAsNumber)}
            className="h-11 w-full accent-primary"
          />}
        </div>
      )}
    </div>
  );
};
