import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cx } from './cx';

export interface TabItem<T extends string> {
  id: T;
  label: ReactNode;
  count?: number;
}

/**
 * WAI-ARIA tabs (manual activation): arrow keys / Home / End move between
 * tabs. Render the active panel with {...tabPanelProps(baseId, value)}.
 */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  label,
  idBase,
}: {
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  /** Shared with tabPanelProps so tab and panel reference each other. */
  idBase: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(e: KeyboardEvent, index: number) {
    const last = items.length - 1;
    const next = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last }[
      e.key as 'ArrowRight'
    ];
    if (next === undefined) return;
    e.preventDefault();
    refs.current[next]?.focus();
    onChange(items[next]!.id);
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      className="flex gap-1 overflow-x-auto rounded-2xl bg-cream-200/70 p-1 [scrollbar-width:none] ring-1 ring-inset ring-cream-300/60"
    >
      {items.map((t, i) => {
        const selected = t.id === value;
        return (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            role="tab"
            type="button"
            id={`${idBase}-tab-${t.id}`}
            aria-selected={selected}
            aria-controls={`${idBase}-panel`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cx(
              'flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-base font-semibold transition-colors duration-150',
              selected ? 'bg-cream-50 text-forest-800 shadow-soft' : 'text-ink-700 hover:bg-cream-50/60 hover:text-ink-900',
            )}
          >
            {t.label}
            {t.count !== undefined && (
              <span
                className={cx(
                  'min-w-7 rounded-full px-2 py-0.5 text-sm tabular-nums',
                  selected ? 'bg-forest-700 text-white' : 'bg-cream-300/80 text-ink-700',
                )}
              >
                {t.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export const tabPanelProps = (idBase: string, value: string) => ({
  role: 'tabpanel' as const,
  id: `${idBase}-panel`,
  'aria-labelledby': `${idBase}-tab-${value}`,
  tabIndex: 0,
});

export const useTabsId = () => useId().replace(/:/g, '');
