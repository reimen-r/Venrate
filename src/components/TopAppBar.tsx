import React, { useEffect, useState } from 'react';
import { Share2, RefreshCw } from 'lucide-react';
import { motion } from 'motion/react';

interface TopAppBarProps {
  onShare: () => void;
  isFetching: boolean;
  onRefresh: () => void;
  lastFetched: Date | null;
  /** True when the API could not reach any upstream and answered with estimates. */
  isEstimated?: boolean;
  isSaved: boolean;
}

// Hoisted: `toLocaleTimeString` builds a new Intl.DateTimeFormat on every call,
// and this ran on every render of the app bar.
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const timeFormatShort = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

export const TopAppBar: React.FC<TopAppBarProps> = React.memo(({ onShare, isFetching, onRefresh, lastFetched, isEstimated = false, isSaved }) => {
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
      <div className="flex justify-between items-center px-3 sm:px-5 min-h-16 w-full max-w-7xl mx-auto">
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

        <div className="flex items-center gap-1.5">
          <motion.button
            id="btn-refresh-rates"
            onClick={onRefresh}
            disabled={isFetching}
            whileTap={{ scale: 0.9 }}
            className={`touch-min p-2.5 rounded-xl transition-colors cursor-pointer text-slate-400 hover:text-on-surface hover:bg-white/[0.06] disabled:opacity-50 ${
              isFetching ? '' : ''
            }`}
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
