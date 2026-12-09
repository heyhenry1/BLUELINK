import React, { useMemo, useRef, useState } from 'react';
import { ChevronUp, ExternalLink, Paperclip, Phone, Plus, Send, Sparkles, X } from 'lucide-react';
import { useCrm } from '../../app/store';
import type { AttachmentItem, NotificationItem } from '../../types/crm';
import { formatFileSize } from '../../services/scannerApi';
import { AiComposePopover } from '../email/AiComposePopover';
import { Menu } from '../../ui';

/** Notification feed. Rendered inside the topbar popover so it layers above every page. */
export function NotificationsDropdown({ onClose }: { onClose: () => void }) {
  const { notifications, notifDrafts, setNotifDraft, markNotifRead, markAllNotifsRead, replyToNotification, popOutNotificationEmailReply, openNotificationTarget, populateDialer, settings, updateSettings } = useCrm();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [aiNotifId, setAiNotifId] = useState<string | null>(null);
  const [notifAttachments, setNotifAttachments] = useState<Record<string, AttachmentItem[]>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const attachTargetIdRef = useRef<string | null>(null);

  const visible = useMemo(() => settings.notifications.trackedOpenAlerts ? notifications : notifications.filter(n => n.kind !== 'email_open'), [notifications, settings.notifications.trackedOpenAlerts]);
  const unread = visible.filter(n => n.unread).length;
  const canReply = (n: NotificationItem) => n.kind !== 'email_open' && n.kind !== 'delivery_failure' && n.canReply;

  const send = (id: string) => {
    const text = (notifDrafts[id] ?? '').trim();
    const atts = notifAttachments[id] ?? [];
    if (!text && atts.length === 0) return;
    replyToNotification(id, text, atts);
    setNotifAttachments(prev => {
      if (!prev[id]) return prev;
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    setExpandedId(null);
    setAiNotifId(null);
  };

  const handleFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const targetId = attachTargetIdRef.current;
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (!targetId || files.length === 0) return;
    const items: AttachmentItem[] = files.map((file, idx) => {
      const mime = file.type || 'application/octet-stream';
      const lower = file.name.toLowerCase();
      const kind: AttachmentItem['kind'] =
        mime.startsWith('image/') ? 'image' : lower.endsWith('.pdf') || mime === 'application/pdf' ? 'pdf' : 'doc';
      return {
        id: `natt-${Date.now()}-${idx}`,
        name: file.name,
        size: formatFileSize(file.size),
        sizeBytes: file.size,
        mimeType: mime,
        kind,
        uploadState: 'ready',
      };
    });
    setNotifAttachments(prev => ({
      ...prev,
      [targetId]: [...(prev[targetId] ?? []), ...items],
    }));
  };

  return (
    <div className="notif">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="sr-only"
        onChange={handleFilesSelected}
        aria-label="Attach files to notification reply"
      />
      <header className="notif-head">
        <div className="flex items-baseline gap-2.5">
          <span className="sheet-title">Notifications</span>
          {unread > 0 && <span className="sheet-meta num">{unread} unread</span>}
        </div>
        <div className="flex items-center gap-1">
          {unread > 0 && <button type="button" className="link" onClick={markAllNotifsRead}>Mark all read</button>}
          <Menu label="Notification preferences" width={250} items={[
            { section: 'Show in feed' },
            { label: 'Tracked open alerts', checked: settings.notifications.trackedOpenAlerts, keepOpen: true, onSelect: () => updateSettings({ notifications: { ...settings.notifications, trackedOpenAlerts: !settings.notifications.trackedOpenAlerts } }) },
          ]} />
        </div>
      </header>
      <div className="scroll notif-feed">
        {visible.length === 0 ? <div className="empty"><strong>All caught up</strong>New messages, calls and delivery alerts appear here.</div> : visible.map(n => {
          const replying = expandedId === n.id;
          const draft = notifDrafts[n.id] ?? '';
          const atts = notifAttachments[n.id] ?? [];
          const replyable = canReply(n);
          const isEmail = n.kind === 'inbound_email' || n.channel === 'email';
          return (
            <article key={n.id} className="notif-item" data-unread={n.unread} onClick={() => { openNotificationTarget(n.id); onClose(); }}>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="truncate font-medium text-ui-small text-[var(--ink-1)]">{n.sender}{n.unread && <span className="notif-unread-dot" aria-label="Unread" />}</span>
                  <span className="num shrink-0 text-ui-small text-[var(--ink-3)]">{n.time}</span>
                </div>

                <p className="notif-preview">
                  {n.kind === 'email_open' && <span className="text-[var(--emerald-600)] font-medium">Opened. </span>}
                  {n.kind === 'delivery_failure' && <span className="text-[var(--crimson-600)] font-medium">Failed. </span>}
                  {n.preview}
                </p>
                {(replyable || (n.canCall && n.phone)) && !replying && (
                  <div className="notif-actions">
                    {replyable && <button type="button" className="link" onClick={e => { e.stopPropagation(); if (n.unread) markNotifRead(n.id, false); setExpandedId(n.id); setAiNotifId(null); }}>Reply</button>}
                    {n.canCall && n.phone && <button type="button" className="link link-success inline-flex items-center gap-1.5" aria-label={`Call ${n.sender}`} onClick={e => { e.stopPropagation(); populateDialer(n.phone!, true); markNotifRead(n.id, false); onClose(); }}><Phone className="h-3.5 w-3.5" />Call</button>}
                  </div>
                )}
                {replying && replyable && (
                  <div onClick={e => e.stopPropagation()}>
                    {atts.length > 0 && (
                      <div className="notif-reply-files">
                        {atts.map(att => (
                          <span key={att.id} className="notif-reply-file">
                            <Paperclip className="h-3 w-3 shrink-0" />
                            <span className="truncate max-w-[150px]">{att.name}</span>
                            <button
                              type="button"
                              aria-label={`Remove ${att.name}`}
                              onClick={() => setNotifAttachments(prev => ({
                                ...prev,
                                [n.id]: (prev[n.id] ?? []).filter(item => item.id !== att.id),
                              }))}
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="notif-reply">
                      <button type="button" className="icon-btn icon-btn-sm" aria-label="Collapse reply" title="Collapse reply" onClick={()=>{setExpandedId(null);setAiNotifId(null)}}><ChevronUp /></button>
                      <button
                        type="button"
                        className="notif-reply-attach"
                        aria-label="Attach files"
                        title="Attach files"
                        onClick={() => {
                          attachTargetIdRef.current = n.id;
                          fileInputRef.current?.click();
                        }}
                      >
                        <Plus />
                      </button>
                      <input autoFocus value={draft} onChange={e => setNotifDraft(n.id, e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') send(n.id); if (e.key === 'Escape') { e.stopPropagation(); setExpandedId(null); setAiNotifId(null); } }}
                        placeholder={isEmail ? `Reply to ${n.sender}` : `Message ${n.sender}`} aria-label="Reply" />
                      {settings.aiAssistantEnabled && <button type="button" className="icon-btn icon-btn-sm" title="AI reply assist" aria-label="AI reply assist" aria-pressed={aiNotifId === n.id} onClick={() => setAiNotifId(p => p === n.id ? null : n.id)}><Sparkles /></button>}
                      {isEmail && <button type="button" className="icon-btn icon-btn-sm" title="Open in full composer" aria-label="Open in full composer" onClick={() => { popOutNotificationEmailReply(n.id); setExpandedId(null); onClose(); }}><ExternalLink /></button>}
                      <button type="button" className="send-btn" disabled={!draft.trim() && atts.length === 0} onClick={() => send(n.id)} aria-label="Send reply"><Send /></button>
                      {settings.aiAssistantEnabled && aiNotifId === n.id && (
                        <div className="absolute right-0 top-[44px] z-50">
                          <AiComposePopover channel={isEmail ? 'email' : 'sms'} hasThreadContext hasExistingText={draft.trim().length > 0} currentText={draft}
                            threadContext={[{ sender: n.sender, text: n.preview }]} align="right" onClose={() => setAiNotifId(null)}
                            onAccept={({ bodyText, mode }) => { setNotifDraft(n.id, mode === 'replace' ? bodyText : draft ? `${draft} ${bodyText}` : bodyText); setAiNotifId(null); }} />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
