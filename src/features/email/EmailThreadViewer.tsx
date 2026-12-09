import { useRememberedScroll } from "../../components/useRememberedScroll";
import { downloadDraftFile } from '../../services/draftAttachments';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ChevronDown,
  Clock,
  Download,
  ExternalLink,
  FileText,
  ImageOff,
  MailOpen,
  Paperclip,
  RotateCcw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useCrm } from '../../app/store';
import type { EmailThread, EmailThreadMessage } from '../../types/crm';
import { sanitizeEmailHtml, threadHasRemoteImages } from '../../utils/emailUtils';
import {
  GmailForwardIcon,
  GmailReplyAllIcon,
  GmailReplyIcon,
  MailsuiteDoubleCheckIcon,
  MailsuiteSingleCheckIcon,
} from './GmailIcons';
import { SharedEmailComposer } from './SharedEmailComposer';
import { Menu } from '../../ui';
import type { MenuEntry } from '../../ui';

interface EmailThreadViewerProps {
  thread: EmailThread;
  compact?: boolean;
  hideTopActions?: boolean;
  onAfterMove?: () => void;
}

export function EmailThreadViewer({
  thread,
  compact = false,
  hideTopActions = false,
  onAfterMove,
}: EmailThreadViewerProps) {
  const {
    mailboxes,
    leads,
    emailDrafts,
    settings,
    openReplyDraft,
    setDraftWindowState,
    markEmailThreadsRead,
    moveEmailThreadsToFolder,
    restoreEmailThreadsFromTrash,
    permanentlyDeleteEmailThreads,
    recordLocalTestOpenEvent,
    selectLead,
    setActivePage,
    showToast,
  } = useCrm();

  const threadScroll = useRememberedScroll(`email-thread:${compact}:${thread.id}`);
  const [expandedMsgIds, setExpandedMsgIds] = useState<Set<string>>(() => {
    const latest = thread.messages[thread.messages.length - 1];
    return new Set(latest ? [latest.id] : []);
  });
  const [detailsOpenIds, setDetailsOpenIds] = useState<Set<string>>(new Set());
  const [trackingOpenIds, setTrackingOpenIds] = useState<Set<string>>(new Set());
  const [allowRemoteImages, setAllowRemoteImages] = useState(!settings.blockRemoteImagesByDefault);
  const [composerFocusSignal, setComposerFocusSignal] = useState(0);

  const replyBarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const latest = thread.messages[thread.messages.length - 1];
    setExpandedMsgIds(new Set(latest ? [latest.id] : []));
    setDetailsOpenIds(new Set());
    setTrackingOpenIds(new Set());
    setAllowRemoteImages(!settings.blockRemoteImagesByDefault);
  }, [thread.id, thread.messages.length, settings.blockRemoteImagesByDefault]);


  const mailbox = useMemo(
    () => mailboxes.find((m) => m.id === thread.mailboxId) ?? null,
    [mailboxes, thread.mailboxId]
  );

  const linkedLead = useMemo(
    () => (thread.leadId ? leads.find((l) => l.id === thread.leadId) ?? null : null),
    [leads, thread.leadId]
  );

  const inlineDraft = useMemo(
    () => emailDrafts.find((d) => d.threadId === thread.id && d.windowState === 'inline') ?? null,
    [emailDrafts, thread.id]
  );

  const poppedOutDraft = useMemo(
    () =>
      emailDrafts.find(
        (d) =>
          d.threadId === thread.id &&
          (d.windowState === 'floating' ||
            d.windowState === 'expanded' ||
            d.windowState === 'minimized')
      ) ?? null,
    [emailDrafts, thread.id]
  );

  const hasBlockedImages = useMemo(
    () => !allowRemoteImages && threadHasRemoteImages(thread),
    [allowRemoteImages, thread]
  );

  const latestMsg = thread.messages[thread.messages.length - 1];
  const canReplyAll = useMemo(() => {
    if (!latestMsg) return false;
    const totalRecipients =
      latestMsg.to.length + (latestMsg.cc?.length ?? 0) + (latestMsg.direction === 'in' ? 1 : 0);
    return totalRecipients > 2;
  }, [latestMsg]);


  const toggleExpandMessage = (id: string) => {
    setExpandedMsgIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        if (next.size > 1) next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleSet = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, id: string) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleOpenReply = (
    mode: 'reply' | 'replyAll' | 'forward',
    messageId?: string,
    initialBodyText?: string
  ) => {
    openReplyDraft({
      threadId: thread.id,
      messageId,
      mode,
      windowState: 'inline',
      initialBodyText,
    });
    setComposerFocusSignal((s) => s + 1);
    window.requestAnimationFrame(() => {
      replyBarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    window.setTimeout(() => {
      replyBarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 90);
  };

  const folderTag =
    thread.folder === 'inbox'
      ? 'Inbox'
      : thread.folder === 'sent'
        ? 'Sent'
        : thread.folder === 'snoozed'
          ? 'Snoozed'
          : thread.folder === 'scheduled'
            ? 'Scheduled'
            : thread.folder === 'spam'
              ? 'Spam'
              : thread.folder === 'trash'
                ? 'Trash'
                : 'Archive';

  const renderMessage = (msg: EmailThreadMessage, isLatest: boolean) => {
    const isExpanded = expandedMsgIds.has(msg.id);
    const detailsOpen = detailsOpenIds.has(msg.id);
    const trackingOpen = trackingOpenIds.has(msg.id);
    const safeHtml = sanitizeEmailHtml(msg.bodyHtml, allowRemoteImages);
    const tr = msg.direction === 'out' ? msg.tracking : undefined;

    if (!isExpanded) {
      return (
        <button
          key={msg.id}
          type="button"
          className="gm-msg folded"
          onClick={() => toggleExpandMessage(msg.id)}
        >
          <b>{msg.fromName}</b>
          <span className="gm-msg-snip">{msg.bodyText.replace(/\s+/g, ' ').trim()}</span>
          {(msg.attachments?.length ?? 0) > 0 && (
            <Paperclip className="h-3.5 w-3.5 shrink-0 text-[var(--ink-3)]" />
          )}
          <span className="gm-msg-date num">
            {msg.dateLabel}, {msg.time}
          </span>
        </button>
      );
    }

    return (
      <article key={msg.id} className="gm-msg">
        <header className="gm-msg-head">
          <div className="gm-msg-who">
            <div className="flex flex-wrap items-baseline">
              <button
                type="button"
                onClick={() => {
                  if (!isLatest) toggleExpandMessage(msg.id);
                }}
                className="text-left"
              >
                <b>{msg.fromName}</b>
              </button>
              <span className="gm-msg-who-addr">&lt;{msg.fromAddress}&gt;</span>
            </div>
            <button
              type="button"
              className="gm-msg-to"
              aria-expanded={detailsOpen}
              aria-label="Toggle message details"
              onClick={(e) => {
                e.stopPropagation();
                toggleSet(setDetailsOpenIds, msg.id);
              }}
            >
              <span className="truncate">
                to {msg.to.join(', ')}
                {msg.cc && msg.cc.length > 0 ? `, cc ${msg.cc.join(', ')}` : ''}
              </span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <span className="gm-msg-date num">
              {msg.dateLabel}, {msg.time}
            </span>
            <button
              type="button"
              className="gm-ib sm"
              onClick={(e) => {
                e.stopPropagation();
                handleOpenReply('reply', msg.id);
              }}
              title="Reply"
              aria-label="Reply to this message"
            >
              <GmailReplyIcon />
            </button>
          </div>
      </header>

        {detailsOpen && (
          <dl className="gm-msg-details">
            <dt>From</dt>
            <dd>
              {msg.fromName} &lt;{msg.fromAddress}&gt;
            </dd>
            <dt>To</dt>
            <dd>{msg.to.join(', ')}</dd>
            {msg.cc && msg.cc.length > 0 && (
              <>
                <dt>Cc</dt>
                <dd>{msg.cc.join(', ')}</dd>
              </>
            )}
            <dt>Date</dt>
            <dd className="num">
              {msg.dateLabel}, {msg.time}
            </dd>
            {mailbox && (
              <>
                <dt>Account</dt>
                <dd>{mailbox.email}</dd>
              </>
            )}
          </dl>
        )}

        {tr && tr.enabled && (
          <div className={`gm-tcard ${tr.openCount > 0 ? 'seen' : ''}`}>
            <span className="gm-tcard-ic">
              {tr.openCount > 0 ? (
                <MailsuiteDoubleCheckIcon className="h-4 w-5" />
              ) : (
                <MailsuiteSingleCheckIcon className="h-4 w-5" />
              )}
            </span>
            <span>
              {tr.openCount > 0 ? (
                <>
                  <b>
                    Opened {tr.openCount} {tr.openCount === 1 ? 'time' : 'times'}
                  </b>{' '}
                  · Last {tr.lastOpenedAt}
                </>
              ) : (
                <>
                  <b>Tracked</b> · Not opened yet
                </>
              )}
            </span>
            <button
              type="button"
              className="gm-link"
              onClick={() => toggleSet(setTrackingOpenIds, msg.id)}
            >
              {trackingOpen ? 'Hide' : 'Details'}
            </button>
          </div>
        )}

        {tr && tr.enabled && trackingOpen && (
          <ul className="gm-opens">
            {tr.events.length === 0 ? (
              <li>
                <span>No open events recorded yet.</span>
              </li>
            ) : (
              tr.events.map((ev) => (
                <li key={ev.id}>
                  <span>{ev.sourceNote || 'Recipient opened email'}</span>
                  <span className="num">{ev.timestamp}</span>
                </li>
              ))
            )}
            <li className="gm-opens-sent">
              <button
                type="button"
                className="gm-link"
                style={{ padding: 0 }}
                onClick={() => recordLocalTestOpenEvent(thread.id, msg.id, false)}
              >
                Simulate recipient open
              </button>
            </li>
          </ul>
        )}

        <div className="email-prose gm-msg-body" dangerouslySetInnerHTML={{ __html: safeHtml }} />

        {msg.attachments && msg.attachments.length > 0 && (
          <div className="gm-files">
            <div className="gm-files-head">
              {msg.attachments.length}{' '}
              {msg.attachments.length === 1 ? 'Attachment' : 'Attachments'}
            </div>
            <div className="gm-files-grid">
              {msg.attachments.map((att) => {
                const content = (
                  <>
                    <div className="gm-file-thumb">
                      <FileText />
                    </div>
                    <div className="gm-file-foot">
                      <div className="gm-file-meta">
                        <span className="gm-file-name" title={att.name}>
                          {att.name}
                        </span>
                        <span className="gm-file-size num">{att.size}</span>
                      </div>
                      <Download className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                    </div>
                  </>
                );

                return att.dataUrl ? (
                  <a
                    key={att.id}
                    href={att.dataUrl}
                    download={att.name}
                    className="gm-file"
                    title={`Download ${att.name}`}
                  >
                    {content}
                  </a>
                ) : (
                  <button
                    key={att.id}
                    type="button"
                    className="gm-file"
                    title={`Download ${att.name}`}
                    onClick={() => void downloadDraftFile(att.id,att.name).then(ok=>{if(!ok)showToast("Attachment bytes unavailable in this workspace")}).catch(()=>showToast("Could not read attachment"))}
                  >
                    {content}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </article>
    );
  };

  const inTrashOrSpam = thread.folder === 'trash' || thread.folder === 'spam';
  const moreItems: MenuEntry[] = [
    {
      label: thread.unread ? 'Mark as read' : 'Mark as unread',
      icon: <MailOpen />,
      onSelect: () => markEmailThreadsRead([thread.id], !thread.unread),
    },
    ...(thread.folder === 'archived'
      ? [
          {
            label: 'Move to Inbox',
            icon: <RotateCcw />,
            onSelect: () => moveEmailThreadsToFolder([thread.id], 'inbox'),
          },
        ]
      : []),
    ...(thread.folder !== 'spam'
      ? [
          {
            label: 'Report spam',
            icon: <ShieldAlert />,
            onSelect: () => {
              moveEmailThreadsToFolder([thread.id], 'spam');
              onAfterMove?.();
            },
          },
        ]
      : []),
  ];

  return (
    <div ref={threadScroll} className="gm-read scroll" tabIndex={0} aria-label="Email conversation" data-compact={compact || undefined}>
      <header className="gm-subject">
        <h2>{thread.subject}</h2>
        <span className="gm-label">{folderTag}</span>

        {linkedLead && (
          <button
            type="button"
            className="gm-link"
            onClick={() => {
              selectLead(linkedLead.id);
              setActivePage('Leads');
            }}
          >
            {linkedLead.company}
          </button>
        )}

        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          {hasBlockedImages && (
            <button
              type="button"
              className="gm-ib xs"
              title="Show remote images"
              onClick={() => setAllowRemoteImages(true)}
            >
              <ImageOff />
            </button>
          )}
          {!hideTopActions && (
            <>
              {inTrashOrSpam ? (
                <button
                  type="button"
                  className="gm-ib xs"
                  onClick={() => {
                    restoreEmailThreadsFromTrash([thread.id]);
                    onAfterMove?.();
                  }}
                  title="Restore to Inbox"
                >
                  <RotateCcw />
                </button>
              ) : (
                <button
                  type="button"
                  className="gm-ib xs"
                  onClick={() => {
                    moveEmailThreadsToFolder([thread.id], 'archived');
                    onAfterMove?.();
                  }}
                  title="Archive"
                >
                  <Archive />
                </button>
              )}
              <button
                type="button"
                className="gm-ib xs"
                data-tone="danger"
                onClick={() => {
                  if (thread.folder === 'trash') permanentlyDeleteEmailThreads([thread.id]);
                  else moveEmailThreadsToFolder([thread.id], 'trash');
                  onAfterMove?.();
                }}
                title="Delete"
              >
                <Trash2 />
              </button>
              <Menu label="More actions" width={210} items={moreItems} />
            </>
          )}
        </div>
        {mailbox && <span className="gm-account-context">Account: {mailbox.email}</span>}
      </header>

      {thread.folder === 'scheduled' && thread.scheduledFor && (
        <div className="gm-sched-banner">
          <Clock className="h-4 w-4 shrink-0" />
          <span>Scheduled to send {thread.scheduledFor}</span>
          <button
            type="button"
            className="gm-link ml-auto"
            onClick={() => {
              moveEmailThreadsToFolder([thread.id], 'inbox');
              showToast('Scheduled send canceled');
            }}
          >
            Cancel send
          </button>
        </div>
      )}

      <div>
        {thread.messages.map((msg, i) => renderMessage(msg, i === thread.messages.length - 1))}
      </div>

      {/* Authentic Gmail Reply / Reply All / Forward Bar */}
      <div ref={replyBarRef} className="gm-replybar">
        {inlineDraft ? (
          <SharedEmailComposer
            draft={inlineDraft}
            variant="inline"
            compactInline={compact}
            focusSignal={composerFocusSignal}
          />
        ) : poppedOutDraft ? (
          <div className="reply-popped">
            <span>Reply is open in the floating composer.</span>
            <button
              type="button"
              className="gm-link inline-flex items-center gap-1.5"
              onClick={() => setDraftWindowState(poppedOutDraft.id, 'inline')}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Bring back inline
            </button>
          </div>
        ) : (
          <>
            <div className="gm-replybtns">
              <button type="button" className="gm-btn" onClick={() => handleOpenReply('reply')}>
                <GmailReplyIcon />
                Reply
              </button>
              {canReplyAll && (
                <button type="button" className="gm-btn" onClick={() => handleOpenReply('replyAll')}>
                  <GmailReplyAllIcon />
                  Reply all
                </button>
              )}
              <button type="button" className="gm-btn" onClick={() => handleOpenReply('forward')}>
                <GmailForwardIcon />
                Forward
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
