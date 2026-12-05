import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { gsap, motionAllowed } from '../../lib/motion';
import { cx } from './cx';
import { Field } from './Field';

/**
 * Drum ("cylinder") number picker, like the time pickers on phones.
 *
 * - Flick or scroll the drum; it settles on the number in the middle band.
 * - Click a number above/below the middle to roll it into the middle.
 * - Tap the middle number to type a value directly (handy for 120).
 * - Keyboard: ↑/↓ ±1, Page Up/Down ±10, Home/End min/max, Enter to type.
 * - Screen readers get a standard spinbutton (aria-valuenow etc.).
 * - Only the rows near the middle are rendered, so 500 values × 20 item rows
 *   stays light; the drum is a plain scroll container underneath.
 * - Honours prefers-reduced-motion (no smooth scrolling).
 */
const ROW = 40; // px of scrolling per number (and the height of the middle band)
const VISIBLE = 3; // rows' worth of height shown (odd: one in the middle); compact, close to a text field
const PAD = (VISIBLE - 1) / 2; // empty rows above the first / below the last value
const HEIGHT = ROW * VISIBLE;
const STEP_DEG = 28; // each number sits this far round the drum from the next (tighter curve for 3 rows)
const STEP_RAD = (STEP_DEG * Math.PI) / 180;
/** Drum radius so neighbouring numbers are ROW apart where they meet the middle. */
const RADIUS = ROW / (2 * Math.sin(STEP_RAD / 2));

export interface WheelPickerProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max: number;
  required?: boolean;
  error?: string;
  hint?: string;
  /** Accessible name if the visible label is shared, e.g. "How many of item 2". */
  ariaLabel?: string;
  className?: string;
}

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function WheelPicker({ label, value, onChange, min = 1, max, required, error, hint, ariaLabel, className }: WheelPickerProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const settleTimer = useRef<number | undefined>(undefined);
  const [scrollTop, setScrollTop] = useState(0);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState('');
  const clamp = useCallback((n: number) => Math.min(max, Math.max(min, Math.round(n))), [min, max]);
  const safe = Number.isFinite(value) ? clamp(value) : min;
  const count = max - min + 1;

  const topFor = useCallback((n: number) => (n - min) * ROW, [min]);
  // The value we are moving to. Key repeats build on it, not on the last
  // rendered value, so holding ↓ never skips or repeats a step.
  const target = useRef(safe);
  // While a programmatic scroll animates, the snap logic must not report
  // the in-between positions.
  const animatingUntil = useRef(0);
  const band = useRef<HTMLDivElement>(null);
  const firstValue = useRef(true);

  // The middle band gives a small springy "click" each time the value changes.
  useEffect(() => {
    if (firstValue.current) {
      firstValue.current = false;
      return;
    }
    if (!band.current || !motionAllowed()) return;
    gsap.fromTo(band.current, { scaleX: 1.06, scaleY: 1.15 }, { scaleX: 1, scaleY: 1, duration: 0.45, ease: 'back.out(3)' });
  }, [safe]);

  // Keep the drum on the current value when it changes from outside.
  useLayoutEffect(() => {
    target.current = safe;
    const el = scroller.current;
    if (!el || Date.now() < animatingUntil.current) return;
    const top = topFor(safe);
    if (Math.abs(el.scrollTop - top) > ROW / 2) {
      el.scrollTop = top;
      setScrollTop(top);
    }
  }, [safe, topFor]);

  const goTo = useCallback(
    (n: number, smooth = true) => {
      const v = clamp(n);
      const animate = smooth && !reducedMotion();
      target.current = v;
      animatingUntil.current = animate ? Date.now() + 500 : 0;
      scroller.current?.scrollTo({ top: topFor(v), behavior: animate ? 'smooth' : 'auto' });
      if (v !== safe) onChange(v);
    },
    [clamp, topFor, safe, onChange],
  );

  // After scrolling stops: snap to the nearest row and report the value.
  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    setScrollTop(el.scrollTop);
    window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(() => {
      // Our own animation still running towards target.current: not a user scroll.
      if (Date.now() < animatingUntil.current && Math.abs(el.scrollTop - topFor(target.current)) > 1) return;
      const n = clamp(min + el.scrollTop / ROW);
      target.current = n;
      if (Math.abs(el.scrollTop - topFor(n)) > 1) el.scrollTo({ top: topFor(n), behavior: reducedMotion() ? 'auto' : 'smooth' });
      if (n !== safe) onChange(n);
    }, 90);
  };
  useEffect(() => () => window.clearTimeout(settleTimer.current), []);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, PageUp: -10, PageDown: 10 };
    if (e.key in moves) goTo(target.current + moves[e.key]!);
    else if (e.key === 'Home') goTo(min);
    else if (e.key === 'End') goTo(max);
    else if (e.key === 'Enter' || /^\d$/.test(e.key)) {
      setDraft(/^\d$/.test(e.key) ? e.key : String(safe));
      setTyping(true);
    } else return;
    e.preventDefault();
  };

  const commitDraft = () => {
    setTyping(false);
    const n = Number(draft);
    if (draft.trim() && Number.isFinite(n)) goTo(n, false);
    requestAnimationFrame(() => scroller.current?.focus());
  };

  /*
   * Drawing: the scroll container is an invisible, native scroll area (so
   * flicks, wheels and trackpads behave normally). The numbers are drawn on a
   * layer above it, placed on a circle: a number `o` rows from the middle sits
   * at angle o·STEP on the drum, at height RADIUS·sin(angle), turned by the same
   * angle, and fades as it rolls away. Only rows on the front of the drum exist.
   */
  const centre = scrollTop / ROW; // fractional index of the value in the middle
  const rows: ReactNode[] = [];
  for (let i = Math.max(0, Math.ceil(centre - 4)); i <= Math.min(count - 1, Math.floor(centre + 4)); i++) {
    const offset = i - centre;
    const angle = offset * STEP_RAD;
    if (Math.abs(angle) >= Math.PI / 2) continue;
    const middle = Math.abs(offset) < 0.5;
    rows.push(
      <div
        key={i}
        className={cx(
          'absolute inset-x-0 flex items-center justify-center tabular-nums',
          middle ? 'text-xl font-bold text-white' : 'text-base font-semibold text-ink-500',
        )}
        style={{
          top: HEIGHT / 2 + RADIUS * Math.sin(angle) - ROW / 2,
          height: ROW,
          transform: `rotateX(${(-angle * 180) / Math.PI}deg)`,
          opacity: Math.max(0.1, Math.cos(angle) ** 2),
        }}
      >
        {min + i}
      </div>,
    );
  }

  /** Click on the drum: the middle number opens typing; others roll to the middle. */
  const onDrumClick = (e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const dy = e.clientY - rect.top - HEIGHT / 2;
    if (Math.abs(dy) < ROW / 2) {
      setDraft(String(safe));
      setTyping(true);
      return;
    }
    const angle = Math.asin(Math.max(-1, Math.min(1, dy / RADIUS)));
    const steps = Math.round(angle / STEP_RAD);
    if (steps) goTo(target.current + steps);
  };

  return (
    <Field label={label} required={required} error={error} hint={hint} className={className}>
      {({ id, describedBy, invalid }) => (
        <div
          className={cx(
            'relative select-none overflow-hidden rounded-xl border bg-gradient-to-b from-mist-200 via-mist-100 to-mist-200',
            invalid ? 'border-danger-600' : 'border-transparent',
            'focus-within:ring-4',
            invalid ? 'focus-within:ring-danger-600/15' : 'focus-within:border-brand-600 focus-within:ring-brand-600/15',
          )}
          style={{ height: HEIGHT }}
        >
          {/* Middle band: the selected number. */}
          <div
            ref={band}
            aria-hidden
            className="pointer-events-none absolute inset-x-1.5 rounded-lg bg-gradient-to-r from-brand-600 to-indigo-600 shadow-glow"
            style={{ top: PAD * ROW, height: ROW }}
          />

          {/* The drum's numbers (drawn, not scrolled). */}
          <div aria-hidden className="pointer-events-none absolute inset-0" style={{ perspective: 500, transformStyle: 'preserve-3d' }}>
            {rows}
          </div>

          <div
            id={id}
            ref={scroller}
            role="spinbutton"
            tabIndex={0}
            aria-label={ariaLabel ?? label}
            aria-valuemin={min}
            aria-valuemax={max}
            aria-valuenow={safe}
            aria-required={required || undefined}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            onScroll={onScroll}
            onKeyDown={onKeyDown}
            onClick={onDrumClick}
            className="relative h-full cursor-ns-resize overflow-y-auto overscroll-contain outline-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <div style={{ height: (count - 1) * ROW + HEIGHT }} />
          </div>

          {/* Tap the middle number (or press Enter / a digit) to type one. */}
          {typing ? (
            <input
              autoFocus
              inputMode="numeric"
              aria-label={`Type ${ariaLabel ?? label}`}
              value={draft}
              onChange={(e) => setDraft(e.target.value.replace(/\D/g, '').slice(0, String(max).length))}
              onBlur={commitDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitDraft();
                if (e.key === 'Escape') {
                  setTyping(false);
                  scroller.current?.focus();
                }
              }}
              className="absolute inset-x-2 z-10 rounded-lg border border-brand-600 bg-white text-center text-xl font-bold text-brand-900 tabular-nums outline-none"
              style={{ top: PAD * ROW, height: ROW }}
            />
          ) : null}

          {/* Fade the top and bottom of the cylinder. */}
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-5 bg-gradient-to-b from-mist-300/80 to-transparent" />
          <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-mist-300/80 to-transparent" />
        </div>
      )}
    </Field>
  );
}
