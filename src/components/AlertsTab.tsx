import React, { useState, useRef } from 'react';
import { Bell, ChevronDown, Trash2, TrendingUp, Landmark, Plus, AlertTriangle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { ExchangeRate, PriceAlert } from '../types';
import { getNotificationPermission, requestNotificationPermission } from '../lib/notifications';

interface AlertsTabProps {
  alerts: PriceAlert[];
  onAddAlert: (currencyId: string, currencyName: string, condition: 'greater' | 'less' | 'equal', targetValue: number) => void;
  onDeleteAlert: (id: string) => void;
  rates: ExchangeRate[];
}

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.04 } },
};

const itemVariants = {
  hidden: { opacity: 0, y: 20, scale: 0.97 },
  visible: { opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 200, damping: 22, mass: 0.6 } },
};

const currencyOptions = [
  { id: 'bcvUsd', name: 'USD BCV' },
  { id: 'bcvEur', name: 'EUR BCV' },
  { id: 'binanceP2p', name: 'USDT P2P' },
];

const conditions = {
  greater: 'Supera',
  less: 'Baja de',
  equal: 'Alcanza exactamente',
};

const formatRate = new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const AlertsTab = React.memo<AlertsTabProps>(({
  alerts, onAddAlert, onDeleteAlert, rates,
}) => {
  const [selectedCurrency, setSelectedCurrency] = useState<string>('bcvUsd');
  const [condition, setCondition] = useState<PriceAlert['condition']>('greater');
  const [targetValue, setTargetValue] = useState<string>('');
  const [permission, setPermission] = useState(getNotificationPermission);
  const [requestingPermission, setRequestingPermission] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const valueInputRef = useRef<HTMLInputElement>(null);

  const currency = currencyOptions.find(option => option.id === selectedCurrency) ?? currencyOptions[0];
  const rate = rates.find(item => item.id === currency.id);
  const value = Number(targetValue);
  const validTarget = Number.isFinite(value) && value > 0 && value === Number(value.toFixed(2));

  const handleSubmitAlert = (event: React.FormEvent) => {
    event.preventDefault();
    if (!validTarget) {
      setValidationError('Introduce un valor mayor que cero con hasta dos decimales.');
      valueInputRef.current?.focus();
      return;
    }
    if (alerts.some(alert => alert.currencyId === currency.id && alert.condition === condition && alert.targetValue === value)) {
      setValidationError('Ya tienes una alerta con este umbral y condición.');
      valueInputRef.current?.focus();
      return;
    }
    onAddAlert(currency.id, currency.name, condition, value);
    setTargetValue('');
    setValidationError(null);
    valueInputRef.current?.focus();
  };

  const enableNotifications = async () => {
    setRequestingPermission(true);
    setPermission(await requestNotificationPermission());
    setRequestingPermission(false);
  };

  return (
    <motion.div id="alerts-tab" className="space-y-6" variants={containerVariants} initial="hidden" animate="visible">
      <motion.header className="space-y-2" variants={itemVariants}>
        <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-on-surface [overflow-wrap:anywhere]">Alertas de precio</h2>
        <p className="text-sm leading-relaxed text-on-surface-variant">
          Venrate comprueba tus alertas con la app abierta, al recibir una tasa consultada que cruza el umbral.
        </p>
      </motion.header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
        <motion.div variants={itemVariants} className="min-w-0 lg:col-span-7 glass-card rounded-3xl p-3 sm:p-6 lg:p-6">
            <div className="flex flex-wrap items-center gap-2 mb-4 sm:mb-6">
              <motion.div whileHover={{ scale: 1.05, rotate: 5 }}
                className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-secondary/10 flex items-center justify-center border border-secondary/20">
                <Bell className="text-secondary w-5 h-5" />
              </motion.div>
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold text-on-surface">Nueva Alerta de Precio</h3>
                <p className="font-sans text-[11px] text-on-surface-variant">Fija avisos según rangos específicos</p>
              </div>
            </div>

            <form noValidate onSubmit={handleSubmitAlert} className="space-y-4 sm:space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-1.5">
                  <label htmlFor="alert-currency" className="block font-mono text-[10px] uppercase font-bold text-on-surface-variant tracking-wider ml-2">Divisa</label>
                  <div className="relative">
                    <select
                      id="alert-currency"
                      value={selectedCurrency}
                      onChange={event => { setSelectedCurrency(event.target.value); setValidationError(null); }}
                      className="min-w-0 w-full bg-white/[0.02] border border-white/[0.06] rounded-2xl touch-min pl-3 pr-9 py-3 text-sm text-on-surface appearance-none focus:border-primary/30 cursor-pointer"
                    >
                      {currencyOptions.map(opt => (<option key={opt.id} value={opt.id} className="bg-surface-bright">{opt.name}</option>))}
                    </select>
                    <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none text-on-surface-variant" />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="alert-condition" className="block font-mono text-[10px] uppercase font-bold text-on-surface-variant tracking-wider ml-2">Condición</label>
                  <div className="relative">
                    <select
                      id="alert-condition"
                      value={condition}
                      onChange={event => { setCondition(event.target.value as PriceAlert['condition']); setValidationError(null); }}
                      className="min-w-0 w-full bg-white/[0.02] border border-white/[0.06] rounded-2xl touch-min pl-3 pr-9 py-3 text-sm text-on-surface appearance-none focus:border-primary/30 cursor-pointer"
                    >
                      <option value="greater">Es mayor que (&gt;)</option>
                      <option value="less">Es menor que (&lt;)</option>
                      <option value="equal">Igual a (=)</option>
                    </select>
                    <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none text-on-surface-variant" />
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="alert-target" className="block font-mono text-[10px] uppercase font-bold text-on-surface-variant tracking-wider ml-2">Valor Objetivo (VES)</label>
                <div className="relative flex items-center">
                  <input
                    id="alert-target"
                    ref={valueInputRef}
                    type="number" inputMode="decimal" min="0.01" step="0.01" value={targetValue}
                    onChange={event => { setTargetValue(event.target.value); setValidationError(null); }}
                    aria-invalid={!!validationError}
                    aria-describedby={validationError ? "alert-target-error" : undefined}
                    placeholder="Ej: 700.00"
                    required
                    className={`min-w-0 w-full bg-white/[0.02] border rounded-2xl px-5 py-3 sm:py-3.5 text-sm text-on-surface focus:border-primary/30 transition-colors ${
                      validationError ? 'border-tertiary/50' : 'border-white/[0.06]'
                    }`}
                  />
                </div>
                {validationError && (
                  <motion.p
                    id="alert-target-error"
                    role="alert"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex items-center gap-1.5 font-sans text-[11px] text-tertiary ml-2"
                  >
                    <AlertTriangle className="w-3 h-3" />
                    {validationError}
                  </motion.p>
                )}
              </div>

              <div className="space-y-1 rounded-xl border border-outline-variant/50 bg-surface-container-low px-3 py-2 text-sm [overflow-wrap:anywhere]">
                {rate && <p className="text-on-surface-variant">{rate.lastUpdated} · {formatRate.format(rate.rate)} VES</p>}
                <p>{validTarget
                  ? `${currency.name} · ${conditions[condition]} ${formatRate.format(value)} VES`
                  : 'Elige una condición y escribe el umbral en bolívares.'}</p>
              </div>
              <motion.button
                type="submit"
                whileTap={{ scale: 0.98 }}
                className="touch-min flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 font-semibold text-on-primary active:opacity-80"
              >
                <Plus aria-hidden="true" className="h-5 w-5 shrink-0" /> Crear alerta
              </motion.button>
            </form>
        </motion.div>

        <div className="min-w-0 lg:col-span-5 space-y-4 sm:space-y-6">
          <motion.div variants={itemVariants} className="glass-card rounded-3xl p-3 sm:p-6 lg:p-6">
            <h3 className="font-display text-base sm:text-lg font-bold text-on-surface mb-4 sm:mb-5">Alertas activas ({alerts.length})</h3>
            <div className="space-y-3">
              {alerts.length === 0 ? (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="py-6 text-on-surface-variant text-sm">
                  No tienes alertas activas en este momento.
                </motion.div>
              ) : (
                <AnimatePresence mode="popLayout">
                  {alerts.map((alert) => {
                    return (
                      <motion.div
                        key={alert.id}
                        layout
                        initial={{ opacity: 0, y: 12, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, x: -30, scale: 0.94 }}
                        transition={{ type: 'spring', stiffness: 300, damping: 22 }}
                        whileHover={{ scale: 1.01 }}
                        className="flex flex-wrap items-center justify-between gap-2 p-3 sm:p-5 rounded-2xl bg-white/[0.02] border border-white/[0.04] hover:bg-white/[0.04] transition-colors group"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <motion.div whileHover={{ scale: 1.1 }}
                            className={`w-9 h-9 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center ${
                              alert.condition === 'greater' ? 'bg-secondary/10 text-secondary' : 'bg-primary/10 text-primary'
                            }`}>
                            {alert.condition === 'greater' ? <TrendingUp className="w-5 h-5" /> : <Landmark className="w-5 h-5" />}
                          </motion.div>
                          <div>
                            <p className="font-sans text-sm font-semibold text-on-surface">
                              {alert.currencyName}
                            </p>
                            <p className="font-mono text-[10px] text-on-surface-variant">{conditions[alert.condition]} {formatRate.format(alert.targetValue)} VES</p>
                          </div>
                        </div>
                        <motion.button
                          whileHover={{ scale: 1.1, backgroundColor: 'rgba(251,113,133,0.1)' }}
                          whileTap={{ scale: 0.9 }}
                          onClick={() => onDeleteAlert(alert.id)}
                          aria-label={`Eliminar alerta de ${alert.currencyName}`}
                          className="touch-min text-on-surface-variant hover:text-tertiary transition-all p-2 rounded-xl cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </motion.button>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              )}
            </div>
          </motion.div>

          <motion.aside variants={itemVariants} className="min-w-0 rounded-3xl border border-outline-variant/50 bg-surface-container-low p-3 sm:p-6 lg:p-6 space-y-3">
            <h3 className="font-display text-base sm:text-lg font-bold text-on-surface">Notificaciones del dispositivo</h3>
            <p role="status" className="text-sm text-on-surface-variant">
              {permission === 'granted' && 'Permiso concedido. Venrate puede mostrar avisos del sistema mientras la app comprueba tus alertas.'}
              {permission === 'denied' && 'Permiso bloqueado. Puedes habilitarlo desde los permisos del sitio en el navegador.'}
              {permission === 'unsupported' && 'Este navegador no admite notificaciones del sistema.'}
              {permission === 'default' && 'Activa el permiso para recibir avisos del sistema.'}
            </p>
            {permission !== 'granted' && <p className="text-sm text-on-surface-variant">Tus alertas también muestran un aviso dentro de Venrate.</p>}
            {permission === 'default' && (
              <button
                type="button"
                onClick={enableNotifications}
                disabled={requestingPermission}
                className="touch-min rounded-xl border border-primary/40 px-3 py-2 text-sm font-semibold text-primary active:bg-primary/10 disabled:opacity-60"
              >
                {requestingPermission ? 'Esperando permiso…' : 'Activar notificaciones'}
              </button>
            )}
          </motion.aside>
        </div>
      </div>
    </motion.div>
  );
});
