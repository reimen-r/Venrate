import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';

export interface ChartPoint {
  time: string;
  bcvUsd: number;
  bcvEur: number;
  binanceP2p: number;
}

interface RateChartProps {
  data: ChartPoint[];
  minVal: number;
  maxVal: number;
}

type SeriesKey = 'bcvUsd' | 'bcvEur' | 'binanceP2p';

const SERIES: { key: SeriesKey; label: string; color: string; duration: number }[] = [
  { key: 'bcvEur', label: 'BCV EURO', color: '#60a5fa', duration: 0.8 },
  { key: 'binanceP2p', label: 'P2P USDT', color: '#f59e0b', duration: 0.6 },
  { key: 'bcvUsd', label: 'BCV DÓLAR', color: '#34d399', duration: 1.0 },
];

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

/**
 * Lightweight SVG area chart.
 *
 * Replaces recharts (which pulled in redux + d3 + immer for ~1.2 MB of raw
 * JavaScript / 109 kB gzip). This renders the same three series with the same
 * gradients, grid, axes and tooltip, in a few kilobytes — so the History tab
 * opens instantly instead of downloading a charting library first.
 */
export const RateChart: React.FC<RateChartProps> = ({ data, minVal, maxVal }) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const { width, height } = useElementSize(wrapperRef);
  const uid = useId().replace(/:/g, '');
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const count = data.length;
  const plotW = Math.max(width - PADDING.left - PADDING.right, 0);
  const plotH = Math.max(height - PADDING.top - PADDING.bottom, 0);
  const baseY = PADDING.top + plotH;

  // Same breathing room the previous recharts YAxis used: [floor(min - 5), ceil(max + 5)]
  const domainMin = Math.floor(minVal - 5);
  const domainMax = Math.ceil(maxVal + 5);

  const xAt = useCallback(
    (i: number) => (count > 1 ? PADDING.left + (i / (count - 1)) * plotW : PADDING.left + plotW / 2),
    [count, plotW],
  );

  const yAt = useCallback(
    (v: number) => {
      const span = domainMax - domainMin;
      const ratio = span === 0 ? 0.5 : (v - domainMin) / span;
      return PADDING.top + (1 - ratio) * plotH;
    },
    [domainMin, domainMax, plotH],
  );

  const paths = useMemo(() => {
    if (count === 0 || plotW <= 0 || plotH <= 0) return null;

    const build = (key: SeriesKey) => {
      let line = '';
      for (let i = 0; i < count; i++) {
        const x = xAt(i).toFixed(2);
        const y = yAt(data[i][key]).toFixed(2);
        line += `${i === 0 ? 'M' : 'L'}${x},${y}`;
      }
      const area = `${line}L${xAt(count - 1).toFixed(2)},${baseY}L${xAt(0).toFixed(2)},${baseY}Z`;
      return { line, area };
    };

    return {
      bcvEur: build('bcvEur'),
      binanceP2p: build('binanceP2p'),
      bcvUsd: build('bcvUsd'),
    };
  }, [data, count, xAt, yAt, plotW, plotH, baseY]);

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
    const maxLabels = plotW < 260 ? 3 : plotW < 420 ? 4 : 6;
    const stride = Math.max(Math.ceil(count / maxLabels), 1);
    const labels: { x: number; label: string }[] = [];
    for (let i = 0; i < count; i += stride) {
      labels.push({ x: xAt(i), label: data[i].time });
    }
    const last = labels[labels.length - 1];
    if (last && count - 1 - Math.floor((count - 1) / stride) * stride > 0) {
      labels.push({ x: xAt(count - 1), label: data[count - 1].time });
    }
    return labels;
  }, [data, count, xAt, plotW]);

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (count === 0 || plotW <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = e.clientX - rect.left - PADDING.left;
    const ratio = plotW === 0 ? 0 : relX / plotW;
    const idx = Math.round(ratio * (count - 1));
    setActiveIndex(Math.min(Math.max(idx, 0), count - 1));
  };

  const active = activeIndex !== null ? data[activeIndex] : null;
  const tooltipX = activeIndex !== null ? xAt(activeIndex) : 0;

  return (
    <div ref={wrapperRef} className="relative w-full h-full select-none">
      {width > 0 && height > 0 && (
        <svg
          width={width}
          height={height}
          className="overflow-visible"
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setActiveIndex(null)}
        >
          <defs>
            {SERIES.map(s => (
              <linearGradient key={s.key} id={`grad-${uid}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity={0.18} />
                <stop offset="100%" stopColor={s.color} stopOpacity={0} />
              </linearGradient>
            ))}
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

          {/* Areas (drawn first so the strokes sit on top) */}
          {paths && (
            <g>
              {SERIES.map(s => (
                <motion.path
                  key={`area-${s.key}`}
                  d={paths[s.key].area}
                  fill={`url(#grad-${uid}-${s.key})`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.4, delay: s.duration * 0.4 }}
                />
              ))}
            </g>
          )}

          {/* Series strokes */}
          {paths && (
            <g>
              {SERIES.map(s => (
                <motion.path
                  key={`line-${s.key}`}
                  d={paths[s.key].line}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: s.duration, ease: [0.32, 0.72, 0, 1] }}
                />
              ))}
            </g>
          )}

          {/* Hover marker */}
          {active && (
            <g>
              <line
                x1={tooltipX}
                x2={tooltipX}
                y1={PADDING.top}
                y2={baseY}
                stroke="currentColor"
                opacity={0.08}
                strokeDasharray="3 3"
              />
              {SERIES.map(s => (
                <circle
                  key={`dot-${s.key}`}
                  cx={tooltipX}
                  cy={yAt(active[s.key])}
                  r={3.5}
                  fill={s.color}
                  stroke="var(--color-background)"
                  strokeWidth={1.5}
                />
              ))}
            </g>
          )}
        </svg>
      )}

      {/* Tooltip */}
      {active && (
        <div
          className="pointer-events-none absolute z-10 glass-strong rounded-xl p-3 text-xs shadow-xl space-y-2"
          style={{
            left: `${tooltipX}px`,
            top: `${PADDING.top}px`,
            transform: `translate(${tooltipX > width * 0.62 ? '-100%' : '0'}, -8px) translateX(${tooltipX > width * 0.62 ? '-12px' : '12px'})`,
          }}
        >
          <p className="font-sans font-bold text-on-surface border-b border-white/[0.06] pb-1 whitespace-nowrap">{active.time}</p>
          <div className="space-y-1.5 font-mono">
            {SERIES.map(s => (
              <div key={s.key} className="flex justify-between gap-4 text-[11px]">
                <span className="font-bold" style={{ color: s.color }}>{s.label}:</span>
                <span className="text-on-surface font-bold">{active[s.key].toFixed(2)} Bs.</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
