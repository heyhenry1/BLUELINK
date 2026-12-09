import React, { useRef, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, RefreshCw, Settings2 } from 'lucide-react';
import { useCrm } from '../../app/store';
import { Popover } from '../../ui';

interface MailboxSelectorProps {
  compact?: boolean;
}

/** Individual account switcher. Compact renders as an inline text trigger; full renders as an identity block. */
export function MailboxSelector({ compact = false }: MailboxSelectorProps) {
  const { mailboxes, selectedMailboxId, setSelectedMailboxId, getMailboxUnreadCount, syncMailbox, reconnectMailboxLocal, setActiveModal } = useCrm();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);

  const current = mailboxes.find(m => m.id === selectedMailboxId) ?? mailboxes[0] ?? null;
  const label = current ? current.displayName : 'No mailbox';
  const sub = current?.email ?? '';
  const pick = (id: string) => { setSelectedMailboxId(id); setOpen(false); };

  return (
    <>
      <button ref={ref} type="button" onClick={() => setOpen(v => !v)} aria-label="Select mailbox account" aria-haspopup="menu" aria-expanded={open}
        className={compact ? 'scope-trigger max-w-full' : 'account-trigger'}>
        {compact ? (
          <>
            {current?.connectionState === 'error' && <AlertTriangle className="!text-[var(--crimson-600)]" />}
            <span className="truncate">{label}</span><ChevronDown />
          </>
        ) : (
          <>
            <span className="min-w-0 flex-1 text-left">
              <span className="account-name">{current?.connectionState === 'error' && <AlertTriangle />}{label}</span>
              {sub && <span className="account-sub">{sub}</span>}
            </span>
            <ChevronDown className="account-chev" />
          </>
        )}
      </button>

      <Popover open={open} onClose={() => setOpen(false)} anchor={ref} align="start" className="menu" style={{ width: 300 }} label="Mailbox accounts">
        {mailboxes.length === 0 ? (
          <div className="px-3 py-4 text-ui-small text-[var(--ink-3)]">No mailboxes connected yet.</div>
        ) : (
          <>
            {mailboxes.map(mb => {
              const active = current?.id === mb.id;
              const unread = getMailboxUnreadCount(mb.id);
              const isError = mb.connectionState === 'error';
              return (
                <div key={mb.id}>
                  <button type="button" role="menuitem" className="menu-item !items-start !h-auto py-2" onClick={() => pick(mb.id)}>
                    <span className="mailbox-dot" data-error={isError} aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate ${active ? 'font-medium text-[var(--ink-1)]' : 'font-medium text-[var(--ink-2)]'}`}>{mb.displayName}</span>
                      <span className="block truncate text-ui-small text-[var(--ink-3)]">{mb.email}</span>
                    </span>
                    {unread > 0 && <span className="num text-[var(--ink-2)] font-medium">{unread}</span>}
                    {active && <Check className="!text-[var(--ink-1)]" />}
                  </button>
                  {isError && mb.connectionError && (
                    <div className="mailbox-error">
                      <span className="min-w-0 flex-1 truncate">{mb.connectionError}</span>
                      <button type="button" className="link" onClick={e => { e.stopPropagation(); reconnectMailboxLocal(mb.id); }}>Reconnect</button>
                    </div>
                  )}
                </div>
              );
            })}
            <div className="menu-sep" />
            <button type="button" role="menuitem" className="menu-item" onClick={() => { if (current) syncMailbox(current.id); setOpen(false); }}><RefreshCw /><span>Sync now</span></button>
            <button type="button" role="menuitem" className="menu-item" onClick={() => { setOpen(false); setActiveModal('mailboxSettings'); }}><Settings2 /><span>Accounts and rules</span></button>
          </>
        )}
      </Popover>
    </>
  );
}
