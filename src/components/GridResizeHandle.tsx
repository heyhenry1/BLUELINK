import React, { useEffect, useRef } from 'react';

/** Column resize handle for every data grid. Bounded only by a usable minimum. */
export function GridResizeHandle({ label, width, onResize, min = 70 }: { label: string; width: number; onResize: (width: number) => void; min?: number }) {
  const cleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => cleanup.current?.(), []);
  return (
    <span role="separator" aria-label={`Resize ${label}`} aria-orientation="vertical" aria-valuemin={min} aria-valuenow={width} tabIndex={0} className="grid-resize-handle"
      onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); onResize(Math.max(min, width + (e.key === 'ArrowLeft' ? -10 : 10))); } }}
      onPointerDown={e => {
        e.preventDefault(); e.stopPropagation(); cleanup.current?.();
        const start = e.clientX;
        const cell = e.currentTarget.closest('th');
        const scale = cell && cell.offsetWidth ? cell.getBoundingClientRect().width / cell.offsetWidth : 1;
        const move = (ev: PointerEvent) => onResize(Math.max(min, width + (ev.clientX - start) / (scale || 1)));
        const stop = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', stop); window.removeEventListener('pointercancel', stop); cleanup.current = null; };
        cleanup.current = stop;
        window.addEventListener('pointermove', move); window.addEventListener('pointerup', stop); window.addEventListener('pointercancel', stop);
      }} />
  );
}
