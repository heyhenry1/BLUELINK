type ScrollPosition = { top: number; left: number };
const positions = new Map<string, ScrollPosition>();
/** Stable scroll ref; restores on remount, retains a bounded in-memory history. */
export function createRememberedScrollRef(key: string) {
    let element: HTMLDivElement | null = null;
    let frame = 0;
    const remember = () => {
      if (!element || !element.isConnected || element.clientHeight === 0) return;
      positions.delete(key);
      positions.set(key, { top: element.scrollTop, left: element.scrollLeft });
      if (positions.size > 200) positions.delete(positions.keys().next().value!);
    };
    return (node: HTMLDivElement | null) => {
      if (frame) cancelAnimationFrame(frame);
      if (element) { remember(); element.removeEventListener('scroll', remember); }
      element = node;
      if (!node) return;
      const saved = positions.get(key);
      if (saved) {
        node.scrollTop = saved.top; node.scrollLeft = saved.left;
        // Restore after layout if the first assignment preceded final content sizing.
        frame = requestAnimationFrame(() => { frame = 0; if (element === node) { node.scrollTop = saved.top; node.scrollLeft = saved.left; } });
      } else { node.scrollTop = 0; node.scrollLeft = 0; }
      node.addEventListener('scroll', remember, { passive: true });
    };
}
