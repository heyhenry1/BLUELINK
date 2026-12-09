import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useCrm } from '../../app/store';
import { SharedEmailComposer } from './SharedEmailComposer';

/** Expanded, floating and minimized composers. Rendered only on the Email page. */
export function FloatingComposerDock() {
  const { emailDrafts, setDraftWindowState, saveAndCloseDraft } = useCrm();
  const expandedDraft = emailDrafts.find(d => d.windowState === 'expanded');
  const floatingDrafts = emailDrafts.filter(d => d.windowState === 'floating');
  const dockDrafts = emailDrafts.filter(d => d.windowState === 'minimized' || floatingDrafts.slice(0, 2).some(f => f.id === d.id));

  return createPortal(
    <>
      {expandedDraft && (
        <div className="scrim" onMouseDown={e => { if (e.target === e.currentTarget) setDraftWindowState(expandedDraft.id, 'floating'); }}>
          <div style={{ animation: 'r19-pop calc(180ms * var(--motion-factor,1)) var(--ease)' }}>
            <SharedEmailComposer draft={expandedDraft} variant="expanded" />
          </div>
        </div>
      )}
      {dockDrafts.length > 0 && (
        <div className="composer-dock">
          {dockDrafts.map(draft => {
            if (draft.windowState === 'floating') return <div key={draft.id} className="pointer-events-auto"><SharedEmailComposer draft={draft} variant="floating" /></div>;
            const label = draft.subject.trim() || (draft.mode === 'new' ? 'New message' : 'Reply draft');
            return (
              <div key={draft.id} className="dock-tab">
                <button type="button" className="min-w-0 flex-1 truncate text-left font-medium" onClick={() => setDraftWindowState(draft.id, 'floating')} title={`Restore ${label}`}>{label}</button>

                <button type="button" className="icon-btn icon-btn-sm" onClick={() => saveAndCloseDraft(draft.id)} title="Save and close" aria-label={`Save and close ${label}`}><X /></button>
              </div>
            );
          })}
        </div>
      )}
    </>,
    document.body
  );
}
