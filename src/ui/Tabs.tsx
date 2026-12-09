import React from 'react';

export interface TabItem<T extends string> { id: T; label: string; count?: number; icon?: React.ReactNode }

/** Shared text tabs with optional underline for navigating views. */
export function Tabs<T extends string>({ items, value, onChange, label, className = '', appearance = 'underline' }: { items: TabItem<T>[]; value: T; onChange: (id: T) => void; label: string; className?: string; appearance?: 'underline' | 'plain' }) {
  return (
    <div role="tablist" aria-label={label} className={`tabs ${className}`} data-appearance={appearance}>
      {items.map(t => (
        <button key={t.id} type="button" role="tab" aria-selected={value === t.id} className="tab" onClick={() => onChange(t.id)}>
          {t.icon}{t.label}{t.count !== undefined && <span className="count">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Segmented switch for exclusive display modes. */
export function Segmented<T extends string>({ items, value, onChange, label, iconsOnly = false }: { items: TabItem<T>[]; value: T; onChange: (id: T) => void; label: string; iconsOnly?: boolean }) {
  return (
    <div className="segmented" data-icons={iconsOnly || undefined} role="group" aria-label={label}>
      {items.map(t => <button key={t.id} type="button" aria-pressed={value === t.id} onClick={() => onChange(t.id)} title={t.label} aria-label={t.label}>{t.icon}{(!iconsOnly || !t.icon) && t.label}</button>)}
    </div>
  );
}
