import React, { useRef, useState } from 'react';
import { Check, MoreHorizontal } from 'lucide-react';
import { Popover } from './Popover';

export interface MenuAction {
  label: string;
  icon?: React.ReactNode;
  onSelect?: () => void;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  checked?: boolean;
  /** Renders a hidden file input over the item. */
  file?: { accept?: string; multiple?: boolean; directory?: boolean; onFiles: (files: FileList) => void };
  keepOpen?: boolean;
}
export type MenuEntry = MenuAction | 'separator' | { section: string };

interface MenuProps {
  items: MenuEntry[];
  label: string;
  trigger?: (props: { ref: React.RefObject<HTMLButtonElement | null>; open: boolean; toggle: () => void }) => React.ReactNode;
  align?: 'start' | 'end';
  width?: number;
  icon?: React.ReactNode;
  className?: string;
}

/** Contextual menu for secondary actions. One implementation for every overflow and dropdown. */
export function Menu({ items, label, trigger, align = 'end', width = 240, icon, className = 'icon-btn' }: MenuProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const toggle = () => setOpen(o => !o);
  return (
    <>
      {trigger ? trigger({ ref, open, toggle }) : (
        <button ref={ref} type="button" className={className} aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} onClick={toggle}>
          {icon ?? <MoreHorizontal />}
        </button>
      )}
      <Popover open={open} onClose={() => setOpen(false)} anchor={ref} align={align} label={label} className="menu" style={{ width }}>
        <MenuList items={items} onDone={() => setOpen(false)} />
      </Popover>
    </>
  );
}

export function MenuList({ items, onDone }: { items: MenuEntry[]; onDone: () => void }) {
  return (
    <div role="menu">
      {items.map((item, i) => {
        if (item === 'separator') return <div key={`s${i}`} className="menu-sep" />;
        if ('section' in item) return <div key={`l${i}`} className="menu-label">{item.section}</div>;
        const content = (<>{item.checked !== undefined ? (item.checked ? <Check /> : <span style={{ width: 15 }} />) : item.icon}<span className="truncate">{item.label}</span>{item.hint && <span className="hint">{item.hint}</span>}</>);
        if (item.file) {
          const f = item.file;
          return (
            <label key={item.label} role="menuitem" className="menu-item file-item" aria-disabled={item.disabled}>
              {content}
              <input type="file" accept={f.accept} multiple={f.multiple} disabled={item.disabled} {...(f.directory ? { webkitdirectory: '', directory: '' } as Record<string, string> : {})} onChange={e => { if (e.target.files?.length) f.onFiles(e.target.files); e.target.value = ''; onDone(); }} />
            </label>
          );
        }
        return (
          <button key={item.label} type="button" role={item.checked !== undefined ? 'menuitemcheckbox' : 'menuitem'} aria-checked={item.checked} className="menu-item" data-danger={item.danger} disabled={item.disabled}
            onClick={() => { item.onSelect?.(); if (!item.keepOpen) onDone(); }}>
            {content}
          </button>
        );
      })}
    </div>
  );
}
