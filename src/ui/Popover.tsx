import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

type Align = 'start' | 'end' | 'center';
type Side = 'bottom' | 'top' | 'right';

export interface PopoverProps {
  open: boolean;
  onClose: () => void;
  anchor: React.RefObject<HTMLElement | null>;
  align?: Align;
  side?: Side;
  offset?: number;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
  /** Keep the popover open when clicking outside (for drafts that must not be lost). */
  persistent?: boolean;
  label?: string;
}

/**
 * The single floating-layer implementation. Renders into document.body so it always
 * layers above page content, fits the viewport, and dismisses on Escape and outside click.
 */
export function Popover({ open, onClose, anchor, align = 'start', side = 'bottom', offset = 8, className = '', style, children, persistent, label }: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; maxHeight: number } | null>(null);

  const place = useCallback(() => {
    const a = anchor.current; const el = ref.current;
    if (!a || !el) return;
    const r = a.getBoundingClientRect();
    const w = el.offsetWidth; const h = el.offsetHeight;
    const vw = window.innerWidth; const vh = window.innerHeight; const m = 8;
    let top: number; let left: number;
    if (side === 'right') { left = r.right + offset; top = r.top; }
    else {
      left = align === 'start' ? r.left : align === 'end' ? r.right - w : r.left + r.width / 2 - w / 2;
      const below = r.bottom + offset; const above = r.top - offset - h;
      top = side === 'top' ? (above >= m ? above : below) : (below + h <= vh - m || above < m ? below : above);
    }
    left = Math.max(m, Math.min(left, vw - w - m));
    top = Math.max(m, Math.min(top, vh - Math.min(h, vh - 2 * m) - m));
    const maxHeight = vh - top - m;
    setPos(previous => previous && previous.top === top && previous.left === left && previous.maxHeight === maxHeight ? previous : { top, left, maxHeight });
  }, [anchor, align, side, offset]);

  useLayoutEffect(() => { if (open) place(); else setPos(null); }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchor.current?.contains(t)) return;
      if ((t as Element).closest?.('[data-popover-layer]')) return;
      if (!persistent) onClose();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    const onMove = () => place();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    const ro = new ResizeObserver(onMove); if (ref.current) ro.observe(ref.current); if (anchor.current) ro.observe(anchor.current);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); window.removeEventListener('resize', onMove); window.removeEventListener('scroll', onMove, true); ro.disconnect(); };
  }, [open, onClose, anchor, place, persistent]);

  if (!open) return null;
  return createPortal(
    <div
      ref={ref}
      data-popover-layer
      role="dialog"
      aria-label={label}
      className={`float fixed ${className}`}
      style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, maxHeight: pos?.maxHeight, maxWidth: "calc(100vw - 16px)", visibility: pos ? 'visible' : 'hidden', animation: 'r19-pop calc(140ms * var(--motion-factor,1)) var(--ease)', ...style }}
    >
      {children}
    </div>,
    document.body,
  );
}
