import React, { useEffect, useState } from 'react';
import { Share2, RefreshCw, LayoutDashboard, TrendingUp, Bell, Settings as SettingsIcon } from 'lucide-react';
import { motion } from 'motion/react';
import type { TabType } from './BottomNavBar';

interface TopAppBarProps {
  onShare: () => void;
  isFetching: boolean;
  onRefresh: () => void;
  lastFetched: Date | null;
  /** True when the API could not reach any upstream and answered with estimates. */
  isEstimated?: boolean;
  isSaved: boolean;
  activeTab: TabType;
  onChangeTab: (tab: TabType) => void;
  alertsCount?: number;
}

const DESKTOP_NAV_ITEMS: Array<{ id: TabType; label: string; icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }> }> = [
  { id: 'dashboard', label: 'Inicio', icon: LayoutDashboard },
  { id: 'history', label: 'Historial', icon: TrendingUp },
  { id: 'alerts', label: 'Alertas', icon: Bell },
  { id: 'settings', label: 'Ajustes', icon: SettingsIcon },
];

// Hoisted: `toLocaleTimeString` builds a new Intl.DateTimeFormat on every call,
// and this ran on every render of the app bar.
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const timeFormatShort = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

export const TopAppBar: React.FC<TopAppBarProps> = React.memo(({
  onShare, isFetching, onRefresh, lastFetched, isEstimated = false, isSaved,
  activeTab, onChangeTab, alertsCount = 0,
}) => {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    let frame = 0;
    const handleScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setScrolled(window.scrollY > 10);
      });
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  const formattedTime = lastFetched ? timeFormat.format(lastFetched) : '—';
  const formattedTimeShort = lastFetched ? timeFormatShort.format(lastFetched) : '—';

  const status = isEstimated ? 'ESTIMADO' : isSaved ? 'GUARDADAS' : lastFetched ? 'CONSULTA' : 'SIN DATOS';
  const compactStatus = isEstimated ? 'ESTIM.' : status;

  return (
    <motion.header
      id="top-app-bar"
      className={`fixed top-0 w-full z-50 transition-all duration-400 ${
        scrolled
          ? 'glass-strong border-b border-white/[0.04] shadow-[0_4px_24px_rgba(0,0,0,0.2)]'
          : 'bg-transparent border-transparent'
      } pt-safe`}
    >
      <div className="flex justify-between items-center gap-4 px-3 sm:px-5 min-h-16 w-full max-w-6xl mx-auto">
        <div className="flex min-w-0 items-center gap-2">
          <motion.div
            whileHover={{ scale: 1.05 }}
            className="w-10 h-10 shrink-0 rounded-xl flex items-center justify-center border border-primary/30 bg-gradient-to-br from-primary/10 to-secondary/10"
            style={{ boxShadow: '0 0 24px rgba(34,211,238,0.12)' }}
          >
            <svg viewBox="0 0 100 100" className="w-5 h-5" fill="none">
              <defs>
                <linearGradient id="vGradHeader" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#00D9FF" />
                  <stop offset="50%" stopColor="#8B5CF6" />
                  <stop offset="100%" stopColor="#FF00E5" />
                </linearGradient>
              </defs>
              <path d="M 28 22 L 50 65 L 72 22" stroke="url(#vGradHeader)" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </motion.div>
          <div>
            <h1 className="font-display text-lg font-bold tracking-tight text-on-surface">
              Venrate
            </h1>
            <div className="flex items-center gap-1.5">
              <span className="relative flex h-1.5 w-1.5 shrink-0">
                <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${isEstimated ? 'bg-warning' : 'bg-primary'} opacity-75`} />
                <span className={`relative inline-flex rounded-full h-1.5 w-1.5 ${isEstimated ? 'bg-warning' : 'bg-primary'}`} />
              </span>
              <span className={`hidden sm:inline font-mono text-[9px] uppercase tracking-widest font-semibold leading-none mt-px [overflow-wrap:anywhere] ${isEstimated ? 'text-warning' : 'text-primary'}`}>
                {status} · {formattedTime}
              </span>
              <span className={`sm:hidden font-mono text-[9px] uppercase tracking-widest font-semibold leading-none mt-px [overflow-wrap:anywhere] ${isEstimated ? 'text-warning' : 'text-primary'}`}>
                {compactStatus} · {formattedTimeShort}
              </span>
            </div>
          </div>
        </div>

        <nav aria-label="Secciones" className="hidden lg:flex items-center gap-1 glass rounded-2xl p-1">
          {DESKTOP_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const badge = item.id === 'alerts' && alertsCount > 0 ? alertsCount : undefined;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  isActive ? 'text-primary' : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {isActive && (
                  <motion.div
                    layoutId="desktop-nav-pill"
                    className="absolute inset-0 rounded-xl bg-gradient-to-br from-primary/15 to-secondary/10 border border-primary/20"
                    style={{ boxShadow: '0 0 18px rgba(34,211,238,0.1)' }}
                    transition={{ type: 'spring', stiffness: 380, damping: 28, mass: 0.8 }}
                  />
                )}
                <Icon aria-hidden={true} className={`relative z-10 w-4 h-4 ${isActive ? 'text-primary' : 'text-on-surface-variant'}`} />
                <span className="relative z-10 font-sans">{item.label}</span>
                {badge !== undefined && (
                  <span className="relative z-10 bg-tertiary text-on-tertiary font-mono text-[10px] font-bold min-w-[18px] h-[18px] rounded-full inline-flex items-center justify-center px-1">
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5">
          <motion.button
            id="btn-refresh-rates"
            onClick={onRefresh}
            disabled={isFetching}
            whileTap={{ scale: 0.9 }}
            className="touch-min p-2.5 rounded-xl transition-colors cursor-pointer text-slate-400 hover:text-on-surface hover:bg-white/[0.06] disabled:opacity-50"
            aria-label="Actualizar tasas de cambio"
          >
            <motion.div
              animate={isFetching ? { rotate: 360 } : { rotate: 0 }}
              transition={isFetching ? { repeat: Infinity, ease: 'linear', duration: 1.4 } : { type: 'spring', stiffness: 200, damping: 15 }}
            >
              <RefreshCw className={`w-5 h-5 ${isFetching ? 'text-primary' : ''}`} />
            </motion.div>
          </motion.button>

          <motion.button
            id="btn-share-app"
            onClick={onShare}
            whileTap={{ scale: 0.9 }}
            className="touch-min p-2.5 rounded-xl text-slate-400 hover:text-on-surface hover:bg-white/[0.06] transition-colors cursor-pointer"
            aria-label="Compartir"
          >
            <Share2 className="w-5 h-5" />
          </motion.button>
        </div>
      </div>
    </motion.header>
  );
});
