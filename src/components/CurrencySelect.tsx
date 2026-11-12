import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Check } from 'lucide-react';

export interface CurrencySelectOption {
  id: string;
  name: string;
  code: string;
}

interface CurrencySelectProps {
  value: string;
  label: string;
  onChange: (value: string) => void;
  currencies: CurrencySelectOption[];
  excludeId?: string;
  accent?: 'default' | 'secondary';
}

const CURRENCY_ICONS: Record<string, { emoji: string; isUsdt?: boolean }> = {
  VES: { emoji: '🇻🇪' },
  USD_B: { emoji: '🇺🇸' },
  EUR: { emoji: '🇪🇺' },
  USDT: { emoji: '₮', isUsdt: true },
};

const CurrencyIcon: React.FC<{ id: string }> = ({ id }) => {
  const icon = CURRENCY_ICONS[id];
  if (!icon) return <span className="w-5 h-5" />;
  if (icon.isUsdt) {
    return (
      <span className="w-5 h-5 rounded-full bg-[#26A17B]/15 text-[#26A17B] text-[10px] font-bold flex items-center justify-center border border-[#26A17B]/20 shrink-0">
        ₮
      </span>
    );
  }
  return <span className="text-base leading-none shrink-0">{icon.emoji}</span>;
};

/**
 * Lightweight currency dropdown.
 *
 * Replaces the previous @headlessui/react <Listbox>, which pulled in
 * @floating-ui + react-aria + react-stately (~396 kB raw / ~110 kB gzip)
 * for a 4-option menu. This version keeps the same look & feel
 * (emoji flags, check mark, right-aligned panel, mobile code-only label)
 * with zero runtime dependencies.
 */
export const CurrencySelect: React.FC<CurrencySelectProps> = ({
  value,
  label,
  onChange,
  currencies,
  excludeId,
  accent = 'default',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  const options = currencies.filter(c => c.id !== excludeId);
  const selected = options.find(c => c.id === value) || options[0];
  const selectedIndex = options.findIndex(c => c.id === selected?.id);

  const close = useCallback(() => {
    setIsOpen(false);
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
  }, [selectedIndex]);

  // Close on outside click / focus leaving the widget.
  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isOpen, close]);

  const commit = useCallback((id: string) => {
    onChange(id);
    setIsOpen(false);
  }, [onChange]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
        setIsOpen(true);
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex(i => (i + 1) % options.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(i => (i - 1 + options.length) % options.length);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const opt = options[activeIndex];
      if (opt) commit(opt.id);
    } else if (e.key === 'Tab') {
      close();
    }
  };

  return (
    <div ref={rootRef} className="relative" onKeyDown={handleKeyDown}>
      <button
        type="button"
        role="combobox"
        aria-label={`${label}: ${selected?.name ?? ""}`}
        aria-activedescendant={isOpen ? `${listboxId}-${activeIndex}` : undefined}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        onClick={() => (isOpen ? close() : (setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0), setIsOpen(true)))}
        className={`flex items-center gap-2 bg-white/[0.03] border border-white/[0.06] rounded-xl px-3 py-2 text-xs font-semibold touch-min cursor-pointer hover:border-primary/30 transition-all ${
          accent === 'secondary' ? 'text-secondary' : 'text-on-surface'
        }`}
      >
        {selected && <CurrencyIcon id={selected.id} />}
        <span className="sm:hidden whitespace-nowrap font-bold">{selected?.code}</span>
        <span className="hidden sm:inline whitespace-nowrap">{selected?.name}</span>
        <ChevronDown className={`w-3.5 h-3.5 text-slate-500 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={label}
          tabIndex={-1}
          className="absolute z-30 right-0 mt-2 w-full min-w-[180px] max-w-[80vw] bg-surface-bright/95 backdrop-blur-xl border border-white/[0.08] rounded-xl py-1.5 shadow-2xl overflow-hidden origin-top animate-[cs-in_0.15s_ease-out]"
        >
          {options.map((opt, idx) => {
            const isSelected = opt.id === selected?.id;
            const isActive = idx === activeIndex;
            return (
              <li
                key={opt.id}
                id={`${listboxId}-${idx}`}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => commit(opt.id)}
                className={`flex items-center gap-2.5 px-3 py-2.5 text-xs cursor-pointer transition-colors ${
                  isActive ? 'bg-primary/10 text-primary' : 'text-on-surface'
                }`}
              >
                <CurrencyIcon id={opt.id} />
                <span className="flex-1 whitespace-nowrap">{opt.name}</span>
                {isSelected && <Check className="w-3.5 h-3.5 text-primary" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
