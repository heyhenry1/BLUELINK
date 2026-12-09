/** One native scrollbar visibility controller for the entire document, including portals. */
const REVEAL_DISTANCE = 4; // viewport CSS pixels, independent of workspace zoom
const isScrollable = (overflow: string) => /^(auto|scroll|overlay)$/.test(overflow);
type Point = { x: number; y: number };
type Axis = 'x' | 'y';
type Track = { element: HTMLElement; axis: Axis; distance: number; single: boolean };

function tracksAt(element: HTMLElement, point: Point): Track[] {
  if (!element.offsetWidth || !element.offsetHeight) return [];
  const style = getComputedStyle(element);
  const vertical = isScrollable(style.overflowY) && element.scrollHeight > element.clientHeight;
  const horizontal = isScrollable(style.overflowX) && element.scrollWidth > element.clientWidth;
  if (!vertical && !horizontal) return [];
  const rect = element.getBoundingClientRect();
  const scaleX = rect.width / element.offsetWidth;
  const scaleY = rect.height / element.offsetHeight;
  if (!scaleX || !scaleY) return [];
  const leftBorder = parseFloat(style.borderLeftWidth) || 0;
  const rightBorder = parseFloat(style.borderRightWidth) || 0;
  const topBorder = parseFloat(style.borderTopWidth) || 0;
  const bottomBorder = parseFloat(style.borderBottomWidth) || 0;
  const verticalGutter = Math.max(0, element.offsetWidth - element.clientWidth - leftBorder - rightBorder);
  const horizontalGutter = Math.max(0, element.offsetHeight - element.clientHeight - topBorder - bottomBorder);
  const onLeft = element.clientLeft > leftBorder + 1;
  const left = rect.left + leftBorder * scaleX;
  const right = rect.right - rightBorder * scaleX;
  const top = rect.top + topBorder * scaleY;
  const bottom = rect.bottom - bottomBorder * scaleY;
  const tracks: Track[] = [];
  if (vertical) {
    const center = onLeft ? left + verticalGutter * scaleX / 2 : right - verticalGutter * scaleX / 2;
    const distance = Math.abs(point.x - center);
    if (distance <= REVEAL_DISTANCE && point.y >= top && point.y <= bottom - horizontalGutter * scaleY) {
      tracks.push({ element, axis: 'y', distance, single: !horizontal });
    }
  }
  if (horizontal) {
    const center = bottom - horizontalGutter * scaleY / 2;
    const distance = Math.abs(point.y - center);
    const start = left + (onLeft ? verticalGutter * scaleX : 0);
    const end = right - (onLeft ? 0 : verticalGutter * scaleX);
    if (distance <= REVEAL_DISTANCE && point.x >= start && point.x <= end) {
      tracks.push({ element, axis: 'x', distance, single: !vertical });
    }
  }
  return tracks;
}

export function installProximityScrollbars(): () => void {
  let point: Point | null = null;
  let active: Track | null = null;
  let frame = 0;
  const clearActive = () => {
    if (!active) return;
    active.element.removeAttribute(`data-scrollbar-${active.axis}`);
    active.element.removeAttribute('data-scrollbar-single');
    active = null;
  };
  const update = () => {
    if (!point) { clearActive(); return; }
    const { x, y } = point;
    const candidates = new Set<HTMLElement>();
    // Sample only the pointer and its four-pixel cross. Never scan hidden panels,
    // or reveal a scrollbar merely because its enclosing panel is hovered.
    for (const [dx, dy] of [[0, 0], [-REVEAL_DISTANCE, 0], [REVEAL_DISTANCE, 0], [0, -REVEAL_DISTANCE], [0, REVEAL_DISTANCE]]) {
      let element = document.elementFromPoint(x + dx, y + dy);
      while (element) {
        if (element instanceof HTMLElement) candidates.add(element);
        element = element.parentElement;
      }
    }
    let nearest: Track | null = null;
    for (const candidate of candidates) {
      for (const track of tracksAt(candidate, point)) {
        if (!nearest || track.distance < nearest.distance) nearest = track;
      }
    }
    if (active && nearest && active.element === nearest.element && active.axis === nearest.axis && active.single === nearest.single) return;
    clearActive();
    if (nearest) {
      nearest.element.setAttribute(`data-scrollbar-${nearest.axis}`, '');
      if (nearest.single) nearest.element.setAttribute('data-scrollbar-single', '');
      active = nearest;
    }
  };
  const schedule = () => {
    if (!point || frame) return;
    frame = requestAnimationFrame(() => { frame = 0; update(); });
  };
  const move = (event: PointerEvent) => {
    if (event.pointerType === 'touch') { leave(); return; }
    point = { x: event.clientX, y: event.clientY };
    update();
  };
  const leave = () => {
    point = null;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    clearActive();
  };
  const out = (event: PointerEvent) => {
    if (!event.relatedTarget || event.relatedTarget instanceof HTMLIFrameElement) leave();
  };
  const visibility = () => { if (document.hidden) leave(); };
  const mutations = new MutationObserver(schedule);
  mutations.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
  document.addEventListener('pointermove', move, { capture: true, passive: true });
  document.addEventListener('pointerout', out, true);
  document.addEventListener('pointercancel', leave, true);
  document.addEventListener('scroll', schedule, { capture: true, passive: true });
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('resize', schedule);
  window.addEventListener('blur', leave);
  return () => {
    leave();
    mutations.disconnect();
    document.removeEventListener('pointermove', move, true);
    document.removeEventListener('pointerout', out, true);
    document.removeEventListener('pointercancel', leave, true);
    document.removeEventListener('scroll', schedule, true);
    document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('resize', schedule);
    window.removeEventListener('blur', leave);
  };
}
