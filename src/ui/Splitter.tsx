import React from 'react';

/** Visual + accessible handle for useWorkspacePanels. The only workspace resizer. */
export function Splitter({ label, onMouseDown, onKeyDown, onReset, hidden = false }: { label: string; onMouseDown: (e: React.MouseEvent) => void; onKeyDown: (e: React.KeyboardEvent) => void; onReset?: () => void; hidden?: boolean }) {
  return <div role="separator" aria-orientation="vertical" aria-label={label} tabIndex={0} className="splitter" style={hidden ? { display: 'none' } : undefined} title="Drag to resize · double-click to reset" onDoubleClick={onReset} onMouseDown={onMouseDown} onKeyDown={onKeyDown} />;
}
