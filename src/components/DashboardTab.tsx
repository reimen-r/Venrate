import React, { useState, useMemo, useEffect, useRef } from 'react';
import { ArrowUpDown, Calculator, ChevronDown, TrendingDown, TrendingUp, AlertCircle, Share2, Activity, Scale, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { ExchangeRate } from '../types';
import { AnimatedNumber } from './AnimatedNumber';
import { SkeletonCard, SkeletonListRow } from './SkeletonCard';
import { SPREAD_HEALTHY_THRESHOLD, SPREAD_MODERATE_THRESHOLD, SPREAD_MAX_SCALE } from '../constants';
import { ShareableConversionCard } from './ShareableConversionCard';
import { CurrencySelect } from './CurrencySelect';
import { DAY_MS, HISTORY_RETENTION_MS, type RateObservation } from '../lib/rateHistory';

export const CALCULATOR_CURRENCIES = [
  { id: 'VES', name: 'Bolívares (VES)', code: 'VES', getRate: () => 1 },
  { id: 'USD_B', name: 'USD BCV (Oficial)', code: 'USD', getRate: (ratesList: ExchangeRate[]) => ratesList.find(r => r.id === 'bcvUsd')?.rate || 685.94 },
  { id: 'EUR', name: 'Euro (EUR)', code: 'EUR', getRate: (ratesList: ExchangeRate[]) => ratesList.find(r => r.id === 'bcvEur')?.rate || 783.78 },
  { id: 'USDT', name: 'USDT Binance', code: 'USDT', getRate: (ratesList: ExchangeRate[]) => ratesList.find(r => r.id === 'binanceP2p')?.rate || 817.00 },
];

interface DashboardTabProps {
  rates: ExchangeRate[];
  observations?: RateObservation[];
  onTriggerToast: (message: string, type: 'success' | 'info' | 'error') => void;
  isEqualizedToBcv?: boolean;
  isInitialLoading?: boolean;
  isCompactView?: boolean;
  widgetRateIds: string[];
  lastFetched: Date | null;
}

const consultationFormat = new Intl.DateTimeFormat('es-VE', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Caracas',
});
const spreadFormat = new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// YYYY-MM-DD in Caracas: sortable/comparable day keys for historical rates.
// Built from formatToParts so the shape never depends on locale conventions.
const caracasDayParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' });
const caracasDayKey = (ts: number) => {
  const parts = caracasDayParts.formatToParts(ts);
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
};
const historicalDayFormat = new Intl.DateTimeFormat('es-VE', { dateStyle: 'medium', timeZone: 'America/Caracas' });
const historicalStampFormat = new Intl.DateTimeFormat('es-VE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Caracas' });
const OBS_ID_BY_CALC: Record<string, string | null> = { VES: null, USD_B: 'bcvUsd', EUR: 'bcvEur', USDT: 'binanceP2p' };

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.04, delayChildren: 0.02 },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 24, scale: 0.97 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { type: 'spring', stiffness: 200, damping: 22, mass: 0.6 },
  },
};

const cardHover = {
  rest: { scale: 1, y: 0 },
  hover: { scale: 1.02, y: -2, transition: { type: 'spring', stiffness: 300, damping: 20 } },
  tap: { scale: 0.98 },
};

const vesFormat = new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatVES = (v: number) => vesFormat.format(v);
const vesInputFormat = new Intl.NumberFormat('es-VE', { minimumFractionDigits: 0, maximumFractionDigits: 6 });
const formatVESInput = (v: number) => vesInputFormat.format(v);
const parseVES = (s: string) => parseFloat(s.replace(/\./g, '').replace(',', '.'));

const getSpreadLevel = (spreadPct: number) => {
  const absSpread = Math.abs(spreadPct);
  if (absSpread === 0) return { label: 'Sin Brecha', color: 'text-success bg-success/10 border-success/20', barColor: 'bg-success', desc: 'Las tasas están perfectamente unificadas.' };
  if (absSpread < SPREAD_HEALTHY_THRESHOLD) return { label: 'Saludable', color: 'text-success bg-success/10 border-success/20', barColor: 'bg-success', desc: 'Brecha saludable. El mercado oficial y el libre están alineados.' };
  if (absSpread < SPREAD_MODERATE_THRESHOLD) return { label: 'Moderado', color: 'text-warning bg-warning/10 border-warning/20', barColor: 'bg-warning', desc: 'Brecha de mercado estándar. Monitoree de cerca para compras/ventas importantes.' };
  return { label: 'Elevado', color: 'text-tertiary bg-tertiary/10 border-tertiary/20', barColor: 'bg-tertiary', desc: 'Brecha amplia. Existe alta volatilidad y riesgo de desajuste de precios.' };
};

export const DashboardTab = React.memo<DashboardTabProps>(({
  rates,
  observations = [],
  onTriggerToast,
  isEqualizedToBcv = false,
  isInitialLoading = false,
  isCompactView = false,
  widgetRateIds,
  lastFetched,
}) => {
  const [fromCurrency, setFromCurrency] = useState<string>('USD_B');
  const [toCurrency, setToCurrency] = useState<string>('VES');
  const [calcAmount, setCalcAmount] = useState<number>(1);
  const [swapped, setSwapped] = useState(false);
  const [shareNote, setShareNote] = useState<string>('');
  const [rateDay, setRateDay] = useState('');
  const [showShareModal, setShowShareModal] = useState<boolean>(false);
  const [isGeneratingImage, setIsGeneratingImage] = useState<boolean>(false);
  const shareCardRef = useRef<HTMLDivElement>(null);

  const [fromFocused, setFromFocused] = useState(false);
  const [fromRaw, setFromRaw] = useState('');
  const [toFocused, setToFocused] = useState(false);
  const [toRaw, setToRaw] = useState('');

  const resetVesEdit = () => {
    setFromFocused(false);
    setToFocused(false);
    setFromRaw('');
    setToRaw('');
  };

  const fromObj = useMemo(
    () => CALCULATOR_CURRENCIES.find(c => c.id === fromCurrency) || CALCULATOR_CURRENCIES[1],
    [fromCurrency],
  );
  const toObj = useMemo(
    () => CALCULATOR_CURRENCIES.find(c => c.id === toCurrency) || CALCULATOR_CURRENCIES[0],
    [toCurrency],
  );
  // Historical rate mode: each leg resolves to its last observation on the
  // chosen Caracas day (or the most recent before it, carry-forward).
  const legObsId = (calcId: string) => {
    const obsId = OBS_ID_BY_CALC[calcId] ?? null;
    return isEqualizedToBcv && obsId === 'binanceP2p' ? 'bcvUsd' : obsId;
  };
  const fromObsId = legObsId(fromCurrency);
  const toObsId = legObsId(toCurrency);
  // Precompute per-leg lists with Caracas day keys ONCE per observations
  // change: resolution must stay cheap on every calculator keystroke.
  const legObsById = useMemo(() => {
    const retentionStart = Date.now() - HISTORY_RETENTION_MS;
    const byId = new Map<string, Array<{ checkedAt: number; price: number; dayKey: string }>>();
    for (const item of observations) {
      if (item.checkedAt < retentionStart) continue;
      const entry = { checkedAt: item.checkedAt, price: item.price, dayKey: caracasDayKey(item.checkedAt) };
      const list = byId.get(item.id);
      if (list) list.push(entry);
      else byId.set(item.id, [entry]);
    }
    for (const list of byId.values()) list.sort((a, b) => a.checkedAt - b.checkedAt);
    return byId;
  }, [observations]);
  const candidateForDay = (obsId: string | null, dayKey: string) => {
    if (!obsId) return { price: 1, checkedAt: null as number | null };
    const list = legObsById.get(obsId);
    if (!list) return null;
    let candidate: { checkedAt: number; price: number } | null = null;
    for (const item of list) {
      if (item.dayKey > dayKey) break;
      candidate = item;
    }
    return candidate ? { price: candidate.price, checkedAt: candidate.checkedAt } : null;
  };
  // Full last-15-calendar-days list: intermediate days without observations
  // stay selectable via carry-forward; days before the first observation for
  // either leg have no candidate and render disabled ("sin datos"). Today's
  // entry resolves to today's last observation, not live — label says so.
  const availableRateDays = useMemo(() => {
    const nowTs = Date.now();
    const todayKey = caracasDayKey(nowTs);
    return Array.from({ length: HISTORY_RETENTION_MS / DAY_MS }, (_, i) => {
      const ts = nowTs - i * DAY_MS;
      const key = caracasDayKey(ts);
      const resolvable = Boolean(candidateForDay(fromObsId, key) && candidateForDay(toObsId, key));
      const baseLabel = historicalDayFormat.format(ts);
      const label = !resolvable
        ? `${baseLabel} · sin datos`
        : key === todayKey
          ? `${baseLabel} · última observación`
          : baseLabel;
      return { key, label, resolvable };
    });
    // candidateForDay reads legObsById; both legs are deps via fromObsId/toObsId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [legObsById, fromObsId, toObsId]);
  const effectiveRateDay = availableRateDays.find(day => day.key === rateDay && day.resolvable)?.key ?? '';
  const historicalFrom = effectiveRateDay ? candidateForDay(fromObsId, effectiveRateDay) : null;
  const historicalTo = effectiveRateDay ? candidateForDay(toObsId, effectiveRateDay) : null;
  const fromRate = historicalFrom?.price ?? fromObj.getRate(rates);
  const toRate = historicalTo?.price ?? toObj.getRate(rates);
  const convertedAmount = toRate !== 0 ? (calcAmount * fromRate) / toRate : 0;
  const amountInput = useRef<HTMLInputElement>(null);
  const consultation = '';
  const conversionStatus = rates
    .filter(rate => rate.code === fromObj.code || rate.code === toObj.code)
    .map(rate => `${rate.code}: ${rate.lastUpdated.toLowerCase()}`)
    .join(' · ');
  const stampFor = (checkedAt: number | null | undefined) =>
    checkedAt ? historicalStampFormat.format(checkedAt) : null;
  const historicalStamps: string[] = [];
  if (historicalFrom?.checkedAt) {
    historicalStamps.push(`${fromObj.code} observada el ${stampFor(historicalFrom.checkedAt)}`);
  }
  if (historicalTo?.checkedAt && historicalTo.checkedAt !== historicalFrom?.checkedAt) {
    historicalStamps.push(`${toObj.code} observada el ${stampFor(historicalTo.checkedAt)}`);
  }
  const conversionContext = effectiveRateDay
    ? `Tasa histórica del ${availableRateDays.find(day => day.key === effectiveRateDay)?.label.replace(/ · sin datos$/, '') ?? effectiveRateDay}${historicalStamps.length ? ` · ${historicalStamps.join(' · ')} (Caracas)` : ''}`
    : [conversionStatus, consultation].filter(Boolean).join(' · ');

  const handleSwapCurrencies = () => {
    resetVesEdit();
    setSwapped(p => !p);
    setFromCurrency(toCurrency);
    setToCurrency(fromCurrency);
    onTriggerToast('Dirección de conversión intercambiada', 'info');
  };

  const handleFromChange = (id: string) => {
    resetVesEdit();
    if (id === toCurrency) setToCurrency(fromCurrency);
    setFromCurrency(id);
  };

  const convertFromRate = (code: string) => {
    const currency = CALCULATOR_CURRENCIES.find(item => item.code === code);
    if (!currency) return;
    handleFromChange(currency.id);
    requestAnimationFrame(() => {
      amountInput.current?.scrollIntoView({ block: 'center' });
      amountInput.current?.focus({ preventScroll: true });
    });
  };

  const handleToChange = (id: string) => {
    resetVesEdit();
    if (id === fromCurrency) setFromCurrency(toCurrency);
    setToCurrency(id);
  };

  const bcvRate = rates.find(r => r.id === 'bcvUsd')?.rate || 685.94;
  const binRate = rates.find(r => r.id === 'binanceP2p')?.rate || 817.00;
  const gapBcvBinance = bcvRate > 0 ? ((binRate - bcvRate) / bcvRate) * 100 : 0;
  const diffBcvBinance = binRate - bcvRate;
  const activeGapPct = gapBcvBinance;
  const activeGapDiff = diffBcvBinance;

  const currentLevel = useMemo(() => getSpreadLevel(activeGapPct), [activeGapPct]);
  const spreadMax = Math.max(SPREAD_MAX_SCALE, Math.ceil(Math.abs(activeGapPct) / 5) * 5);
  const spreadPosition = Math.min(Math.max(Math.abs(activeGapPct) / spreadMax * 100, 3), 97);
  const spreadDescription = activeGapPct === 0
    ? 'USDT y USD BCV tienen la misma tasa.'
    : `USDT está ${spreadFormat.format(Math.abs(activeGapPct))} % ${activeGapPct > 0 ? 'por encima' : 'por debajo'} del USD BCV.`;


  const handleShareRate = (rateName: string, value: number, currency: string) => {
    if (navigator.share) {
      navigator.share({
        title: `Tasa de cambio ${rateName}`,
        text: `Venrate - Tasa de Cambio para ${rateName}: ${value} VES/${currency}. ¡Monitorizado en tiempo real!`,
        url: window.location.href,
      }).catch(() => {
        onTriggerToast(`Tasa de ${rateName} copiada para compartir`, 'success');
      });
    } else {
      navigator.clipboard.writeText(`Tasa de Cambio ${rateName}: ${value} VES/${currency} (Venrate)`);
      onTriggerToast(`Tasa de ${rateName} copiada al portapapeles`, 'success');
    }
  };

  const handleShareAsImage = async () => {
    if (!shareCardRef.current) return;
    setIsGeneratingImage(true);
    try {
      // Loaded on demand: html-to-image (~34 kB) is only needed when the user
      // actually exports the card, so it must not sit in the critical path.
      const { toPng } = await import('html-to-image');
      const dataUrl = await toPng(shareCardRef.current, {
        cacheBust: true,
        pixelRatio: 2,
        backgroundColor: '#0a0d1a',
        style: { transform: 'scale(1)', transformOrigin: 'top left' },
      });

      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const file = new File([blob], 'venrate-conversion.png', { type: 'image/png' });
      const shareText = `${calcAmount} ${fromObj.code} = ${convertedAmount.toFixed(2)} ${toObj.code} (Venrate)`;

      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: 'Conversión Venrate',
          text: [shareText, conversionContext].filter(Boolean).join(" · "),
          files: [file],
        });
      } else {
        const link = document.createElement('a');
        link.download = 'venrate-conversion.png';
        link.href = dataUrl;
        link.click();
        onTriggerToast('Imagen descargada', 'success');
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        onTriggerToast('Error al generar la imagen', 'error');
      }
    } finally {
      setIsGeneratingImage(false);
      setShowShareModal(false);
    }
  };

  const visibleRates = useMemo(
    () => widgetRateIds.map(id => rates.find(r => r.id === id)).filter((r): r is ExchangeRate => !!r),
    [widgetRateIds, rates],
  );
  const heroRate = visibleRates[0] || rates[0];
  const prevRateRef = useRef(heroRate.rate);
  const [heroFlash, setHeroFlash] = useState<'up' | 'down' | null>(null);

  useEffect(() => {
    if (heroRate.rate !== prevRateRef.current) {
      setHeroFlash(heroRate.rate > prevRateRef.current ? 'up' : 'down');
      prevRateRef.current = heroRate.rate;
      const t = setTimeout(() => setHeroFlash(null), 800);
      return () => clearTimeout(t);
    }
  }, [heroRate.rate]);

  if (isInitialLoading) {
    return (
      <div className="space-y-6">
        <div className="hidden md:grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
          {[1, 2, 3].map(i => <SkeletonCard key={i} />)}
        </div>
        <div className="block md:hidden space-y-4">
          <div className="glass-card rounded-2xl overflow-hidden divide-y divide-white/[0.04]">
            {[1, 2, 3].map(i => <SkeletonListRow key={i} />)}
          </div>
        </div>
      </div>
    );
  }

  return (
    <motion.div id="dashboard-tab" className={isCompactView ? "space-y-4" : "space-y-5 sm:space-y-6"} variants={containerVariants} initial="hidden" animate="visible">
      <motion.header className="flex flex-col md:flex-row md:items-end justify-between gap-5" variants={itemVariants}>
        <div className="space-y-1.5">
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-on-surface">
            Tasas de Cambio
          </h2>
        </div>
      </motion.header>

      {isEqualizedToBcv && (
        <motion.div variants={itemVariants} className="glass-card rounded-2xl p-4 sm:p-5 flex gap-4 text-primary/90">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h4 className="font-sans text-sm font-bold text-on-surface">Modo Tasa Única BCV Activo</h4>
            <p className="font-sans text-xs text-slate-400 leading-relaxed">
              Para simplificar su facturación, todas las tasas de USD han sido igualadas a la tasa oficial del Banco Central de Venezuela.
            </p>
          </div>
        </motion.div>
      )}

      <motion.div variants={itemVariants}>
        <div
          className={`bg-surface-container-low border border-outline-variant/40 rounded-3xl p-3 sm:p-6 lg:p-6 relative transition-colors ${
            heroFlash === 'up' ? 'animate-ticker-flash-green' : heroFlash === 'down' ? 'animate-ticker-flash-red' : ''
          }`}
        >
          <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-5 lg:gap-8">
            <div className="min-w-0 space-y-3 lg:col-span-3">
              <div>
                <p className="font-display text-base font-semibold">{heroRate.name}</p>
              </div>

              <div className="space-y-2">
                <AnimatedNumber
                  value={heroRate.rate}
                  className="font-display text-[clamp(1.75rem,9vw,4rem)] lg:text-[3.5rem] lg:leading-none font-bold tracking-tight text-on-surface"
                />
                <p className="font-mono text-sm text-on-surface-variant [overflow-wrap:anywhere]">
                  VES / {heroRate.code}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <motion.span
                  title="Cambio desde la última actualización oficial de la tasa"
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold border ${
                    heroRate.change >= 0
                      ? 'text-success bg-success/10 border-success/20'
                      : 'text-tertiary bg-tertiary/10 border-tertiary/20'
                  }`}
                >
                  {heroRate.change >= 0 ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                  <span className="font-mono">{heroRate.change >= 0 ? '+' : ''}{heroRate.change.toFixed(2)}%</span>
                </motion.span>
                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.92 }}
                  aria-label={`Compartir tasa ${heroRate.name}`}
                  onClick={() => handleShareRate(heroRate.name, heroRate.rate, heroRate.code)}
                  className="p-2.5 touch-min rounded-full bg-white/[0.04] hover:bg-white/[0.08] text-slate-400 hover:text-on-surface transition-colors cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                </motion.button>
              </div>
            </div>

            <div className="min-w-0 flex flex-col divide-y divide-outline-variant/40 justify-center lg:col-span-2">
              {visibleRates.slice(1).map(r => {
                const isUp = r.change >= 0;
                return (
                  <div key={r.id} className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 ${isCompactView ? "py-1" : "py-2 sm:py-2.5"}`}>
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className={`w-8 h-8 rounded-lg flex items-center justify-center text-[10px] font-bold ${
                        r.id === 'binanceP2p'
                          ? 'bg-warning/15 text-warning border border-warning/20'
                          : 'bg-secondary/10 text-secondary border border-secondary/20'
                      }`}>
                        {r.code}
                      </span>
                      <div>
                        <p className="font-sans text-xs font-semibold text-on-surface">{r.name}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-sm font-bold text-on-surface">{r.rate.toFixed(2)}</p>
                      <p className={`font-mono text-[10px] font-semibold ${isUp ? 'text-success' : 'text-tertiary'}`} title="Cambio desde la última actualización oficial de la tasa">
                        {isUp ? '+' : ''}{r.change.toFixed(2)}%
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </motion.div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 sm:gap-6">
        <motion.section variants={itemVariants} className="min-w-0 lg:col-span-3 bg-surface-container-low border border-outline-variant/40 rounded-3xl p-3 sm:p-6 lg:p-6 space-y-3 sm:space-y-4 lg:space-y-0 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-x-4 lg:gap-y-4">
          <div className="flex items-center justify-between">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <motion.div
                whileHover={{ scale: 1.05, rotate: 5 }}
                className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-secondary/10 flex items-center justify-center border border-secondary/20"
              >
                <Calculator className="text-secondary w-4 h-4 sm:w-5 sm:h-5" />
              </motion.div>
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold text-on-surface [overflow-wrap:anywhere]">Conversor Cambiario</h3>
              </div>
            </div>
          </div>

          {availableRateDays.some(day => day.resolvable) && (
            <div className="flex flex-wrap items-center justify-between gap-2 lg:justify-end">
              <label htmlFor="conversion-rate-date" className="font-mono text-[10px] text-on-surface-variant tracking-wider font-semibold uppercase">Tasa del</label>
              <div className="relative min-w-0 max-w-full">
                <select
                  id="conversion-rate-date"
                  value={effectiveRateDay}
                  onChange={event => setRateDay(event.target.value)}
                  className="min-w-0 max-w-[min(12rem,100%)] touch-min appearance-none rounded-xl border border-white/[0.06] bg-white/[0.02] pl-3 pr-8 py-2 text-sm text-on-surface focus:border-primary/30 cursor-pointer"
                >
                  <option value="" className="bg-surface-bright">Hoy (en vivo)</option>
                  {availableRateDays.map(day => (
                    <option key={day.key} value={day.key} disabled={!day.resolvable} className="bg-surface-bright">{day.label}</option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-on-surface-variant" />
              </div>
            </div>
          )}

          <div className="space-y-4 sm:space-y-5 lg:col-span-2 lg:grid lg:grid-cols-2 lg:gap-x-10 lg:gap-y-3.5 lg:space-y-0">
            <div className="space-y-2 lg:col-start-1 lg:row-start-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="conversion-from" className="font-mono text-[10px] text-on-surface-variant tracking-wider font-semibold uppercase">De</label>
                <CurrencySelect
                  label="Moneda de origen"
                  value={fromCurrency}
                  onChange={handleFromChange}
                  currencies={CALCULATOR_CURRENCIES}
                />
              </div>
              <div className="relative">
                <input
                  id="conversion-from"
                  ref={amountInput}
                  aria-label="Monto de origen"
                  type={fromObj.code === 'VES' ? 'text' : 'number'}
                  step={fromObj.code === 'VES' ? undefined : '0.01'}
                  inputMode={fromObj.code === 'VES' ? 'decimal' : undefined}
                  value={fromObj.code === 'VES'
                    ? (fromFocused ? fromRaw : (calcAmount === 0 ? '' : formatVES(calcAmount)))
                    : (calcAmount === 0 ? '' : calcAmount)}
                  onFocus={() => {
                    if (fromObj.code === 'VES') {
                      setFromRaw(calcAmount === 0 ? '' : formatVESInput(calcAmount));
                      setFromFocused(true);
                    }
                  }}
                  onBlur={() => setFromFocused(false)}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (fromObj.code === 'VES') {
                      setFromRaw(raw);
                      const n = parseVES(raw);
                      setCalcAmount(isNaN(n) ? 0 : n);
                    } else {
                      const n = parseFloat(raw);
                      setCalcAmount(isNaN(n) ? 0 : n);
                    }
                  }}
                  className="min-w-0 w-full bg-surface-container-lowest border border-outline-variant rounded-2xl px-3 py-2.5 sm:py-3 font-mono text-lg sm:text-xl text-on-surface focus:border-primary transition-colors placeholder:text-on-surface-variant"
                  placeholder={fromObj.code === 'VES' ? '0,00' : '0.00'}
                />
              </div>
            </div>

            <div className="flex justify-center lg:col-start-1 lg:col-span-2 lg:row-start-1 lg:z-10 lg:self-end lg:mb-2 lg:justify-self-center">
              <motion.button
                onClick={handleSwapCurrencies}
                animate={{ rotate: swapped ? 180 : 0 }}
                transition={{ type: 'spring', stiffness: 260, damping: 18 }}
                whileHover={{ scale: 1.1, backgroundColor: 'rgba(34,211,238,0.1)' }}
                whileTap={{ scale: 0.9 }}
                className="glass p-2.5 sm:p-3.5 lg:p-2 rounded-full border border-white/[0.06] cursor-pointer text-primary shadow-lg"
                aria-label="Invertir dirección"
              >
                <ArrowUpDown className="w-5 h-5 lg:w-4 lg:h-4" />
              </motion.button>
            </div>

            <div className="space-y-2 lg:col-start-2 lg:row-start-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="conversion-to" className="font-sans text-sm text-on-surface-variant font-semibold">Resultado</label>
                <CurrencySelect
                  label="Moneda de destino"
                  value={toCurrency}
                  onChange={handleToChange}
                  currencies={CALCULATOR_CURRENCIES}
                  accent="secondary"
                />
              </div>
              <div className="relative">
                <input
                  id="conversion-to"
                  aria-describedby="conversion-context"
                  aria-label="Monto de destino"
                  type={toObj.code === 'VES' ? 'text' : 'number'}
                  step={toObj.code === 'VES' ? undefined : '0.01'}
                  inputMode={toObj.code === 'VES' ? 'decimal' : undefined}
                  value={toObj.code === 'VES'
                    ? (toFocused ? toRaw : (convertedAmount === 0 ? '' : formatVES(convertedAmount)))
                    : (convertedAmount === 0 ? '' : parseFloat(convertedAmount.toFixed(convertedAmount < 1 ? 4 : 2)))}
                  onFocus={() => {
                    if (toObj.code === 'VES') {
                      setToRaw(convertedAmount === 0 ? '' : formatVESInput(convertedAmount));
                      setToFocused(true);
                    }
                  }}
                  onBlur={() => setToFocused(false)}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (fromRate !== 0) {
                      if (toObj.code === 'VES') {
                        setToRaw(raw);
                        const n = parseVES(raw);
                        setCalcAmount(isNaN(n) ? 0 : (n * toRate) / fromRate);
                      } else {
                        const n = parseFloat(raw);
                        setCalcAmount(isNaN(n) ? 0 : (n * toRate) / fromRate);
                      }
                    }
                  }}
                  className="min-w-0 w-full bg-primary/10 border border-primary/30 rounded-2xl px-3 py-2.5 sm:py-3 font-mono text-lg sm:text-2xl lg:text-xl font-semibold text-on-surface focus:border-primary transition-colors placeholder:text-on-surface-variant"
                  placeholder={toObj.code === 'VES' ? '0,00' : '0.00'}
                />
              </div>
            </div>

            <p id="conversion-context" className="text-xs text-on-surface-variant [overflow-wrap:anywhere] lg:col-start-1 lg:row-start-2 lg:self-center">{conversionContext}</p>

            <div className="flex flex-wrap gap-2 lg:col-span-2 lg:col-start-1 lg:row-start-3">
              <button
                type="button"
                disabled={!Number.isFinite(convertedAmount) || convertedAmount === 0}
                onClick={async () => {
                  const amount = toObj.code === 'VES'
                    ? formatVES(convertedAmount)
                    : convertedAmount.toFixed(Math.abs(convertedAmount) < 1 ? 4 : 2);
                  try {
                    await navigator.clipboard.writeText(`${amount} ${toObj.code}`);
                    onTriggerToast('Resultado copiado', 'success');
                  } catch {
                    onTriggerToast('No se pudo copiar el resultado', 'error');
                  }
                }}
                className="touch-min rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary active:opacity-80 disabled:opacity-50"
              >
                Copiar resultado
              </button>
              <button
                type="button"
                onClick={() => { setShareNote(''); setShowShareModal(true); }}
                disabled={calcAmount === 0}
                className="touch-min rounded-xl border border-outline-variant px-4 py-2 text-sm font-semibold text-on-surface active:bg-primary/10 disabled:opacity-50"
              >
                Compartir imagen
              </button>
            </div>

            <details className="rounded-xl border border-outline-variant/50 px-3 py-2 lg:col-span-2 lg:row-start-4">
              <summary className="cursor-pointer text-sm font-semibold text-on-surface-variant">Montos rápidos y limpieza</summary>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {fromObj.code === 'VES'
                  ? [500, 1000, 2000, 5000].map(v => (
                      <motion.button key={v} whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.9 }} onClick={() => setCalcAmount(v)}
                        className="touch-min px-3 py-1.5 text-xs font-mono font-bold bg-white/[0.03] hover:bg-primary/20 hover:text-primary/90 rounded-xl border border-white/[0.05] transition-colors text-on-surface-variant cursor-pointer">
                        Bs {v.toLocaleString('es-VE')}
                      </motion.button>
                    ))
                  : [10, 50, 100, 500].map(v => (
                      <motion.button key={v} whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.9 }} onClick={() => setCalcAmount(v)}
                        className="touch-min px-3 py-1.5 text-xs font-mono font-bold bg-white/[0.03] hover:bg-primary/20 hover:text-primary/90 rounded-xl border border-white/[0.05] transition-colors text-on-surface-variant cursor-pointer">
                        {fromObj.code === 'EUR' ? '€' : '$'}{v}
                      </motion.button>
                    ))}
                <motion.button
                  whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.9 }}
                  onClick={() => { setCalcAmount(0); onTriggerToast('Campos vaciados', 'info'); }}
                  className="touch-min px-3 py-1 text-xs font-semibold bg-tertiary/10 text-tertiary hover:bg-tertiary/20 rounded-xl border border-tertiary/15 transition-colors cursor-pointer"
                >
                  Limpiar
                </motion.button>
              </div>
            </details>

            <div className="p-3 lg:px-3 lg:py-2 bg-white/[0.02] rounded-xl border border-white/[0.04] flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-mono text-slate-500 lg:col-start-2 lg:row-start-2 lg:self-center lg:justify-self-end">
              <span>1 {fromObj.code}</span>
              <span>≈</span>
              <span className="font-bold text-primary/90">{(fromRate / toRate).toFixed(4)}</span>
              <span>{toObj.code}</span>
            </div>
          </div>
        </motion.section>

        <motion.section variants={itemVariants} className="min-w-0 lg:col-span-2 bg-surface-container-low border border-outline-variant/40 rounded-3xl p-3 sm:p-6 lg:p-6 flex flex-col justify-between space-y-3 sm:space-y-6">
          <div className="flex items-center justify-between border-b border-white/[0.04] pb-3 sm:pb-4">
            <h3 className="font-display text-base sm:text-lg font-bold">Brecha</h3>
            <div aria-hidden="true"
              className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center border border-primary/20">
              <Activity className="w-4 h-4 text-primary" />
            </div>
          </div>

            <div className="space-y-5 flex-1 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="space-y-3">
                  <p className="font-display text-base sm:text-lg font-bold text-on-surface">{spreadDescription}</p>
                  <p className="text-sm text-on-surface-variant">{spreadFormat.format(Math.abs(activeGapDiff))} VES de diferencia por unidad</p>

                  <div className="space-y-1.5">
                    <div className="w-full h-2 rounded-full bg-white/[0.04] overflow-hidden relative">
                      <div className="absolute inset-0 flex">
                        <div className="h-full bg-success/20" style={{ width: `${SPREAD_HEALTHY_THRESHOLD / spreadMax * 100}%` }} />
                        <div className="h-full bg-warning/20" style={{ width: `${(SPREAD_MODERATE_THRESHOLD - SPREAD_HEALTHY_THRESHOLD) / spreadMax * 100}%` }} />
                        <div className="h-full flex-1 bg-tertiary/20" />
                      </div>
                      {!isEqualizedToBcv && (
                        <motion.div
                          className={`absolute top-0 bottom-0 w-3 rounded-full border border-white/30 ${currentLevel.barColor}`}
                          animate={{ left: `${spreadPosition}%` }}
                          transition={{ type: 'spring', stiffness: 100, damping: 18 }}
                          style={{ translateX: '-50%' }}
                        />
                      )}
                    </div>
                    <div className="flex justify-between font-mono text-xs text-on-surface-variant">
                      <span>0 %</span><span>{spreadMax / 2} %</span><span>{spreadMax} %</span>
                    </div>
                  </div>

                  <p className="font-sans text-[11px] text-slate-500 leading-relaxed">{currentLevel.label} · {currentLevel.desc}</p>
                </div>
              </div>

              {isEqualizedToBcv ? (
                <div className="p-3 bg-primary/10 border border-primary/20 rounded-xl text-[11px] text-primary/90 space-y-1">
                  <div className="font-bold flex items-center gap-1.5"><Scale className="w-3.5 h-3.5" /><span>Modo Tasa Única BCV Activo</span></div>
                  <p className="leading-relaxed opacity-90">Las brechas se muestran como 0.00% porque todas las referencias igualan al BCV.</p>
                </div>
              ) : (
                <div className="p-3 bg-secondary/10 border border-secondary/20 rounded-xl text-[11px] text-secondary/90 space-y-1">
                  <div className="font-bold flex items-center gap-1.5"><Scale className="w-3.5 h-3.5" /><span>Recomendación</span></div>
                  <p className="leading-relaxed opacity-90">Por ley en Venezuela, los cobros deben regirse por la tasa oficial del BCV.</p>
                </div>
              )}
            </div>
        </motion.section>
      </div>

      <AnimatePresence>
        {showShareModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowShareModal(false)}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              transition={{ type: 'spring', stiffness: 260, damping: 24 }}
              onClick={(e) => e.stopPropagation()}
              className="glass-strong rounded-3xl p-6 max-w-md w-full max-h-full space-y-5 relative overflow-y-auto"
            >
              <button
                onClick={() => setShowShareModal(false)}
                aria-label="Cerrar"
                className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-on-surface hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div>
                <h4 className="font-display text-lg font-bold text-on-surface">Compartir conversión</h4>
                <p className="font-sans text-[11px] text-slate-500">Genera una imagen con el resultado y compártela</p>
              </div>

              <div className="flex justify-center">
                <ShareableConversionCard
                  ref={shareCardRef}
                  fromAmount={calcAmount}
                  fromCurrencyCode={fromObj.code}
                  toAmount={convertedAmount}
                  toCurrencyCode={toObj.code}
                  rate={fromRate / toRate}
                  note={shareNote}
                  context={conversionContext}
                />
              </div>

              <div className="space-y-2">
                <label className="font-mono text-[10px] text-slate-500 uppercase tracking-wider font-semibold">
                  Nota (opcional)
                </label>
                <textarea
                  value={shareNote}
                  onChange={(e) => setShareNote(e.target.value)}
                  placeholder="Ej: Tasa del día para referencia..."
                  rows={2}
                  maxLength={160}
                  className="w-full bg-white/[0.03] border border-white/[0.06] rounded-xl px-4 py-3 text-sm text-on-surface focus:border-primary/30 transition-all placeholder:text-slate-700 resize-none"
                />
                <p className="text-right font-mono text-[9px] text-slate-600">{shareNote.length}/160</p>
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => setShowShareModal(false)}
                  className="flex-1 px-4 py-2.5 text-xs font-semibold bg-white/[0.04] text-slate-400 hover:text-on-surface rounded-xl transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={handleShareAsImage}
                  disabled={isGeneratingImage}
                  className="flex-1 px-4 py-2.5 text-xs font-bold bg-primary/20 text-primary hover:bg-primary/30 rounded-xl border border-primary/20 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isGeneratingImage ? 'Generando...' : 'Compartir como foto'}
                </motion.button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
});
