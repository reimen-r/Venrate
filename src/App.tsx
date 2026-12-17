import React, { useState, useEffect, useRef, useCallback, useMemo, lazy, Suspense } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { TopAppBar } from './components/TopAppBar';
import { BottomNavBar, TabType } from './components/BottomNavBar';
import { Background } from './components/Background';
import { ExchangeRate, PriceAlert, IntelligentAlerts } from './types';
import { Info, CheckCircle2, AlertTriangle, BellRing } from 'lucide-react';
import { loadRateHistory, recordRateHistory, saveRateHistory, type RateObservation } from './lib/rateHistory';
import { sendNativeNotification, vibrateOnAlert } from './lib/notifications';
import { AUTO_REFRESH_INTERVAL, TOAST_DURATION, API_RETRY_ATTEMPTS, API_RETRY_DELAY } from './constants';

const DashboardTab = lazy(() => import('./components/DashboardTab').then(m => ({ default: m.DashboardTab })));
const HistoryTab = lazy(() => import('./components/HistoryTab').then(m => ({ default: m.HistoryTab })));
const AlertsTab = lazy(() => import('./components/AlertsTab').then(m => ({ default: m.AlertsTab })));
const SettingsTab = lazy(() => import('./components/SettingsTab').then(m => ({ default: m.SettingsTab })));

const INITIAL_RATES: ExchangeRate[] = [
  { id: 'bcvUsd', name: 'BCV USD', code: 'USD', rate: 685.94, change: 0.15, category: 'official', lastUpdated: 'Tasa de referencia', estimated: true },
  { id: 'bcvEur', name: 'BCV EUR', code: 'EUR', rate: 783.78, change: 0.22, category: 'official', lastUpdated: 'Tasa de referencia', estimated: true },
  { id: 'binanceP2p', name: 'Binance P2P', code: 'USDT', rate: 817.00, change: -0.05, category: 'crypto', lastUpdated: 'Tasa de referencia', estimated: true }
];

const INITIAL_ALERTS: PriceAlert[] = [
  { id: 'alert-1', currencyId: 'binanceP2p', currencyName: 'Binance P2P', condition: 'greater', targetValue: 820.00, createdDate: '12 Oct 2023' },
  { id: 'alert-2', currencyId: 'bcvUsd', currencyName: 'BCV', condition: 'less', targetValue: 680.00, createdDate: 'Ayer' }
];

// Per-request ceiling so a hung upstream can never leave the UI spinning.
const FETCH_TIMEOUT_MS = 10000;

// Don't hammer the API when the user flips tabs back and forth: the poll timer,
// the visibility listener and the manual refresh can all land in the same window.
const MIN_FETCH_GAP_MS = 15000;

const pageTransition = {
  initial: { opacity: 0, y: 12, scale: 0.99 },
  animate: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.18, ease: [0.32, 0.72, 0, 1] } },
  // Kept short: with AnimatePresence mode="wait" the exit animation is dead time
  // where the incoming tab is not mounted yet.
  exit: { opacity: 0, y: -8, scale: 0.995, transition: { duration: 0.09, ease: [0.32, 0.72, 0, 1] } },
};

const LoadingFallback = () => (
  <div className="flex items-center justify-center h-64">
    <div className="flex flex-col items-center gap-3">
      <div className="w-8 h-8 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
      <span className="font-mono text-[10px] text-slate-600 animate-pulse">Cargando...</span>
    </div>
  </div>
);

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export default function App() {
  const [activeTab, setActiveTab] = useState<TabType>('dashboard');
  const [rates, setRates] = useState<ExchangeRate[]>(INITIAL_RATES);
  const [alerts, setAlerts] = useState<PriceAlert[]>(() => {
    try {
      const saved = localStorage.getItem('venrate-alerts');
      return saved ? JSON.parse(saved) : INITIAL_ALERTS;
    } catch { return INITIAL_ALERTS; }
  });
  const [intelligentAlerts, setIntelligentAlerts] = useState<IntelligentAlerts>(() => {
    try {
      const saved = localStorage.getItem('venrate-intelligent-alerts');
      return saved ? JSON.parse(saved) : { fluctuations: true, dailySummary: true, bcvParallelGap: false };
    } catch { return { fluctuations: true, dailySummary: true, bcvParallelGap: false }; }
  });
  const [isFetching, setIsFetching] = useState<boolean>(false);
  const [hasSavedRates, setHasSavedRates] = useState(false);
  const [rateHistory, setRateHistory] = useState(loadRateHistory);
  const [lastFetched, setLastFetched] = useState<Date | null>(null);
  const [isEstimated, setIsEstimated] = useState<boolean>(false);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    try { return localStorage.getItem('venrate-theme') !== 'light'; } catch { return true; }
  });

  const [isCompactView, setIsCompactView] = useState<boolean>(() => {
    const saved = localStorage.getItem('isCompactView');
    return saved ? JSON.parse(saved) : false;
  });

  const [isEqualizedToBcv, setIsEqualizedToBcv] = useState<boolean>(() => {
    const saved = localStorage.getItem('isEqualizedToBcv');
    return saved ? JSON.parse(saved) : false;
  });

  const [widgetRateIds, setWidgetRateIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('venrate-widgets');
      const parsed = saved ? JSON.parse(saved) : ['bcvUsd', 'bcvEur', 'binanceP2p'];
      return Array.isArray(parsed) && parsed.length > 0 ? parsed : ['bcvUsd', 'bcvEur', 'binanceP2p'];
    } catch { return ['bcvUsd', 'bcvEur', 'binanceP2p']; }
  });

  const [initialLoadComplete, setInitialLoadComplete] = useState<boolean>(false);
  const isInitialLoading = !initialLoadComplete && lastFetched === null && isFetching;
  const [isOffline, setIsOffline] = useState<boolean>(!navigator.onLine);

  const [toast, setToast] = useState<{
    visible: boolean; message: string; type: 'success' | 'info' | 'error' | 'alert_triggered';
  }>({ visible: false, message: '', type: 'success' });

  // Refs that let the polling effect stay stable while still reading fresh values.
  const isOfflineRef = useRef(isOffline);
  const inFlightRef = useRef(false);
  const lastFetchAtRef = useRef(0);
  const alertsRef = useRef(alerts);
  const widgetRateIdsRef = useRef(widgetRateIds);

  useEffect(() => { isOfflineRef.current = isOffline; }, [isOffline]);
  useEffect(() => { alertsRef.current = alerts; }, [alerts]);
  useEffect(() => { widgetRateIdsRef.current = widgetRateIds; }, [widgetRateIds]);

  useEffect(() => {
    const root = window.document.documentElement;
    if (isDarkMode) { root.classList.add('dark'); root.classList.remove('light'); }
    else { root.classList.add('light'); root.classList.remove('dark'); }
    try { localStorage.setItem('venrate-theme', isDarkMode ? 'dark' : 'light'); } catch {}
  }, [isDarkMode]);

  const triggerToast = useCallback((message: string, type: 'success' | 'info' | 'error' | 'alert_triggered') => {
    setToast({ visible: true, message, type });
  }, []);

  useEffect(() => {
    if (toast.visible) {
      const timer = setTimeout(() => setToast(prev => ({ ...prev, visible: false })), TOAST_DURATION);
      return () => clearTimeout(timer);
    }
  }, [toast.visible]);

  const updateRatesFromApi = useCallback(async (showToast = false) => {
    // Single-flight guard: the poll timer, the visibility listener and the
    // manual refresh button can all fire within the same window.
    if (inFlightRef.current) return;
    if (isOfflineRef.current && (lastFetchAtRef.current || !navigator.serviceWorker?.controller)) return;
    // Rate-limit bursts coming from tab switches.
    if (Date.now() - lastFetchAtRef.current < MIN_FETCH_GAP_MS) return;

    inFlightRef.current = true;
    setIsFetching(true);

    try {
      let attempts = isOfflineRef.current ? 1 : API_RETRY_ATTEMPTS;
      let success = false;

      while (attempts > 0 && !success) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
        try {
          const res = await fetch('/api/rates', { signal: controller.signal });
          if (!res.ok) throw new Error(`Error al conectar con el servidor (${res.status})`);
          const data = await res.json();
          const mainData = data?.main;
          const bcvData = data?.bcv;
          const monitors = mainData?.monitors || {};
          const bcvMonitors = bcvData?.monitors || {};
          const entries = {
            bcvUsd: bcvMonitors.usd ?? monitors.bcv,
            bcvEur: bcvMonitors.eur,
            binanceP2p: monitors.binance ?? monitors.binance_p2p,
          };
          if (Object.values(entries).some(entry => !Number.isFinite(entry?.price) || entry.price <= 0)) {
            throw new Error('Respuesta de tasas incompleta');
          }

          const checkedAt = Number.isFinite(data.checkedAt) ? new Date(data.checkedAt) : null;
          const isSaved = !checkedAt || Date.now() - checkedAt.getTime() > 10 * 60_000;
          const estimated = data.isFallback === true;
          if (checkedAt && !estimated && !isSaved && !isOfflineRef.current) {
            const observations: RateObservation[] = [];
            for (const id of ['bcvUsd', 'bcvEur', 'binanceP2p'] as const) {
              const entry = entries[id];
              if (!entry.estimated && typeof entry.source === 'string' && entry.source) {
                observations.push({ id, checkedAt: checkedAt.getTime(), price: entry.price, source: entry.source });
              }
            }
            const now = Date.now();
            const savedHistory = loadRateHistory();
            setRateHistory(current => recordRateHistory([...savedHistory, ...current], observations, now));
          }
          setIsEstimated(estimated);
          setRates(prev => {
            const next = prev.map(item => {
              const entry = entries[item.id as keyof typeof entries];
              const rate = entry.price;
              const isEstimate = estimated || entry.estimated === true;
              const change = isEstimate ? 0 : entry.change ?? 0;
              const lastUpdated = isEstimate ? 'Estimada' : isSaved ? 'Guardada' : 'Consultada';
              const source = entry.source;
              if (rate === item.rate && change === item.change && lastUpdated === item.lastUpdated && source === item.source) return item;
              return { ...item, rate, change, lastUpdated, source, estimated: isEstimate };
            });
            return next.some((item, index) => item !== prev[index]) ? next : prev;
          });

          setLastFetched(checkedAt);
          setHasSavedRates(isSaved);
          lastFetchAtRef.current = Date.now();
          setInitialLoadComplete(true);
          if (showToast) triggerToast(estimated ? 'Se recibieron tasas estimadas' : isSaved ? 'Se muestran tasas guardadas' : 'Consulta de tasas completada', estimated || isSaved ? 'info' : 'success');
          success = true;
        } catch (err) {
          attempts--;
          if (attempts > 0) await sleep(API_RETRY_DELAY * attempts);
        } finally {
          clearTimeout(timeoutId);
        }
      }
      if (!success) setHasSavedRates(true);
      if (!success && showToast) triggerToast('Error al actualizar tasas. Inténtelo más tarde.', 'error');
    } finally {
      inFlightRef.current = false;
      setIsFetching(false);
    }
  }, [triggerToast]);

  const handleClearHistory = useCallback(() => {
    setRateHistory([]);
    triggerToast('Historial local eliminado', 'success');
  }, [triggerToast]);

  const handleRefresh = useCallback(() => {
    // A manual refresh should always hit the network, even if the
    // rate-limit window has not elapsed yet.
    lastFetchAtRef.current = 0;
    updateRatesFromApi(true);
  }, [updateRatesFromApi]);

  useEffect(() => {
    if (!initialLoadComplete) return;
    const t = setTimeout(() => {
      import('./components/HistoryTab');
      import('./components/AlertsTab');
      import('./components/SettingsTab');
    }, 2000);
    return () => clearTimeout(t);
  }, [initialLoadComplete]);

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => { window.removeEventListener('online', handleOnline); window.removeEventListener('offline', handleOffline); };
  }, []);

  useEffect(() => { try { localStorage.setItem('venrate-alerts', JSON.stringify(alerts)); } catch {} }, [alerts]);
  useEffect(() => { try { localStorage.setItem('venrate-intelligent-alerts', JSON.stringify(intelligentAlerts)); } catch {} }, [intelligentAlerts]);

  useEffect(() => { saveRateHistory(rateHistory); }, [rateHistory]);

  // Polling + visibility refresh. Deliberately NOT dependent on `isOffline`:
  // the connectivity state is read through a ref, so toggling online/offline
  // no longer tears down the timer and fires a duplicate request.
  useEffect(() => {
    updateRatesFromApi();
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') updateRatesFromApi();
    }, AUTO_REFRESH_INTERVAL);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') updateRatesFromApi();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', handleVisibilityChange); };
  }, [updateRatesFromApi]);

  // Alert tracking
  const prevRatesRef = useRef<ExchangeRate[]>(rates);
  useEffect(() => {
    const oldRates = prevRatesRef.current;
    if (oldRates && oldRates !== rates) {
      alerts.forEach(alert => {
        const oldItem = oldRates.find(r => r.id === alert.currencyId);
        const newItem = rates.find(r => r.id === alert.currencyId);
        if (oldItem && newItem && !oldItem.estimated && !newItem.estimated && newItem.lastUpdated === 'Consultada' && oldItem.rate !== newItem.rate) {
          const triggered =
            (alert.condition === 'greater' && newItem.rate > alert.targetValue) ||
            (alert.condition === 'less' && newItem.rate < alert.targetValue) ||
            (alert.condition === 'equal' && newItem.rate === alert.targetValue);
          const wasAlready =
            (alert.condition === 'greater' && oldItem.rate > alert.targetValue) ||
            (alert.condition === 'less' && oldItem.rate < alert.targetValue) ||
            (alert.condition === 'equal' && oldItem.rate === alert.targetValue);
          if (triggered && !wasAlready) {
            const symbol = alert.condition === 'greater' ? '>' : alert.condition === 'less' ? '<' : '=';
            const msg = `¡Alerta Disparada! ${alert.currencyName} alcanzó ${newItem.rate.toFixed(2)} VES (Límite: ${symbol} ${alert.targetValue.toFixed(2)})`;
            triggerToast(msg, 'alert_triggered');
            sendNativeNotification('Venrate - Alerta de Precio', msg);
            vibrateOnAlert();
          }
        }
      });
    }
    prevRatesRef.current = rates;
  }, [rates, alerts, triggerToast]);

  const handleAddAlert = useCallback((currencyId: string, currencyName: string, condition: 'greater' | 'less' | 'equal', targetValue: number) => {
    const newAlert: PriceAlert = { id: `alert-${Date.now()}`, currencyId, currencyName, condition, targetValue, createdDate: 'Hoy' };
    setAlerts(prev => [newAlert, ...prev]);
    triggerToast(`Alerta para ${currencyName} creada con éxito a ${targetValue.toFixed(2)} VES`, 'success');
  }, [triggerToast]);

  const handleDeleteAlert = useCallback((id: string) => {
    // Read the alert from a ref so the callback identity stays stable and
    // AlertsTab doesn't re-render on unrelated state changes. The toast is
    // fired outside the state updater (updaters must stay pure).
    const alertToDelete = alertsRef.current.find(a => a.id === id);
    setAlerts(prev => prev.filter(a => a.id !== id));
    if (alertToDelete) triggerToast(`Alerta para ${alertToDelete.currencyName} eliminada`, 'info');
  }, [triggerToast]);

  const handleToggleDarkMode = useCallback(() => {
    setIsDarkMode(prev => !prev);
    triggerToast(`Modo ${isDarkMode ? 'Claro' : 'Oscuro'} activado`, 'info');
  }, [isDarkMode, triggerToast]);

  const handleToggleCompactView = useCallback(() => {
    const newVal = !isCompactView;
    setIsCompactView(newVal);
    localStorage.setItem('isCompactView', JSON.stringify(newVal));
    triggerToast(`Vista compacta ${newVal ? 'activada' : 'desactivada'}`, 'success');
  }, [isCompactView, triggerToast]);

  const handleToggleEqualizedToBcv = useCallback(() => {
    const newVal = !isEqualizedToBcv;
    setIsEqualizedToBcv(newVal);
    localStorage.setItem('isEqualizedToBcv', JSON.stringify(newVal));
    triggerToast(newVal ? 'Tasas igualadas al BCV' : 'Tasas diferenciadas restauradas', 'success');
  }, [isEqualizedToBcv, triggerToast]);

  const handleToggleWidgetRate = useCallback((rateId: string) => {
    const current = widgetRateIdsRef.current;
    if (current.includes(rateId)) {
      if (current.length <= 1) {
        triggerToast('Debes mantener al menos una tasa en pantalla', 'error');
        return;
      }
      const next = current.filter(id => id !== rateId);
      localStorage.setItem('venrate-widgets', JSON.stringify(next));
      setWidgetRateIds(next);
      triggerToast('Widget de tasa ocultado', 'info');
      return;
    }
    const next = [...current, rateId];
    localStorage.setItem('venrate-widgets', JSON.stringify(next));
    setWidgetRateIds(next);
    triggerToast('Widget de tasa agregado al inicio', 'success');
  }, [triggerToast]);

  const handleResetApp = useCallback(() => {
    setAlerts(INITIAL_ALERTS);
    setIntelligentAlerts({ fluctuations: true, dailySummary: true, bcvParallelGap: false });
    triggerToast('Alertas iniciales restauradas', 'success');
  }, [triggerToast]);

  const handleChangeTab = useCallback((tab: TabType) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleShareApp = useCallback(() => {
    if (navigator.share) {
      navigator.share({ title: 'Venrate - Monitor de Divisas', text: 'Sigue el tipo de cambio oficial del BCV y Binance P2P en tiempo real. Calculadora, alertas y spread cambiario.', url: window.location.href })
        .catch(() => triggerToast('Enlace copiado al portapapeles', 'success'));
    } else {
      navigator.clipboard.writeText(window.location.href);
      triggerToast('Enlace copiado al portapapeles', 'success');
    }
  }, [triggerToast]);

  const displayedRates = useMemo(() => {
    const bcv = rates.find(rate => rate.id === 'bcvUsd');
    if (!isEqualizedToBcv && !isOffline && !hasSavedRates) return rates;
    return rates.map(rate => {
      const equalized = isEqualizedToBcv && rate.id === 'binanceP2p' && bcv;
      const entry = equalized ? { ...rate, rate: bcv.rate, change: 0, source: 'Igualada al BCV', estimated: bcv.estimated, lastUpdated: bcv.lastUpdated } : rate;
      return (isOffline || hasSavedRates) && !entry.estimated ? { ...entry, lastUpdated: 'Guardada' } : entry;
    });
  }, [rates, isEqualizedToBcv, isOffline, hasSavedRates]);

  const renderTab = (tab: TabType) => {
    if (tab === 'dashboard') {
      return (
        <DashboardTab rates={displayedRates} observations={rateHistory} onTriggerToast={triggerToast}
          isEqualizedToBcv={isEqualizedToBcv} isInitialLoading={isInitialLoading} isCompactView={isCompactView}
          widgetRateIds={widgetRateIds} lastFetched={lastFetched} />
      );
    }
    if (tab === 'history') {
      return <HistoryTab onTriggerToast={triggerToast} observations={rateHistory} onClearHistory={handleClearHistory} />;
    }
    if (tab === 'alerts') {
      return <AlertsTab alerts={alerts} onAddAlert={handleAddAlert} onDeleteAlert={handleDeleteAlert} rates={rates} />;
    }
    return (
      <SettingsTab isDarkMode={isDarkMode} onToggleDarkMode={handleToggleDarkMode}
        isCompactView={isCompactView} onToggleCompactView={handleToggleCompactView}
        isEqualizedToBcv={isEqualizedToBcv} onToggleEqualizedToBcv={handleToggleEqualizedToBcv}
        rates={displayedRates} onTriggerToast={triggerToast} onResetApp={handleResetApp}
        widgetRateIds={widgetRateIds} onToggleWidgetRate={handleToggleWidgetRate} />
    );
  };

  return (
    <div className="min-h-screen bg-background text-on-surface transition-colors pb-[calc(7rem+env(safe-area-inset-bottom,0px))] lg:pb-[calc(3rem+env(safe-area-inset-bottom,0px))] relative">
      <Background />

      <TopAppBar
        onShare={handleShareApp}
        isFetching={isFetching}
        onRefresh={handleRefresh}
        lastFetched={lastFetched}
        isEstimated={isEstimated}
        isSaved={isOffline || hasSavedRates}
        activeTab={activeTab}
        onChangeTab={handleChangeTab}
        alertsCount={alerts.length}
      />

      <AnimatePresence>
        {isOffline && (
          <motion.div
            initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
            className="fixed top-[calc(4rem+env(safe-area-inset-top,0px))] left-0 right-0 z-40"
          >
            <div className="mx-auto max-w-6xl px-5 py-2 flex items-center justify-center gap-2 bg-warning/10 border-b border-warning/20 backdrop-blur-xl">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" style={{ boxShadow: '0 0 10px rgba(251,191,36,0.5)' }} />
              <span className="font-sans text-[11px] font-semibold text-warning/90">Sin conexión — datos pueden estar desactualizados</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="pt-[calc(6rem+env(safe-area-inset-top,0px))] px-4 sm:px-5 w-full max-w-6xl mx-auto min-h-[calc(100vh-16rem)]">
        <AnimatePresence mode="popLayout">
          <Suspense fallback={<LoadingFallback />}>
            <motion.div key={activeTab} {...pageTransition}>
              {renderTab(activeTab)}
            </motion.div>
          </Suspense>
        </AnimatePresence>
      </main>

      <BottomNavBar activeTab={activeTab} onChangeTab={handleChangeTab} alertsCount={alerts.length} />

      <AnimatePresence>
        {toast.visible && (
          <motion.div
            id="system-toast"
            role="alert" aria-live="polite"
            initial={{ opacity: 0, y: 30, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 400, damping: 25, mass: 0.6 } }}
            exit={{ opacity: 0, y: 20, scale: 0.92, transition: { duration: 0.2 } }}
            onClick={() => setToast(prev => ({ ...prev, visible: false }))}
            className={`fixed bottom-[calc(7rem+env(safe-area-inset-bottom,0px))] lg:bottom-[calc(1.5rem+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-5 py-4 rounded-2xl border cursor-pointer select-none max-w-md w-[calc(100%-2rem)] backdrop-blur-xl overflow-hidden ${
              toast.type === 'success' ? 'glass-strong border-success/25 text-success shadow-[0_0_24px_rgba(52,211,153,0.1)]' :
              toast.type === 'error' ? 'glass-strong border-tertiary/25 text-tertiary shadow-[0_0_24px_rgba(236,72,153,0.1)]' :
              toast.type === 'alert_triggered' ? 'glass-strong border-tertiary/30 text-tertiary shadow-[0_0_32px_rgba(236,72,153,0.2)]' :
              'glass-strong border-white/[0.08] text-on-surface'
            }`}
          >
            {toast.type === 'success' && <CheckCircle2 className="w-5 h-5 shrink-0 text-success" />}
            {toast.type === 'error' && <AlertTriangle className="w-5 h-5 shrink-0 text-tertiary" />}
            {toast.type === 'alert_triggered' && (
              <motion.span
                animate={{ y: [0, -4, 0] }}
                transition={{ repeat: Infinity, duration: 0.5, ease: 'easeInOut' }}
              >
                <BellRing className="w-6 h-6 shrink-0 text-tertiary" />
              </motion.span>
            )}
            {toast.type === 'info' && <Info className="w-5 h-5 shrink-0 text-primary" />}
            <span className="font-sans text-xs font-semibold leading-tight">{toast.message}</span>

            <motion.div
              className="absolute bottom-0 left-0 h-1 rounded-r-full bg-current opacity-30"
              initial={{ width: '100%' }}
              animate={{ width: '0%' }}
              transition={{ duration: TOAST_DURATION / 1000, ease: 'linear' }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
