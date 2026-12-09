import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { useCrm } from '../app/store';

interface ModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  widthClass?: string;
  hasUnsavedChanges?: boolean;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

/** Shared modal. No close X: Escape or backdrop dismiss, with an unsaved-changes safeguard. */
export function Modal({ open, title, subtitle, widthClass = 'max-w-[560px]', hasUnsavedChanges = false, onClose, children, footer }: ModalProps) {
  const {settings}=useCrm();
  const duration=settings.animationSpeed/100;
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  useEffect(() => { if (!open) setConfirmDiscard(false); }, [open]);
  const requestClose = () => {
    if (hasUnsavedChanges && !confirmDiscard) { setConfirmDiscard(true); return; }
    setConfirmDiscard(false); onClose();
  };
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('[data-popover-layer]')) return;
      e.preventDefault(); requestClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.14 * duration }}
          className="scrim" onMouseDown={e => { if (e.target === e.currentTarget) requestClose(); }} role="dialog" aria-modal="true" aria-label={title}>
          <motion.div initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.2 * duration, ease: [0.22, 1, 0.36, 1] }} className={`modal ${widthClass}`}>
            <header className="modal-head">
              <div className="min-w-0 flex-1">
                <h2 className="modal-title">{title}</h2>
                {subtitle && <p className="modal-sub">{subtitle}</p>}
              </div>
              <button type="button" className="modal-close-btn" aria-label="Close modal" title="Close" onClick={requestClose}>
                <X />
              </button>
            </header>
            {confirmDiscard && (
              <div className="confirm-bar" role="alert">
                <span>Discard unsaved changes?</span>
                <span className="flex items-center gap-2">
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirmDiscard(false)}>Keep editing</button>
                  <button type="button" className="btn btn-sm btn-danger" onClick={() => { setConfirmDiscard(false); onClose(); }}>Discard</button>
                </span>
              </div>
            )}
            <div className="modal-body scroll">{children}</div>
            {footer && <footer className="modal-foot">{footer}</footer>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
