import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { DAY_MS, type RateObservation } from '../lib/rateHistory';
import { RateChart, ChartPoint } from './RateChart';

interface HistoryTabProps {
  onTriggerToast: (message: string, type: 'success' | 'info' | 'error') => void;
  observations: RateObservation[];
}

const dayFormat = new Intl.DateTimeFormat('es-VE', { dateStyle: 'medium', timeZone: 'America/Caracas' });
const pointFormat = new Intl.DateTimeFormat('es-VE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Caracas' });
const axisFormat = new Intl.DateTimeFormat('es-VE', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Caracas' });

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.04 } },
};

const itemVariants = {
  hidden: { opacity: 0, y: 20, scale: 0.97 },
  visible: { opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 200, damping: 22, mass: 0.6 } },
};

export const HistoryTab = React.memo<HistoryTabProps>(({ onTriggerToast, observations }) => {
  const [activeHistoryCurrency, setActiveHistoryCurrency] = useState<'USD' | 'EUR' | 'USDT'>('USD');
  const [timeframe, setTimeframe] = useState<'24h' | '7d'>('24h');
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [filterType, setFilterType] = useState<'all' | 'up' | 'down'>('all');
  const [selectedDay, setSelectedDay] = useState('');

  const selectedId = { USD: 'bcvUsd', EUR: 'bcvEur', USDT: 'binanceP2p' }[activeHistoryCurrency];
  const now = Date.now();
  const week = observations.filter(item => item.id === selectedId && item.checkedAt >= now - 7 * DAY_MS);
  const visible = timeframe === '24h' ? week.filter(item => item.checkedAt >= now - DAY_MS) : week;

  const chartData: ChartPoint[] = visible.map(item => ({
    time: timeframe === '24h' ? axisFormat.format(item.checkedAt) : dayFormat.format(item.checkedAt),
    description: `${pointFormat.format(item.checkedAt)} · ${item.source}`,
    rate: item.price,
    checkedAt: item.checkedAt,
  }));
  const firstRate = visible[0]?.price;
  const latest = visible.at(-1);
  const periodChange = latest && firstRate && visible.length > 1 ? (latest.price / firstRate - 1) * 100 : null;

  const days = new Map<string, RateObservation[]>();
  for (const observation of week) {
    const date = dayFormat.format(observation.checkedAt);
    const day = days.get(date);
    if (day) day.push(observation);
    else days.set(date, [observation]);
  }
  const db = [...days.entries()].reverse().map(([date, day]) => {
    const values = day.map(item => item.price);
    return {
      date,
      count: values.length,
      open: values[0],
      close: values[values.length - 1],
      high: Math.max(...values),
      low: Math.min(...values),
    };
  });

  // Day search over the days that actually have observations (rolling 7 days).
  // Falls back to "all days" when the chosen day has no data for this currency.
  const effectiveDay = db.some(item => item.date === selectedDay) ? selectedDay : '';
  const filteredDb = db
    .filter(item => {
      if (filterType === 'up') return item.count > 1 && item.close > item.open;
      if (filterType === 'down') return item.count > 1 && item.close < item.open;
      return true;
    })
    .filter(item => !effectiveDay || item.date === effectiveDay);
  const displayedDb = showAllHistory ? filteredDb : filteredDb.slice(0, 3);

  const currencyCards = [
    { id: 'USD', label: 'USD BCV' },
    { id: 'EUR', label: 'EUR BCV' },
    { id: 'USDT', label: 'USDT P2P' },
  ] as const;

  return (
    <motion.div id="history-tab" className="space-y-10 sm:space-y-6" variants={containerVariants} initial="hidden" animate="visible">
      <motion.header className="space-y-2" variants={itemVariants}>
        <h2 className="font-display text-3xl font-bold tracking-tight text-on-surface [overflow-wrap:anywhere]">Historial de tasas</h2>
        <p className="text-sm text-on-surface-variant">Consultas registradas en este dispositivo mientras Venrate está abierto. Horas de Caracas.</p>
      </motion.header>

      <motion.section variants={itemVariants} className="glass-card rounded-3xl p-3 sm:p-6 md:p-8 space-y-4">
        <div role="group" aria-label="Divisa del historial" className="flex flex-wrap gap-2">
          {currencyCards.map(card => (
            <button
              key={card.id}
              type="button"
              aria-pressed={activeHistoryCurrency === card.id}
              onClick={() => setActiveHistoryCurrency(card.id)}
              className="touch-min rounded-xl border border-outline-variant px-3 py-2 text-sm font-semibold text-on-surface aria-pressed:border-primary aria-pressed:bg-primary/10"
            >
              {card.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <h3 className="text-sm text-on-surface-variant">{activeHistoryCurrency} · Última observación</h3>
            {latest && (
              <>
                <p className="font-display text-2xl font-bold [overflow-wrap:anywhere]">{latest.price.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} VES</p>
                {periodChange !== null && (
                  <p className="text-sm text-on-surface-variant">
                    {periodChange > 0 ? '+' : ''}{periodChange.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}% entre la primera y la última observación
                  </p>
                )}
              </>
            )}
          </div>
          <div className="flex flex-wrap bg-white/[0.03] rounded-xl p-1 gap-1 w-fit">
            {(['24h', '7d'] as const).map((t) => (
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
                <span className="relative z-10">{t === '24h' ? '24 Horas' : '7 Días'}</span>
              </button>
            ))}
          </div>
        </div>

        {chartData.length ? (
          <RateChart key={`${activeHistoryCurrency}-${timeframe}`} data={chartData} currency={activeHistoryCurrency} />
        ) : (
          <p className="py-6 text-sm text-on-surface-variant">Todavía no hay tasas registradas para esta divisa en el período.</p>
        )}
      </motion.section>

      <motion.section variants={itemVariants} className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-xl font-bold text-on-surface">Observaciones por día</h3>
          <div className="flex flex-wrap items-center gap-2">
            {db.length > 0 && (
              <div className="relative">
                <label htmlFor="history-day" className="sr-only">Buscar por día</label>
                <select
                  id="history-day"
                  value={effectiveDay}
                  onChange={event => setSelectedDay(event.target.value)}
                  className="min-w-0 max-w-[11rem] touch-min appearance-none rounded-xl border border-white/[0.06] bg-white/[0.02] pl-3 pr-8 py-2 text-sm text-on-surface focus:border-primary/30 cursor-pointer"
                >
                  <option value="" className="bg-surface-bright">Todos los días</option>
                  {db.map(item => (
                    <option key={item.date} value={item.date} className="bg-surface-bright">{item.date}</option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-on-surface-variant" />
              </div>
            )}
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

        <div className="space-y-3">
          <AnimatePresence mode="popLayout">
            {displayedDb.length === 0 ? (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center py-14 text-slate-600 text-xs">
                No se encontraron registros.
              </motion.div>
            ) : (
              displayedDb.map(item => {
                const dailyChange = item.close - item.open;
                return (
                  <details key={item.date + activeHistoryCurrency} open={effectiveDay !== ''} className="glass-card rounded-2xl p-3 sm:p-5">
                    <summary className="cursor-pointer rounded-lg p-1 [overflow-wrap:anywhere]">
                      <span className="font-semibold">{item.date}</span>
                      {' · Última '}
                      <span className="font-mono">{item.close.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} VES</span>
                      {item.count > 1 && (
                        <span className={dailyChange >= 0 ? 'text-success' : 'text-tertiary'}>
                          {' · '}{dailyChange > 0 ? '+' : ''}{dailyChange.toFixed(2)} VES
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
                    </dl>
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
