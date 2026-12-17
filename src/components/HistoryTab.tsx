import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { DAY_MS, HISTORY_RETENTION_MS, type RateObservation } from '../lib/rateHistory';
import { RateChart, ChartPoint } from './RateChart';

interface HistoryTabProps {
  onTriggerToast: (message: string, type: 'success' | 'info' | 'error') => void;
  observations: RateObservation[];
  onClearHistory?: () => void;
}

/** Tiny per-day sparkline (time-spaced x, price-scaled y), split on >15 min gaps. */
const DaySparkline = ({ points }: { points: Array<{ checkedAt: number; price: number }> }) => {
  if (!points.length) return null;
  const prices = points.map(point => point.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const t0 = points[0].checkedAt;
  const t1 = points[points.length - 1].checkedAt;
  const coordOf = (point: { checkedAt: number; price: number }) => {
    const x = t1 > t0 ? ((point.checkedAt - t0) / (t1 - t0)) * 100 : 50;
    const y = max > min ? 30 - ((point.price - min) / (max - min)) * 28 : 16;
    return { x, y };
  };
  const segments: Array<Array<{ x: number; y: number }>> = [];
  points.forEach((point, index) => {
    if (index === 0 || point.checkedAt - points[index - 1].checkedAt > 15 * 60_000) segments.push([coordOf(point)]);
    else segments[segments.length - 1].push(coordOf(point));
  });
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true" className="mt-3 h-10 w-full">
      {segments.map((segment, index) =>
        segment.length === 1 ? (
          <circle key={index} cx={segment[0].x} cy={segment[0].y} r={1.6} fill="var(--color-primary)" />
        ) : (
          <polyline
            key={index}
            points={segment.map(coord => `${coord.x.toFixed(1)},${coord.y.toFixed(1)}`).join(' ')}
            fill="none"
            stroke="var(--color-primary)"
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ),
      )}
    </svg>
  );
};

const dayFormat = new Intl.DateTimeFormat('es-VE', { dateStyle: 'medium', timeZone: 'America/Caracas' });
const pointFormat = new Intl.DateTimeFormat('es-VE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Caracas' });
const axisFormat = new Intl.DateTimeFormat('es-VE', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Caracas' });
const dayNumberFormat = new Intl.DateTimeFormat('es-VE', { day: 'numeric', timeZone: 'America/Caracas' });

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.04 } },
};

const itemVariants = {
  hidden: { opacity: 0, y: 20, scale: 0.97 },
  visible: { opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 200, damping: 22, mass: 0.6 } },
};

export const HistoryTab = React.memo<HistoryTabProps>(({ onTriggerToast, observations, onClearHistory }) => {
  const [activeHistoryCurrency, setActiveHistoryCurrency] = useState<'USD' | 'EUR' | 'USDT'>('USD');
  const [timeframe, setTimeframe] = useState<'24h' | '7d' | '15d'>('24h');
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [filterType, setFilterType] = useState<'all' | 'up' | 'down'>('all');
  const [selectedDay, setSelectedDay] = useState('');
  const [compareEnabled, setCompareEnabled] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const selectedId = { USD: 'bcvUsd', EUR: 'bcvEur', USDT: 'binanceP2p' }[activeHistoryCurrency];
  const now = Date.now();
  const week = observations.filter(item => item.id === selectedId && item.checkedAt >= now - 7 * DAY_MS);
  const visible = timeframe === '24h' ? week.filter(item => item.checkedAt >= now - DAY_MS) : week;
  // Daily breakdown spans the full 15-day retention, beyond the chart's 7-day window.
  const historyWindow = observations.filter(item => item.id === selectedId && item.checkedAt >= now - HISTORY_RETENTION_MS);
  const chartVisible = timeframe === '15d' ? historyWindow : visible;

  const chartData: ChartPoint[] = chartVisible.map(item => ({
    time: timeframe === '24h' ? axisFormat.format(item.checkedAt) : dayFormat.format(item.checkedAt),
    description: `${pointFormat.format(item.checkedAt)} · ${item.source}`,
    rate: item.price,
    checkedAt: item.checkedAt,
    day: dayFormat.format(item.checkedAt),
  }));
  const firstRate = chartVisible[0]?.price;
  const latest = chartVisible.at(-1);
  const periodChange = latest && firstRate && chartVisible.length > 1 ? (latest.price / firstRate - 1) * 100 : null;

  const days = new Map<string, RateObservation[]>();
  for (const observation of historyWindow) {
    const date = dayFormat.format(observation.checkedAt);
    const day = days.get(date);
    if (day) day.push(observation);
    else days.set(date, [observation]);
  }
  const rawDb = [...days.entries()].reverse().map(([date, day]) => {
    const values = day.map(item => item.price);
    return {
      date,
      count: values.length,
      open: values[0],
      close: values[values.length - 1],
      high: Math.max(...values),
      low: Math.min(...values),
      firstAt: day[0].checkedAt,
      lastAt: day[day.length - 1].checkedAt,
      points: day.map(item => ({ checkedAt: item.checkedAt, price: item.price })),
    };
  });
  // Previous observed day's close (db is newest-first) — basis for trend filters.
  const withPrevClose = rawDb.map((item, index) => ({ ...item, prevClose: rawDb[index + 1]?.close ?? null }));
  // Display only the strip's 15 Caracas calendar days; prevClose above still
  // comes from the full rolling set so the oldest displayed day keeps its trend.
  const stripDateKeys = new Set(Array.from({ length: 15 }, (_, i) => dayFormat.format(now - i * DAY_MS)));
  const db = withPrevClose.filter(item => stripDateKeys.has(item.date));

  // Day search over the days that actually have observations (rolling 15 days).
  // Falls back to "all days" when the chosen day has no data for this currency.
  const effectiveDay = db.some(item => item.date === selectedDay) ? selectedDay : '';
  // Trend is close vs. previous observed day's close (works for BCV, which
  // moves roughly every 2 days, unlike open→close within the same day).
  const filteredDb = db
    .filter(item => {
      if (filterType === 'up') return item.prevClose !== null && item.close > item.prevClose;
      if (filterType === 'down') return item.prevClose !== null && item.close < item.prevClose;
      return true;
    })
    .filter(item => !effectiveDay || item.date === effectiveDay);
  const displayedDb = showAllHistory ? filteredDb : filteredDb.slice(0, 3);

  // Last 15 Caracas calendar days for the day strip; keyed by the same
  // dayFormat string used for db entries, so strip and list stay in sync.
  const dbByDate = new Map(db.map(item => [item.date, item]));
  const dayStrip = Array.from({ length: 15 }, (_, i) => {
    const ts = now - i * DAY_MS;
    const date = dayFormat.format(ts);
    return { date, dayNumber: dayNumberFormat.format(ts), item: dbByDate.get(date) };
  });

  // Chart focus: last point of the selected day inside the current chart window.
  const focusedIndex = effectiveDay
    ? chartData.reduce((acc, point, i) => ((point.day ?? dayFormat.format(point.checkedAt)) === effectiveDay ? i : acc), -1)
    : -1;

  const handleSelectDay = (date: string) => {
    if (effectiveDay === date) {
      setSelectedDay('');
    } else {
      setSelectedDay(date);
      setTimeframe('15d');
    }
  };

  // BCV vs P2P compare: the other leg of the pair, indexed to 100 in RateChart.
  const otherId = selectedId === 'bcvUsd' ? 'binanceP2p' : 'bcvUsd';
  const windowStartMs = timeframe === '24h' ? now - DAY_MS : timeframe === '7d' ? now - 7 * DAY_MS : now - HISTORY_RETENTION_MS;
  const compareRaw = observations.filter(item => item.id === otherId && item.checkedAt >= windowStartMs);
  const seriesB =
    compareEnabled && compareRaw.length > 1
      ? {
          label: otherId === 'bcvUsd' ? 'USD BCV' : 'USDT P2P',
          data: compareRaw.map(item => ({
            time: timeframe === '24h' ? axisFormat.format(item.checkedAt) : dayFormat.format(item.checkedAt),
            description: `${pointFormat.format(item.checkedAt)} · ${item.source}`,
            rate: item.price,
            checkedAt: item.checkedAt,
          })),
        }
      : null;

  const exportHistoryCsv = () => {
    if (!historyWindow.length) return;
    const cell = (value: string) => `"${value.replace(/"/g, '""')}"`;
    const lines = [
      'fecha_hora_caracas,divisa,precio_ves,fuente',
      ...historyWindow.map(item =>
        [pointFormat.format(item.checkedAt), item.id, item.price.toFixed(2), item.source].map(cell).join(','),
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `venrate-historial-${activeHistoryCurrency.toLowerCase()}-15d.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onTriggerToast('Historial exportado en CSV', 'success');
  };

  const currencyCards = [
    { id: 'USD', label: 'USD BCV' },
    { id: 'EUR', label: 'EUR BCV' },
    { id: 'USDT', label: 'USDT P2P' },
  ] as const;

  return (
    <motion.div id="history-tab" className="space-y-6" variants={containerVariants} initial="hidden" animate="visible">
      <motion.header className="space-y-2" variants={itemVariants}>
        <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-on-surface [overflow-wrap:anywhere]">Historial de tasas</h2>
        <p className="text-sm text-on-surface-variant">Consultas registradas en este dispositivo mientras Venrate está abierto. Horas de Caracas.</p>
      </motion.header>

      <motion.section variants={itemVariants} className="glass-card rounded-3xl p-3 sm:p-6 lg:p-6 space-y-3 sm:space-y-4">
        <div role="group" aria-label="Divisa del historial" className="flex flex-wrap gap-2">
          {currencyCards.map(card => (
            <button
              key={card.id}
              type="button"
              aria-pressed={activeHistoryCurrency === card.id}
              onClick={() => { setActiveHistoryCurrency(card.id); if (card.id === 'EUR') setCompareEnabled(false); }}
              className="touch-min rounded-xl border border-outline-variant px-3 py-2 text-sm font-semibold text-on-surface aria-pressed:border-primary aria-pressed:bg-primary/10"
            >
              {card.label}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={compareEnabled && seriesB !== null}
            disabled={activeHistoryCurrency === 'EUR' || compareRaw.length <= 1}
            title={activeHistoryCurrency === 'EUR' ? 'La comparativa BCV vs P2P aplica a USD y USDT' : compareRaw.length <= 1 ? 'Sin datos suficientes de la otra tasa en este período' : undefined}
            onClick={() => setCompareEnabled(value => !value)}
            className="touch-min rounded-xl border border-outline-variant px-3 py-2 text-sm font-semibold text-on-surface aria-pressed:border-secondary/50 aria-pressed:bg-secondary/10 disabled:opacity-40"
          >
            BCV vs P2P
          </button>
        </div>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <h3 className="text-sm text-on-surface-variant">{activeHistoryCurrency} · Última observación</h3>
            {latest && (
              <>
                <p className="font-display text-xl sm:text-2xl font-bold [overflow-wrap:anywhere]">{latest.price.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} VES</p>
                {periodChange !== null && (
                  <p className="text-sm text-on-surface-variant">
                    {periodChange > 0 ? '+' : ''}{periodChange.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}% entre la primera y la última observación
                  </p>
                )}
              </>
            )}
          </div>
          <div className="flex flex-wrap bg-white/[0.03] rounded-xl p-1 gap-1 w-fit">
            {(['24h', '7d', '15d'] as const).map((t) => (
              <button
                key={t}
                aria-pressed={timeframe === t}
                onClick={() => setTimeframe(t)}
                className={`relative touch-min px-4 py-1.5 rounded-[10px] text-xs font-semibold transition-colors cursor-pointer ${
                  timeframe === t ? 'text-on-surface' : 'text-on-surface-variant'
                }`}
              >
                {timeframe === t && (
                  <motion.div layoutId="time-pill" className="absolute inset-1 rounded-[8px] bg-gradient-to-r from-primary/20 to-secondary/15 border border-primary/15" transition={{ type: 'spring', stiffness: 400, damping: 28 }} />
                )}
                <span className="relative z-10">{t === '24h' ? '24 Horas' : t === '7d' ? '7 Días' : '15 Días'}</span>
              </button>
            ))}
          </div>
        </div>

        {seriesB && (
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-on-surface-variant" aria-label="Leyenda de series indexadas a 100">
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-primary" />
              {activeHistoryCurrency === 'USDT' ? 'USDT P2P' : 'USD BCV'} · índice 100
            </span>
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-secondary" />
              {seriesB.label} · índice 100
            </span>
          </p>
        )}

        {chartData.length ? (
          <RateChart key={`${activeHistoryCurrency}-${timeframe}`} data={chartData} currency={activeHistoryCurrency} focusedIndex={focusedIndex >= 0 ? focusedIndex : null} seriesB={seriesB} />
        ) : (
          <p className="py-6 text-sm text-on-surface-variant">Todavía no hay tasas registradas para esta divisa en el período.</p>
        )}
      </motion.section>

      <motion.section variants={itemVariants} className="space-y-4 sm:space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-lg sm:text-xl font-bold text-on-surface">Observaciones por día</h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap bg-white/[0.03] rounded-xl p-1 gap-1">
              {(['all', 'up', 'down'] as const).map(f => (
                <button
                  key={f}
                  onClick={() => { setFilterType(f); onTriggerToast(`Filtrando: ${f === 'all' ? 'todos' : f === 'up' ? 'alzas' : 'bajas'}`, 'info'); }}
                  className={`px-3.5 py-1.5 rounded-[10px] text-[10px] font-mono uppercase font-bold tracking-wider transition-colors cursor-pointer ${
                    filterType === f ? 'bg-primary/15 text-primary/90' : 'text-slate-500 hover:text-slate-300'
                  }`}
                >
                  {f === 'all' ? 'Todos' : f === 'up' ? 'Alzas' : 'Bajas'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div role="group" aria-label="Buscar por día en los últimos 15 días" className="grid grid-cols-5 gap-1.5 min-[640px]:grid-cols-8 min-[1024px]:grid-cols-[repeat(15,minmax(0,1fr))]">
          {dayStrip.map(cell => {
            const isSelected = effectiveDay === cell.date;
            return (
              <button
                key={cell.date}
                type="button"
                disabled={!cell.item}
                aria-pressed={isSelected}
                aria-label={cell.item ? `${cell.date}: última ${cell.item.close.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} VES` : `${cell.date}: sin observaciones`}
                onClick={() => handleSelectDay(cell.date)}
                className={`touch-min flex flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 transition-colors ${
                  isSelected
                    ? 'border-primary bg-primary/15 text-on-surface'
                    : cell.item
                      ? 'border-white/[0.06] bg-white/[0.02] text-on-surface hover:border-primary/30'
                      : 'border-transparent text-on-surface-variant opacity-40'
                }`}
              >
                <span className="font-mono text-sm font-semibold">{cell.dayNumber}</span>
                <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${cell.item ? (isSelected ? 'bg-primary' : 'bg-on-surface-variant') : 'bg-transparent'}`} />
              </button>
            );
          })}
        </div>
        {effectiveDay && (
          <p className="text-right">
            <button type="button" onClick={() => setSelectedDay('')} className="touch-min text-xs font-semibold text-primary">
              Ver los 15 días
            </button>
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!historyWindow.length}
            onClick={exportHistoryCsv}
            className="touch-min rounded-xl border border-outline-variant px-3 py-2 text-sm font-semibold text-on-surface disabled:opacity-40"
          >
            Exportar CSV
          </button>
          {onClearHistory && (
            confirmClear ? (
              <>
                <button type="button" autoFocus onClick={() => setConfirmClear(false)}
                  className="touch-min rounded-xl border border-outline-variant px-3 py-2 text-sm font-semibold text-on-surface">Cancelar</button>
                <button type="button" onClick={() => { onClearHistory(); setConfirmClear(false); }}
                  className="touch-min rounded-xl bg-tertiary px-3 py-2 text-sm font-semibold text-on-tertiary">Confirmar borrado</button>
              </>
            ) : (
              <button type="button" disabled={!observations.length} onClick={() => setConfirmClear(true)}
                className="touch-min rounded-xl border border-tertiary/40 px-3 py-2 text-sm font-semibold text-tertiary active:bg-tertiary/10 disabled:opacity-40">Borrar historial</button>
            )
          )}
        </div>

        <div className="space-y-3">
          <AnimatePresence mode="popLayout">
            {displayedDb.length === 0 ? (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center py-14 text-slate-600 text-xs">
                No se encontraron registros.
              </motion.div>
            ) : (
              displayedDb.map(item => {
                const deltaVsPrev = item.prevClose !== null ? item.close - item.prevClose : null;
                return (
                  <details key={item.date + activeHistoryCurrency} open={effectiveDay !== ''} className="glass-card rounded-2xl p-3 sm:p-5">
                    <summary className="cursor-pointer rounded-lg p-1 [overflow-wrap:anywhere]">
                      <span className="font-semibold">{item.date}</span>
                      {' · Última '}
                      <span className="font-mono">{item.close.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} VES</span>
                      {deltaVsPrev !== null && (
                        <span className={deltaVsPrev > 0 ? 'text-success' : deltaVsPrev < 0 ? 'text-tertiary' : 'text-on-surface-variant'}>
                          {' · '}{deltaVsPrev > 0 ? '+' : ''}{deltaVsPrev.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} VES
                        </span>
                      )}
                    </summary>
                    <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-2 px-1">
                      {([
                        ['Primera', item.open],
                        ['Máxima observada', item.high],
                        ['Mínima observada', item.low],
                      ] as const).map(([label, value]) => (
                        <div key={label}>
                          <dt className="text-sm text-on-surface-variant">{label}</dt>
                          <dd className="font-mono text-sm">{value.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} VES</dd>
                        </div>
                      ))}
                      <div>
                        <dt className="text-sm text-on-surface-variant">Consultas</dt>
                        <dd className="font-mono text-sm">{item.count}</dd>
                      </div>
                      <div>
                        <dt className="text-sm text-on-surface-variant">Horario</dt>
                        <dd className="font-mono text-sm">{axisFormat.format(item.firstAt)} – {axisFormat.format(item.lastAt)}</dd>
                      </div>
                    </dl>
                    <DaySparkline points={item.points} />
                  </details>
                );
              })
            )}
          </AnimatePresence>
        </div>

        {filteredDb.length > 3 && (
          <motion.button
            whileHover={{ scale: 1.005 }}
            whileTap={{ scale: 0.99 }}
            onClick={() => { setShowAllHistory(p => !p); onTriggerToast(showAllHistory ? 'Vista resumida' : 'Mostrando historial completo', 'info'); }}
            className="w-full py-4 glass-card rounded-2xl text-primary font-sans text-sm font-bold hover:bg-primary/10 transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>{showAllHistory ? 'Ver Menos' : 'Ver más registros'}</span>
            <motion.span animate={{ rotate: showAllHistory ? 180 : 0 }} transition={{ type: 'spring', stiffness: 300, damping: 20 }}>
              <ChevronDown className="w-4 h-4" />
            </motion.span>
          </motion.button>
        )}
      </motion.section>
    </motion.div>
  );
});
