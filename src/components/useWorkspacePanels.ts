import { useCallback, useEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';

type PanelWidths = [number, number];
interface PanelOptions {
  storageKey: string;
  defaults: PanelWidths;
  minimums: PanelWidths;
  contentMinimum: number;
  directions: [1 | -1, 1 | -1];
}

function readWidths(key: string, defaults: PanelWidths): PanelWidths {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (Array.isArray(saved) && saved.length === 2 && saved.every(n => Number.isFinite(n) && n > 0)) return [Math.min(1000, Math.max(280, saved[0])), Math.min(1000, Math.max(320, saved[1]))];
  } catch { /* Storage may be unavailable in an offline browser. */ }
  return defaults;
}

export function useWorkspacePanels(options: PanelOptions) {
  const containerRef = useRef<HTMLElement>(null);
  const [widths, setWidths] = useState<PanelWidths>(() => readWidths(options.storageKey, options.defaults));
  const latest = useRef(widths);
  latest.current = widths;
  const config = useRef(options);
  config.current = options;
  const [dragging, setDragging] = useState<0 | 1 | null>(null);
  const drag = useRef<{ index: 0 | 1; x: number; width: number } | null>(null);
  const resize = useCallback((index: 0 | 1, requested: number) => {
    const element = containerRef.current;
    if (!element) return;
    const { minimums, contentMinimum } = config.current;
    const css = getComputedStyle(element);
    const padding = parseFloat(css.paddingLeft) + parseFloat(css.paddingRight);
    const splitters = Array.from(element.children).filter(child => child.classList.contains('splitter'));
    const gaps = splitters.reduce((total, child) => total + (child as HTMLElement).offsetWidth, 0);
    const available = element.clientWidth - padding - gaps;
    const other = latest.current[index === 0 ? 1 : 0];
    const upper = Math.max(minimums[index], Math.min(1000, Math.max(latest.current[index], available - other - contentMinimum)));
    const next = Math.round(Math.min(upper, Math.max(minimums[index], requested)));
    setWidths(prev => index === 0 ? [next, prev[1]] : [prev[0], next]);
  }, []);
  const startDrag = useCallback((index: 0 | 1, event: ReactMouseEvent) => {
    if (event.button !== 0) return;
    event.preventDefault();
    drag.current = { index, x: event.clientX, width: latest.current[index] };
    setDragging(index);
  }, []);
  const resetWidth = useCallback((index: 0 | 1) => setWidths(prev => index === 0 ? [config.current.defaults[0], prev[1]] : [prev[0], config.current.defaults[1]]), []);
  const handleResizeKey = useCallback((index: 0 | 1, event: ReactKeyboardEvent) => {
    if (event.key === 'Home') { event.preventDefault(); resetWidth(index); return; }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const delta = (event.key === 'ArrowRight' ? 1 : -1) * config.current.directions[index] * (event.shiftKey ? 48 : 12);
    resize(index, latest.current[index] + delta);
  }, [resize, resetWidth]);
  useEffect(() => {
    if (dragging === null) return;
    const previousCursor = document.body.style.cursor;
    const previousSelection = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    const move = (event: MouseEvent) => {
      const current = drag.current;
      if (current) {
        const element = containerRef.current;
        const scale = element && element.clientWidth > 0 ? element.getBoundingClientRect().width / element.clientWidth : 1;
        resize(current.index, current.width + (event.clientX - current.x) / scale * config.current.directions[current.index]);
      }
    };
    const finish = () => { drag.current = null; setDragging(null); };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', finish);
    window.addEventListener('blur', finish);
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', finish);
      window.removeEventListener('blur', finish);
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousSelection;
    };
  }, [dragging, resize]);
  useEffect(() => {
    const onSet = (event: Event) => {
      const detail = (event as CustomEvent<{ index: 0 | 1; width: number }>).detail;
      if (detail) resize(detail.index, detail.width);
    };
    const onReset = () => {
      setWidths(config.current.defaults);
    };
    const onLoad=(event:Event)=>{const v=(event as CustomEvent<PanelWidths>).detail;if(Array.isArray(v)&&v.length===2&&v.every(n=>Number.isFinite(n)&&n>=280&&n<=1000))setWidths(v);};
    window.addEventListener('crm:panels-load',onLoad);
    window.addEventListener('crm:panels-set', onSet);
    window.addEventListener('crm:panels-reset', onReset);
    return () => {
      window.removeEventListener('crm:panels-load',onLoad);
      window.removeEventListener('crm:panels-set', onSet);
      window.removeEventListener('crm:panels-reset', onReset);
    };
  }, [resize, resetWidth]);
  useEffect(() => {
    if (dragging !== null) return;
    try { localStorage.setItem(config.current.storageKey, JSON.stringify(widths)); } catch { /* Optional persistence. */ }
  }, [widths, dragging]);
  return { containerRef, widths, startDrag, handleResizeKey, resetWidth };
}
