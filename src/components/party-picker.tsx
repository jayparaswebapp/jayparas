'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

export interface PartyPickerOption {
  id: string;
  label: string;
}

const MAX_RESULTS = 50;

/**
 * Party search box: type part of the name or city, pick with a tap or
 * ↑ ↓ + Enter. Replaces the long party dropdown.
 */
export function PartyPicker({
  id,
  value,
  onChange,
  options,
  placeholder,
  autoFocus,
}: {
  id: string;
  value: string;
  onChange: (id: string) => void;
  options: PartyPickerOption[];
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const t = useTranslations('common.partyPicker');
  const selected = options.find((o) => o.id === value) ?? null;
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // Every typed word must appear somewhere in the label (name, firm or city).
  const results = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return options.slice(0, MAX_RESULTS);
    const out: PartyPickerOption[] = [];
    for (const o of options) {
      const l = o.label.toLowerCase();
      if (words.every((w) => l.includes(w))) {
        out.push(o);
        if (out.length >= MAX_RESULTS) break;
      }
    }
    return out;
  }, [query, options]);

  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  useEffect(() => {
    const el = listRef.current?.children[active] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  function pick(o: PartyPickerOption) {
    onChange(o.id);
    setQuery('');
    setOpen(false);
  }

  return (
    <div ref={wrapRef} className="relative">
      <div className="relative">
        <input
          id={id}
          ref={inputRef}
          type="text"
          autoComplete="off"
          autoFocus={autoFocus}
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          value={open ? query : (selected?.label ?? '')}
          placeholder={selected ? selected.label : (placeholder ?? t('placeholder'))}
          onFocus={() => {
            setQuery('');
            setOpen(true);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setOpen(true);
              setActive((a) => Math.min(a + 1, results.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === 'Enter') {
              if (open && results[active]) {
                e.preventDefault();
                pick(results[active]!);
              }
            } else if (e.key === 'Escape') {
              setOpen(false);
              inputRef.current?.blur();
            }
          }}
          className={`input-base pr-9 ${selected && !open ? 'font-medium' : ''}`}
        />
        {selected && !open ? (
          <button
            type="button"
            onClick={() => {
              onChange('');
              setQuery('');
              setOpen(true);
              inputRef.current?.focus();
            }}
            className="absolute right-2 top-1/2 -translate-y-1/2 px-1 text-lg leading-none text-neutral-400 hover:text-red-600"
            aria-label={t('clear')}
          >
            ×
          </button>
        ) : null}
      </div>
      {open ? (
        <ul
          id={`${id}-list`}
          ref={listRef}
          role="listbox"
          className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-neutral-300 bg-white py-1 shadow-lg"
        >
          {results.length === 0 ? (
            <li className="px-3 py-2 text-sm text-neutral-500">{t('noMatch')}</li>
          ) : (
            results.map((o, i) => (
              <li
                key={o.id}
                role="option"
                aria-selected={o.id === value}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(o);
                }}
                onMouseEnter={() => setActive(i)}
                className={`cursor-pointer px-3 py-2 text-sm ${i === active ? 'bg-brand-50 text-brand-900' : 'text-neutral-900'} ${o.id === value ? 'font-semibold' : ''}`}
              >
                {o.label}
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
