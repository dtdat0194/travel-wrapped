import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Car, Plane, X } from 'lucide-react';
import type { Mode } from '../types.ts';
import { flagUrl } from '../data/flags.ts';
import { countryName } from '../data/places.ts';

export const ICON = { size: 18, strokeWidth: 1.75, 'aria-hidden': true } as const;

export function ModeIcon({ mode, size = 16 }: { mode: Mode; size?: number }) {
  const I = mode === 'flight' ? Plane : Car;
  return <I {...ICON} size={size} className={mode === 'flight' ? 'i-plane' : undefined} />;
}

export function Flag({ iso, large }: { iso: string; large?: boolean }) {
  if (!iso) return null;
  return <img className={large ? 'flag flag-l' : 'flag'} src={flagUrl(iso)} alt={countryName(iso)} title={countryName(iso)} loading="lazy" draggable={false} />;
}

const FOCUSABLE = 'button:not(:disabled),input:not(:disabled),select,textarea,a[href],[tabindex="0"]';

/** Anchored panel on desktop, bottom sheet on phones. Focus stays inside and returns to the anchor. */
export function Popover({ anchor, onClose, label, children, className = '', align = 'end' }: {
  anchor: RefObject<HTMLElement | null>; onClose: () => void; label: string; children: ReactNode; className?: string; align?: 'start' | 'end';
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; maxHeight: number }>();
  const close = useRef(onClose);
  close.current = onClose;

  const place = useCallback(() => {
    const a = anchor.current?.getBoundingClientRect();
    const el = ref.current;
    if (!a || !el) return;
    const w = el.offsetWidth;
    const h = el.scrollHeight;
    const gap = 6;
    const below = innerHeight - a.bottom - gap - 12;
    const above = a.top - gap - 12;
    const up = h > below && above > below;
    const maxHeight = Math.max(160, up ? above : below);
    const left = Math.min(Math.max(12, align === 'end' ? a.right - w : a.left), innerWidth - w - 12);
    setPos({ left, top: up ? a.top - gap - Math.min(h, maxHeight) : a.bottom + gap, maxHeight });
  }, [anchor, align]);

  useLayoutEffect(() => {
    place();
    const ro = new ResizeObserver(place);
    if (ref.current?.firstElementChild) ro.observe(ref.current.firstElementChild);
    addEventListener('resize', place);
    return () => { ro.disconnect(); removeEventListener('resize', place); };
  }, [place]);

  useEffect(() => {
    const trigger = anchor.current;
    const el = ref.current!;
    (el.querySelector<HTMLElement>('[data-autofocus]') ?? el).focus({ preventScroll: true });
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!el.contains(t) && !trigger?.contains(t)) close.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close.current(); }
      if (e.key !== 'Tab') return;
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (!items.length) return;
      const edge = e.shiftKey ? items[0] : items.at(-1)!;
      if (document.activeElement === edge || document.activeElement === el) {
        e.preventDefault();
        (e.shiftKey ? items.at(-1)! : items[0]).focus();
      }
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key, true);
      if (el.contains(document.activeElement) || document.activeElement === document.body) trigger?.focus({ preventScroll: true });
    };
  }, [anchor]);

  return createPortal(
    <>
      <div className="pop-scrim" />
      <div ref={ref} className={`pop ${className}`} role="dialog" aria-label={label} tabIndex={-1}
        style={pos ? { left: pos.left, top: pos.top, maxHeight: pos.maxHeight } : { opacity: 0 }}>
        <div className="pop-body">{children}</div>
      </div>
    </>,
    document.body,
  );
}

/** Native modal dialog: the browser handles the focus trap and the inert background. */
export function Dialog({ title, onClose, children, footer, className = '', locked = false }: {
  title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; className?: string; locked?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    const before = document.activeElement as HTMLElement | null;
    d.showModal();
    return () => { d.close(); before?.focus?.({ preventScroll: true }); };
  }, []);
  return createPortal(
    <dialog ref={ref} className={`dialog ${className}`} aria-labelledby="dialog-title"
      onCancel={(e) => { e.preventDefault(); if (!locked) onClose(); }}
      onPointerDown={(e) => { if (e.target === ref.current && !locked) onClose(); }}>
      <div className="dialog-in">
        <header>
          <h2 id="dialog-title">{title}</h2>
          {!locked && <button className="btn-icon" aria-label="Close" onClick={onClose}><X {...ICON} /></button>}
        </header>
        <div className="dialog-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </dialog>,
    document.body,
  );
}

export function Segmented<T extends string | number>({ label, value, options, onChange, className = '' }: {
  label: string; value: T | null; options: { value: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void; className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (e: React.KeyboardEvent) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    const i = (Math.max(0, options.findIndex((o) => o.value === value)) + d + options.length) % options.length;
    onChange(options[i].value);
    (ref.current?.children[i] as HTMLElement | undefined)?.focus();
  };
  return (
    <div ref={ref} className={`seg ${className}`} role="radiogroup" aria-label={label} onKeyDown={move}>
      {options.map((o, i) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} title={o.title} aria-label={o.title}
          tabIndex={o.value === value || (value === null && i === 0) ? 0 : -1} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="switch">
      <span>{label}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export function Slider({ label, value, min, max, step, onChange, show }: {
  label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; show?: string;
}) {
  return (
    <label className="slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} aria-valuetext={show}
        style={{ '--p': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))} />
      {show && <output>{show}</output>}
    </label>
  );
}

export function useMedia(query: string) {
  const [on, set] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const f = () => set(m.matches);
    f();
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [query]);
  return on;
}
