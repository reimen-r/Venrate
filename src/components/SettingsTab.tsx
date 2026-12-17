import React, { useState } from 'react';
import { Moon, Sun, Smartphone, Scale } from 'lucide-react';
import { motion } from 'motion/react';
import { ExchangeRate } from '../types';
import { requestNotificationPermission, getNotificationPermission, NotificationPermission } from '../lib/notifications';

interface SettingsTabProps {
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  isCompactView: boolean;
  onToggleCompactView: () => void;
  isEqualizedToBcv: boolean;
  onToggleEqualizedToBcv: () => void;
  rates: ExchangeRate[];
  onTriggerToast: (message: string, type: 'success' | 'info' | 'error') => void;
  onResetApp: () => void;
  widgetRateIds: string[];
  onToggleWidgetRate: (rateId: string) => void;
}

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.04 } },
};

const itemVariants = {
  hidden: { opacity: 0, y: 16, scale: 0.97 },
  visible: { opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 220, damping: 22, mass: 0.6 } },
};

export const SettingsTab = React.memo<SettingsTabProps>(({
  isDarkMode, onToggleDarkMode, isCompactView, onToggleCompactView,
  isEqualizedToBcv, onToggleEqualizedToBcv, rates, onTriggerToast, onResetApp,
  widgetRateIds, onToggleWidgetRate,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);
  const [requestingPermission, setRequestingPermission] = useState(false);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission>(getNotificationPermission);

  const handleNotificationRequest = async () => {
    setRequestingPermission(true);
    const perm = await requestNotificationPermission();
    setRequestingPermission(false);
    setNotifPerm(perm);
    if (perm === 'granted') onTriggerToast('Notificaciones nativas activadas', 'success');
    else if (perm === 'denied') onTriggerToast('Permiso de notificaciones denegado. Actívalo en la configuración del navegador.', 'error');
    else if (perm === 'unsupported') onTriggerToast('Tu navegador no soporta notificaciones nativas', 'error');
    else onTriggerToast('Permiso de notificaciones pendiente', 'info');
  };

  const settingsToggles = [
    { label: 'Modo oscuro', description: isDarkMode ? 'Tema oscuro activo' : 'Tema claro activo', icon: isDarkMode ? Moon : Sun, value: isDarkMode, onToggle: onToggleDarkMode },
    { label: 'Vista compacta', description: 'Reduce el espacio entre las secciones y tasas de Inicio.', icon: Smartphone, value: isCompactView, onToggle: onToggleCompactView },
    { label: 'Igualar USDT al BCV', description: 'Usa la tasa USD BCV para USDT en Inicio y el conversor.', icon: Scale, value: isEqualizedToBcv, onToggle: onToggleEqualizedToBcv },
  ];

  return (
    <motion.div id="settings-tab" className="space-y-5 sm:space-y-6" variants={containerVariants} initial="hidden" animate="visible">
      <motion.header variants={itemVariants}>
        <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-on-surface">Ajustes</h2>
      </motion.header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
        <motion.section variants={itemVariants} className="lg:col-span-7 space-y-3">
          <h3 className="font-display text-base sm:text-lg font-bold">Apariencia y conversión</h3>
          <div className="divide-y divide-outline-variant/40 rounded-2xl border border-outline-variant/50 bg-surface-container-low">
            {settingsToggles.map(item => (
              <motion.button
                key={item.label}
                type="button"
                role="switch"
                aria-checked={item.value}
                aria-label={item.label}
                whileTap={{ scale: 0.99 }}
                onClick={item.onToggle}
                className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl p-3 text-left active:bg-primary/10 sm:p-4"
              >
                <span className="flex min-w-0 flex-1 basis-44 items-start gap-2">
                  <item.icon aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    <span className="block font-semibold">{item.label}</span>
                    <span className="block text-sm text-on-surface-variant">{item.description}</span>
                  </span>
                </span>
                <span aria-hidden="true" className={`flex h-6 w-11 shrink-0 items-center rounded-full px-0.5 transition-colors ${item.value ? 'justify-end bg-primary' : 'bg-surface-container-highest'}`}>
                  <span className={`h-5 w-5 rounded-full ${item.value ? 'bg-on-primary' : 'bg-on-surface'}`} />
                </span>
              </motion.button>
            ))}
          </div>
        </motion.section>

        <motion.section variants={itemVariants} className="lg:col-span-5 space-y-3">
          <h3 className="font-display text-base sm:text-lg font-bold">Tasas de Inicio</h3>
          <div className="space-y-3 rounded-2xl border border-outline-variant/50 bg-surface-container-low p-3 sm:p-5">
            <p id="widgets-help" className="text-sm text-on-surface-variant">Los cambios se guardan al instante. Mantén al menos una tasa visible.</p>
            <div role="group" aria-label="Tasas de Inicio" aria-describedby="widgets-help" className="space-y-1">
              {rates.map(rate => {
                const checked = widgetRateIds.includes(rate.id);
                return (
                  <label key={rate.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2 py-1 active:bg-primary/10">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={checked && widgetRateIds.length === 1}
                      onChange={() => onToggleWidgetRate(rate.id)}
                      className="h-5 w-5 shrink-0 accent-primary"
                    />
                    <span className="min-w-0 text-sm [overflow-wrap:anywhere]">{rate.name} · {rate.code}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </motion.section>

        <motion.section variants={itemVariants} className="lg:col-span-7 space-y-3 rounded-2xl border border-outline-variant/50 bg-surface-container-low p-3 sm:p-5">
          <h3 className="font-display text-base sm:text-lg font-bold">Notificaciones del dispositivo</h3>
          <p role="status" className="text-sm text-on-surface-variant">
            {notifPerm === 'granted' && 'Permiso concedido. Venrate puede mostrar avisos del sistema mientras la app está abierta.'}
            {notifPerm === 'denied' && 'Permiso bloqueado. Puedes cambiarlo en los permisos del sitio en el navegador.'}
            {notifPerm === 'unsupported' && 'Este navegador no admite notificaciones del sistema.'}
            {notifPerm === 'default' && 'Activa el permiso para recibir avisos del sistema.'}
          </p>
          {notifPerm === 'default' && (
            <button type="button" onClick={handleNotificationRequest} disabled={requestingPermission}
              className="touch-min rounded-xl border border-primary/40 px-3 py-2 text-sm font-semibold text-primary active:bg-primary/10 disabled:opacity-60">
              {requestingPermission ? 'Esperando permiso…' : 'Activar notificaciones'}
            </button>
          )}
        </motion.section>

        <motion.section variants={itemVariants} className="lg:col-span-5 space-y-3 rounded-2xl border border-outline-variant/50 bg-surface-container-low p-3 sm:p-5">
          <h3 className="font-display text-base sm:text-lg font-bold">Alertas guardadas</h3>
          <p className="text-sm text-on-surface-variant">Restaurar las alertas iniciales reemplaza tus alertas de precio actuales.</p>
          {confirmReset ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" autoFocus onClick={() => setConfirmReset(false)}
                className="touch-min rounded-xl border border-outline-variant px-3 py-2 text-sm font-semibold">Cancelar</button>
              <button type="button" onClick={() => { onResetApp(); setConfirmReset(false); }}
                className="touch-min rounded-xl bg-tertiary px-3 py-2 text-sm font-semibold text-on-tertiary">Confirmar restauración</button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmReset(true)}
              className="touch-min rounded-xl border border-tertiary/40 px-3 py-2 text-sm font-semibold text-tertiary active:bg-tertiary/10">Restaurar alertas iniciales</button>
          )}
        </motion.section>
      </div>

      <motion.footer variants={itemVariants} className="text-center text-xs text-on-surface-variant">
        Venrate v4.2.0
      </motion.footer>
    </motion.div>
  );
});
