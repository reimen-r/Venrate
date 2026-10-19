import { useEffect, useMemo } from 'react';
import { motion, useMotionValue, useTransform, animate } from 'motion/react';

interface AnimatedNumberProps {
  value: number;
  className?: string;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  duration?: number;
}

// `Number.prototype.toLocaleString` with options builds a *new* Intl.NumberFormat
// on every call. This runs on every animation frame, so the formatters are cached
// per precision instead of being rebuilt ~60x/second.
const numberFormatCache = new Map<number, Intl.NumberFormat>();

const getNumberFormat = (decimals: number): Intl.NumberFormat => {
  let format = numberFormatCache.get(decimals);
  if (!format) {
    format = new Intl.NumberFormat('es-VE', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    numberFormatCache.set(decimals, format);
  }
  return format;
};

export function AnimatedNumber({
  value,
  className = '',
  decimals = 2,
  prefix = '',
  suffix = '',
  duration = 0.8,
}: AnimatedNumberProps) {
  const mv = useMotionValue(0);
  const format = useMemo(() => getNumberFormat(decimals), [decimals]);

  const display = useTransform(mv, (v) => prefix + format.format(v) + suffix);

  useEffect(() => {
    // Snap (no spring) on negligible deltas to avoid useless animation churn.
    if (Math.abs(value - mv.get()) < 0.01) {
      mv.jump(value);
      return;
    }
    // A single spring animation. The previous implementation stacked a 0.8s tween
    // *on top of* a slow spring follower, so the number kept creeping long after
    // the tween finished — it now settles in one predictable pass.
    // NOTE: `animate()`'s public API takes `duration` in SECONDS (the same unit
    // as `transition={{ duration }}`); the generator converts it internally.
    const controls = animate(mv, value, {
      type: 'spring',
      duration,
      bounce: 0.12,
    });
    return () => controls.stop();
  }, [value, mv, duration]);

  return <motion.span className={className}>{display}</motion.span>;
}
