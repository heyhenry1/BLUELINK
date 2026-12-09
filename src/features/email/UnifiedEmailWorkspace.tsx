import { Popover } from '../../ui/Popover';
import { useRememberedScroll } from "../../components/useRememberedScroll";
import React, { useEffect, useMemo, useState, useRef } from 'react';
import {
  Archive,
  ArrowLeft,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns2,
  FileEdit,
  Inbox,
  Mail,
  MailOpen,
  Menu as MenuIcon,
  MessageCircle,
  MessageSquare,
  Paperclip,
  PenLine,
  RefreshCw,
  RotateCcw,
  Rows2,
  Search,
  Send,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Square,
  SquarePen,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useCrm } from '../../app/store';
import { Menu } from '../../ui';
import type { EmailFolder, EmailThread } from '../../types/crm';
import { getLatestMessage, getThreadTrackingSummary, threadHasAttachments } from '../../utils/emailUtils';
import { EmailThreadViewer } from './EmailThreadViewer';
import {
  MailsuiteBellIcon,
  MailsuiteDoubleCheckIcon,
  MailsuiteSingleCheckIcon,
} from './GmailIcons';
import { SharedEmailComposer } from './SharedEmailComposer';

export const PORTED_EMAIL_FOLDERS: Array<{
  id: EmailFolder;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  dividerBefore?: boolean;
}> = [
  { id: 'inbox', label: 'Inbox', icon: Inbox },
  { id: 'sent', label: 'Sent', icon: Send },
  { id: 'drafts', label: 'Drafts', icon: FileEdit },
  { id: 'tracked', label: 'Tracked', icon: CheckCheck },
  { id: 'spam', label: 'Spam', icon: ShieldAlert },
  { id: 'trash', label: 'Trash', icon: Trash2 },
  { id: 'all', label: 'All Mail', icon: Mail },
];

type SplitMode = 'none' | 'vertical' | 'horizontal';
type QuickChip = 'all' | 'unread' | 'starred' | 'attach' | 'tracked';
type DensityMode = 'default' | 'comfortable' | 'compact';

interface AdvSearch {
  from: string;
  to: string;
  subject: string;
  words: string;
  exclude: string;
  hasAttach: boolean;
}

const EMPTY_ADV: AdvSearch = {
  from: '',
  to: '',
  subject: '',
  words: '',
  exclude: '',
  hasAttach: false,
};

interface UnifiedEmailWorkspaceProps {
  mode: 'full' | 'compact';
  leadFilterId?: string | null;
  initialOpenThreadId?: string | null;
  onConsumedInitialThread?: () => void;
  onOpenContacts?: () => void;
  onNewCommunication?: (channel: 'sms' | 'whatsapp') => void;
}

function ThreadTrackingCheck({ tracking }: { tracking: NonNullable<ReturnType<typeof getThreadTrackingSummary>> }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const close = React.useCallback(() => setOpen(false), []);
  const opened = tracking.openCount > 0;
  const label = opened ? `${tracking.openCount} recorded open events` : 'Sent · Not opened yet';
  return <span ref={anchor} className={`gm-trk ${opened && !tracking.suspectedAutomatedOnly ? 'seen' : ''}`}
    tabIndex={0} aria-label={label} onMouseEnter={() => setOpen(true)} onMouseLeave={close}
    onFocus={() => setOpen(true)} onBlur={close} onClick={e => e.stopPropagation()}
    onKeyDown={e => e.stopPropagation()}>
    {opened ? <MailsuiteDoubleCheckIcon /> : <MailsuiteSingleCheckIcon />}
    <Popover open={open} onClose={close} anchor={anchor} align="center" label={label} className="gm-tracking-detail" style={{width: 280, pointerEvents: 'none'}}>
      <strong>{label}</strong>
      {tracking.suspectedAutomatedOnly && <span>Possible automated opens</span>}
      {tracking.lastOpenedAt && <span>Last opened: {tracking.lastOpenedAt}</span>}
      {tracking.events.slice(0, 10).map(event => <span key={event.id}>{event.timestamp}{event.suspectedAutomated ? ' · Possible automated open' : ''}</span>)}
    </Popover>
  </span>;
}

export function UnifiedEmailWorkspace({
  mode,
  leadFilterId = null,
  initialOpenThreadId = null,
  onConsumedInitialThread,
  onOpenContacts,
  onNewCommunication,
}: UnifiedEmailWorkspaceProps) {
  const {
    mailboxes,
    selectedMailboxId,
    setSelectedMailboxId,
    emailThreads,
    emailDrafts,
    emailFolder,
    setEmailFolder,
    commEmailFolder,
    setCommEmailFolder,
    selectedEmailThreadId,
    setSelectedEmailThreadId,
    commActiveEmailThreadId,
    setCommActiveEmailThreadId,
    openEmailThread,
    getFolderBadgeCount,
    getMailboxUnreadCount,
    openComposeDraft,
    openExistingDraft,
    discardDraft,
    saveAndCloseDraft,
    markEmailThreadsRead,
    toggleEmailThreadStar,
    toggleEmailThreadImportant,
    moveEmailThreadsToFolder,
    restoreEmailThreadsFromTrash,
    permanentlyDeleteEmailThreads,
    syncMailbox,
    setActiveModal,
    setActivePage,
    selectedLead,
    showToast,
  } = useCrm();

  const isCompact = mode === 'compact';
  const activeFolder = isCompact ? commEmailFolder : emailFolder;
  const setActiveFolder = isCompact ? setCommEmailFolder : setEmailFolder;
  useEffect(() => { if (['favorites','snoozed','scheduled'].includes(activeFolder)) setActiveFolder('inbox'); }, [activeFolder, setActiveFolder]);
  const openThreadId = isCompact ? commActiveEmailThreadId : selectedEmailThreadId;
  const setOpenThreadId = isCompact ? setCommActiveEmailThreadId : setSelectedEmailThreadId;

  const activeMailboxId = useMemo(() => {
    if (
      selectedMailboxId === 'all' ||
      (selectedMailboxId && mailboxes.some((m) => m.id === selectedMailboxId))
    ) {
      return selectedMailboxId;
    }
    return 'all';
  }, [selectedMailboxId, mailboxes]);

  const activeMailbox = useMemo(
    () => (activeMailboxId !== 'all' ? mailboxes.find((m) => m.id === activeMailboxId) ?? null : null),
    [activeMailboxId, mailboxes]
  );

  const [railCollapsed, setRailCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [folderDropOpen, setFolderDropOpen] = useState(false);
  const [splitMode, setSplitMode] = useState<SplitMode>('none');
  const [density, setDensity] = useState<DensityMode>('default');
  const [quickChip, setQuickChip] = useState<QuickChip>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [advOpen, setAdvOpen] = useState(false);
  const [adv, setAdv] = useState<AdvSearch>(EMPTY_ADV);
  const [opensPopOpen, setOpensPopOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [compactDraftId, setCompactDraftId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const listRef = useRememberedScroll(`mail:${mode}:${activeMailboxId}:${activeFolder}:${leadFilterId ?? "all"}`);

  useEffect(() => {
    if (initialOpenThreadId) {
      setOpenThreadId(initialOpenThreadId);
      markEmailThreadsRead([initialOpenThreadId], false);
      onConsumedInitialThread?.();
    }
  }, [initialOpenThreadId, setOpenThreadId, markEmailThreadsRead, onConsumedInitialThread]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [activeFolder, activeMailboxId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAdvOpen(false);
        setOpensPopOpen(false);
        setFolderDropOpen(false);
        setDrawerOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const hasAdv = Boolean(
    adv.from.trim() ||
      adv.to.trim() ||
      adv.subject.trim() ||
      adv.words.trim() ||
      adv.exclude.trim() ||
      adv.hasAttach || quickChip !== 'all'
  );

  const mailboxById = useMemo(() => {
    const map = new Map<string, (typeof mailboxes)[number]>();
    mailboxes.forEach((m) => map.set(m.id, m));
    return map;
  }, [mailboxes]);

  const recentOpens = useMemo(() => {
    const items: Array<{
      id: string;
      threadId: string;
      subject: string;
      recipient: string;
      openCount: number;
      lastOpenedAt: string;
      sortTs: number;
    }> = [];
    emailThreads.forEach((t) => {
      if (t.folder === 'trash' || t.folder === 'spam') return;
      if (activeMailboxId !== 'all' && t.mailboxId !== activeMailboxId) return;
      const tr = getThreadTrackingSummary(t);
      if (tr && tr.enabled && tr.openCount > 0) {
        const latest = getLatestMessage(t);
        items.push({
          id: `${t.id}-open`,
          threadId: t.id,
          subject: t.subject,
          recipient: latest?.to[0] || latest?.fromName || 'Recipient',
          openCount: tr.openCount,
          lastOpenedAt: tr.lastOpenedAt || t.lastTime,
          sortTs: tr.events[0]?.sortTimestamp ?? t.sortTimestamp,
        });
      }
    });
    return items.sort((a, b) => b.sortTs - a.sortTs);
  }, [emailThreads, activeMailboxId]);

  const visibleDrafts = useMemo(() => {
    if (activeFolder !== 'drafts') return [];
    const q = searchQuery.trim().toLowerCase();
    return emailDrafts
      .filter((d) => {
        if (!d.materialized) return false;
        if (activeMailboxId !== 'all' && d.mailboxId !== activeMailboxId) return false;
        if (leadFilterId && d.leadId !== leadFilterId) return false;
        if (!q) return true;
        return (
          d.subject.toLowerCase().includes(q) ||
          d.bodyText.toLowerCase().includes(q) ||
          d.to.some((a) => a.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [activeFolder, emailDrafts, activeMailboxId, leadFilterId, searchQuery]);

  const visibleThreads = useMemo(() => {
    if (activeFolder === 'drafts') return [];
    const q = searchQuery.trim().toLowerCase();
    return emailThreads
      .filter((t) => {
        if (activeMailboxId !== 'all' && t.mailboxId !== activeMailboxId) return false;
        if (leadFilterId && t.leadId !== leadFilterId) return false;

        if (activeFolder === 'inbox' && t.folder !== 'inbox') return false;
        if (activeFolder === 'snoozed' && t.folder !== 'snoozed') return false;
        if (activeFolder === 'scheduled' && t.folder !== 'scheduled') return false;
        if (activeFolder === 'sent') {
          const hasOut = t.messages.some((m) => m.direction === 'out');
          if ((t.folder !== 'sent' && !hasOut) || t.folder === 'trash' || t.folder === 'spam') {
            return false;
          }
        }
        if (activeFolder === 'tracked') {
          if (t.folder === 'trash' || t.folder === 'spam') return false;
          const tr = getThreadTrackingSummary(t);
          if (!tr || !tr.enabled) return false;
        }
        if (activeFolder === 'favorites') {
          if (t.folder === 'trash' || t.folder === 'spam' || !t.starred) return false;
        }
        if (activeFolder === 'spam' && t.folder !== 'spam') return false;
        if (activeFolder === 'trash' && t.folder !== 'trash') return false;
        if (activeFolder === 'all' && (t.folder === 'spam' || t.folder === 'trash')) return false;

        if (quickChip === 'unread' && !t.unread) return false;
        if (quickChip === 'starred' && !t.starred) return false;
        if (quickChip === 'attach' && !threadHasAttachments(t)) return false;
        if (quickChip === 'tracked') {
          const tr = getThreadTrackingSummary(t);
          if (!tr || !tr.enabled) return false;
        }

        if (adv.from.trim()) {
          const f = adv.from.trim().toLowerCase();
          if (
            !t.messages.some(
              (m) =>
                m.fromName.toLowerCase().includes(f) || m.fromAddress.toLowerCase().includes(f)
            )
          ) {
            return false;
          }
        }
        if (adv.to.trim()) {
          const toQ = adv.to.trim().toLowerCase();
          if (!t.messages.some((m) => m.to.some((addr) => addr.toLowerCase().includes(toQ)))) {
            return false;
          }
        }
        if (adv.subject.trim() && !t.subject.toLowerCase().includes(adv.subject.trim().toLowerCase())) {
          return false;
        }
        if (adv.words.trim()) {
          const w = adv.words.trim().toLowerCase();
          if (
            !t.subject.toLowerCase().includes(w) &&
            !t.messages.some((m) => m.bodyText.toLowerCase().includes(w))
          ) {
            return false;
          }
        }
        if (adv.exclude.trim()) {
          const ex = adv.exclude.trim().toLowerCase();
          if (
            t.subject.toLowerCase().includes(ex) ||
            t.messages.some((m) => m.bodyText.toLowerCase().includes(ex))
          ) {
            return false;
          }
        }
        if (adv.hasAttach && !threadHasAttachments(t)) return false;

        if (!q) return true;
        return (
          t.subject.toLowerCase().includes(q) ||
          t.messages.some(
            (m) =>
              m.fromName.toLowerCase().includes(q) ||
              m.fromAddress.toLowerCase().includes(q) ||
              m.to.some((a) => a.toLowerCase().includes(q)) ||
              m.bodyText.toLowerCase().includes(q) ||
              (m.attachments ?? []).some((att) => att.name.toLowerCase().includes(q))
          )
        );
      })
      .sort((a, b) => b.sortTimestamp - a.sortTimestamp);
  }, [activeFolder, emailThreads, activeMailboxId, leadFilterId, quickChip, adv, searchQuery]);

  const activeThread = useMemo<EmailThread | null>(() => {
    if (activeFolder === 'drafts') return null;
    if (openThreadId) {
      const exact =
        visibleThreads.find((t) => t.id === openThreadId) ??
        emailThreads.find((t) => t.id === openThreadId);
      if (exact) return exact;
    }
    if (!isCompact && splitMode !== 'none') {
      return visibleThreads[0] ?? null;
    }
    return null;
  }, [activeFolder, openThreadId, visibleThreads, emailThreads, isCompact, splitMode]);

  const compactDraft = useMemo(
    () =>
      compactDraftId
        ? emailDrafts.find((d) => d.id === compactDraftId && d.windowState !== 'closed') ?? null
        : null,
    [compactDraftId, emailDrafts]
  );

  const activeIndex = activeThread ? visibleThreads.findIndex((t) => t.id === activeThread.id) : -1;
  const folderLabel = PORTED_EMAIL_FOLDERS.find((f) => f.id === activeFolder)?.label ?? 'Inbox';

  const handleOpenThread = (id: string) => {
    if (isCompact) {
      setCompactDraftId(null);
      markEmailThreadsRead([id], false);
      setOpenThreadId(id);
    } else {
      openEmailThread(id);
    }
  };

  const handleCompose = () => {
    const targetMailboxId = activeMailboxId === 'all' ? undefined : activeMailboxId;
    if (isCompact) {
      const id = openComposeDraft({
        leadId: selectedLead?.id,
        mailboxId: targetMailboxId,
        to: selectedLead?.emails[0] ? [selectedLead.emails[0]] : [],
        windowState: 'inline',
        stayOnCurrentPage: true,
      });
      setCompactDraftId(id);
      setOpenThreadId(null);
      setDrawerOpen(false);
    } else {
      openComposeDraft({
        mailboxId: targetMailboxId,
        windowState: 'floating',
      });
    }
  };

  const handleOpenDraft = (draftId: string) => {
    if (isCompact) {
      setCompactDraftId(draftId);
      setOpenThreadId(null);
    } else {
      openExistingDraft(draftId, 'floating');
    }
  };

  const handleRefresh = () => {
    setSyncing(true);
    if (activeMailboxId === 'all') {
      mailboxes.forEach((m) => syncMailbox(m.id));
    } else if (activeMailboxId) {
      syncMailbox(activeMailboxId);
    }
    window.setTimeout(() => setSyncing(false), 500);
  };

  const toggleSelect = (id: string, e: React.MouseEvent | React.ChangeEvent) => {
    e.stopPropagation();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === visibleThreads.length && visibleThreads.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visibleThreads.map((t) => t.id)));
    }
  };

  const selectedArr = Array.from(selectedIds);
  const anyUnreadSelected = selectedArr.some(
    (id) => visibleThreads.find((t) => t.id === id)?.unread
  );

  const showListPane = isCompact
    ? !activeThread && !compactDraft
    : splitMode !== 'none' || !activeThread;
  const showReadPane = isCompact
    ? Boolean(activeThread) && !compactDraft
    : splitMode !== 'none' || Boolean(activeThread);

  const getFolderTag = (t: EmailThread) => {
    if (t.folder === 'inbox') return 'Inbox';
    if (t.folder === 'sent') return 'Sent';
    if (t.folder === 'snoozed') return 'Snoozed';
    if (t.folder === 'scheduled') return 'Scheduled';
    if (t.folder === 'spam') return 'Spam';
    if (t.folder === 'trash') return 'Trash';
    return 'Archive';
  };

  const renderSidebarContent = () => (
    <div className="gm-side-inner">
      <div className="gm-compose-wrap">
        <button type="button" className="gm-compose" onClick={handleCompose} title="Compose email">
          <PenLine className="h-5 w-5 shrink-0" />
          {(!railCollapsed || isCompact) && <span>Compose</span>}
        </button>
      </div>

      <nav className="gm-navlist scroll" aria-label="Mail folders">
        {PORTED_EMAIL_FOLDERS.map((f) => {
          const Icon = f.icon;
          const active = activeFolder === f.id;
          const count = getFolderBadgeCount(f.id);
          return (
            <React.Fragment key={f.id}>
              {f.dividerBefore && <div className="gm-side-rule" />}
              <button
                type="button"
                className={`gm-nav ${active ? 'on' : ''}`}
                title={f.label}
                onClick={() => {
                  setActiveFolder(f.id);
                  setCompactDraftId(null);
                  setOpenThreadId(null);
                  if (isCompact) setDrawerOpen(false);
                }}
              >
                <Icon className="gm-nav-ic" />
                {(!railCollapsed || isCompact) && (
                  <>
                    <span className="gm-nav-name">{f.label}</span>
                    {count > 0 && <b className="num">{count}</b>}
                  </>
                )}
              </button>
            </React.Fragment>
          );
        })}

        {(!railCollapsed || isCompact) && (
          <>
            <div className="gm-side-head">
              <span>Accounts</span>
              <button
                type="button"
                className="gm-ib xs"
                title="Manage email accounts"
                onClick={() => setActiveModal('mailboxSettings')}
              >
                <Settings />
              </button>
            </div>
            <div className="gm-accts">
              <button
                type="button"
                className={`gm-acct ${activeMailboxId === 'all' ? 'on' : ''}`}
                title="All connected accounts"
                onClick={() => {
                  setSelectedMailboxId('all');
                  setOpenThreadId(null);
                  if (isCompact) setDrawerOpen(false);
                }}
              >
                <Users className="gm-nav-ic" />
                <span className="gm-nav-name">All accounts</span>
                {getMailboxUnreadCount('all') > 0 && (
                  <b className="num">{getMailboxUnreadCount('all')}</b>
                )}
              </button>

              {mailboxes.map((mb) => {
                const unread = getMailboxUnreadCount(mb.id);
                const isSelectedAcct = activeMailboxId === mb.id;
                return (
                  <button
                    key={mb.id}
                    type="button"
                    className={`gm-acct ${isSelectedAcct ? 'on' : ''}`}
                    title={mb.email}
                    onClick={() => {
                      setSelectedMailboxId(mb.id);
                      setOpenThreadId(null);
                      if (isCompact) setDrawerOpen(false);
                    }}
                  >
                    <span className="gm-nav-name">{mb.email}</span>
                    {unread > 0 && <b className="num">{unread}</b>}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </nav>


    </div>
  );

  return (
    <div
      className={`gm ${isCompact ? 'compact' : ''} ${isCompact && drawerOpen ? 'drawer' : ''}`}
      data-mode={mode}
      data-split={isCompact ? 'none' : splitMode}
      data-density={density}
      data-collapsed={(!isCompact && railCollapsed) || undefined}
    >
      {/* Header Bar */}
      <header className="gm-head">
        <div className="gm-head-left">
          <button
            type="button"
            className="gm-ib"
            aria-label={isCompact ? 'Open mail menu' : 'Toggle mail sidebar'}
            title={isCompact ? 'Folders and accounts' : 'Toggle sidebar'}
            aria-expanded={isCompact ? drawerOpen : !railCollapsed}
            onClick={() => {
              if (isCompact) setDrawerOpen((v) => !v);
              else setRailCollapsed((v) => !v);
            }}
          >
            <MenuIcon />
          </button>
            <div className="gm-tracker-anchor">
              <button
                type="button"
                className="gm-ib gm-bell-btn"
                aria-label="Tracked email opens"
                title="Mailsuite tracked email opens"
                aria-expanded={opensPopOpen}
                onClick={() => {
                  setAdvOpen(false);
                  setOpensPopOpen((v) => !v);
                }}
              >
                <MailsuiteBellIcon />
                {recentOpens.length > 0 && <span className="gm-count num">{recentOpens.length}</span>}
              </button>

              {opensPopOpen && (
                <div className="gm-flyout gm-tracker-flyout" style={{ width: 300 }}>
                  <div className="gm-fly-head">
                    <span>Email Opens</span>
                    <span className="num text-[length:calc(12px_+_var(--type-adjust))] text-[var(--ink-3)]">{recentOpens.length} tracked</span>
                  </div>
                  {recentOpens.length === 0 ? (
                    <div className="px-4 py-5 text-[length:calc(13px_+_var(--type-adjust))] text-[var(--ink-3)]">No tracked opens yet.</div>
                  ) : (
                    recentOpens.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="gm-fly-item"
                        onClick={() => {
                          setActiveFolder('tracked');
                          handleOpenThread(item.threadId);
                          setOpensPopOpen(false);
                        }}
                      >
                        <MailsuiteDoubleCheckIcon className="h-4 w-5 gm-fly-item-ic" />
                        <span className="gm-fly-item-txt">
                          <b>{item.recipient}</b> opened {item.openCount}x
                          <small className="truncate">
                            {item.subject} · {item.lastOpenedAt}
                          </small>
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

        </div>

        <div className="gm-search-wrap">
          <div className="gm-search">
            <Search className="gm-search-ic" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isCompact ? 'Search mail' : `Search in ${folderLabel.toLowerCase()}`}
              aria-label="Search email"
            />
            {searchQuery && (
              <button
                type="button"
                className="gm-ib xs"
                aria-label="Clear search"
                onClick={() => setSearchQuery('')}
              >
                <X />
              </button>
            )}
            <button
              type="button"
              className="gm-ib sm"
              aria-pressed={hasAdv || advOpen}
              aria-label="Advanced search"
              title="Show search options"
              onClick={() => {
                setOpensPopOpen(false);
                setAdvOpen((v) => !v);
              }}
            >
              <SlidersHorizontal />
            </button>
          </div>

            {advOpen && (
              <div className="gm-adv" role="dialog" aria-label="Advanced email search">
                <div className="gm-adv-grid">
                  <label className="gm-adv-row">
                    <span>Show</span>
                    <select aria-label="Filter emails" value={quickChip} onChange={e => { setQuickChip(e.target.value as QuickChip); setSelectedIds(new Set()); }}>
                      <option value="all">All emails</option><option value="unread">Unread</option><option value="starred">Starred</option><option value="attach">Has attachment</option><option value="tracked">Tracked</option>
                    </select>
                  </label>
                  <label className="gm-adv-row">
                    <span>From</span>
                    <input
                      value={adv.from}
                      onChange={(e) => setAdv((a) => ({ ...a, from: e.target.value }))}
                      placeholder="Sender name or email"
                    />
                  </label>
                  <label className="gm-adv-row">
                    <span>To</span>
                    <input
                      value={adv.to}
                      onChange={(e) => setAdv((a) => ({ ...a, to: e.target.value }))}
                      placeholder="Recipient email"
                    />
                  </label>
                  <label className="gm-adv-row">
                    <span>Subject</span>
                    <input
                      value={adv.subject}
                      onChange={(e) => setAdv((a) => ({ ...a, subject: e.target.value }))}
                      placeholder="Subject text"
                    />
                  </label>
                  <label className="gm-adv-row">
                    <span>Has the words</span>
                    <input
                      value={adv.words}
                      onChange={(e) => setAdv((a) => ({ ...a, words: e.target.value }))}
                      placeholder="Keywords in body"
                    />
                  </label>
                  <label className="gm-adv-row">
                    <span>Doesn't have</span>
                    <input
                      value={adv.exclude}
                      onChange={(e) => setAdv((a) => ({ ...a, exclude: e.target.value }))}
                      placeholder="Exclude words"
                    />
                  </label>
                  <label className="check-row mt-1">
                    <input
                      type="checkbox"
                      checked={adv.hasAttach}
                      onChange={(e) => setAdv((a) => ({ ...a, hasAttach: e.target.checked }))}
                    />
                    <span>Has attachment</span>
                  </label>
                </div>
                <div className="gm-adv-foot">
                  <button type="button" className="gm-btn" onClick={() => { setAdv(EMPTY_ADV); setQuickChip('all'); setSearchQuery(''); setSelectedIds(new Set()); }}>
                    Reset
                  </button>
                  <button type="button" className="gm-btn primary" onClick={() => setAdvOpen(false)}>
                    Search
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="gm-head-right">

            <button
              type="button"
              className="gm-ib"
              aria-label="Email settings"
              title="Email accounts & settings"
              onClick={() => setActiveModal('mailboxSettings')}
            >
              <Settings />
            </button>

            {isCompact && onOpenContacts && (
              <button
                type="button"
                className="gm-ib"
                aria-label="Contacts directory"
                title="Contacts directory"
                onClick={onOpenContacts}
              >
                <Users />
              </button>
            )}

            {isCompact && <Menu label="Switch email account" width={250} icon={<ChevronDown/>} className="gm-ib" items={[{label:'All accounts',checked:activeMailboxId==='all',onSelect:()=>{setSelectedMailboxId('all');setOpenThreadId(null)}},...mailboxes.map(m=>({label:m.email,checked:activeMailboxId===m.id,onSelect:()=>{setSelectedMailboxId(m.id);setOpenThreadId(null)}}))]}/>}
            {isCompact && (
              <Menu
                label="New communication"
                icon={<SquarePen />}
                width={196}
                className="gm-ib"
                items={[
                  {
                    label: 'New Email',
                    icon: <Mail />,
                    onSelect: handleCompose,
                  },
                  ...(onNewCommunication
                    ? [
                        {
                          label: 'New SMS',
                          icon: <MessageSquare />,
                          onSelect: () => onNewCommunication('sms'),
                        },
                        {
                          label: 'New WhatsApp',
                          icon: <MessageCircle />,
                          onSelect: () => onNewCommunication('whatsapp'),
                        },
                      ]
                    : []),
                ]}
              />
            )}
          </div>
      </header>

      {/* Body: Left Sidebar (slide-over drawer in compact mode) + White Gmail Card */}
      <div className="gm-body">
        {isCompact && <div className="gm-scrim" onClick={() => setDrawerOpen(false)} />}
        <aside
          className="gm-side"
          data-collapsed={(!isCompact && railCollapsed) || undefined}
          aria-label="Mail navigation"
        >
          {renderSidebarContent()}
        </aside>

        <div className="gm-card">
          {/* Compact pane composer inside Panel 3 */}
          {isCompact && compactDraft && (
            <div className="gc-pane">
              <div className="gm-compact-compose-bar">
                <span className="truncate text-[length:calc(13.5px_+_var(--type-adjust))] font-medium text-[var(--ink-1)]">
                  {compactDraft.subject.trim() || 'New Message'}
                </span>
                <button
                  type="button"
                  className="gm-link ml-auto"
                  onClick={() => {
                    setActivePage('Email');
                    openExistingDraft(compactDraft.id, 'floating');
                  }}
                >
                  Pop out
                </button>
                <button
                  type="button"
                  className="gm-ib xs"
                  onClick={() => {
                    saveAndCloseDraft(compactDraft.id);
                    setCompactDraftId(null);
                  }}
                  title="Close compose"
                  aria-label="Close compose"
                >
                  <X />
                </button>
              </div>
              <SharedEmailComposer draft={compactDraft} variant="pane" compactInline />
            </div>
          )}

          <div className="gm-panes" data-split={isCompact ? 'none' : splitMode}>
            {/* List Pane */}
            {showListPane && (
              <section className="gm-listpane" aria-label={`${folderLabel} messages`}>
                {isCompact ? (
                  <>
                    <div className="gm-bar">
                      <button
                        type="button"
                        className="gm-ib sm"
                        title="Refresh"
                        aria-label="Refresh mailbox"
                        onClick={handleRefresh}
                      >
                        <RefreshCw className={syncing ? 'animate-spin' : ''} />
                      </button>
                      <span className="flex-1" />
                      <span className="gm-range num">
                        {activeFolder === 'drafts'
                          ? `${visibleDrafts.length} ${visibleDrafts.length === 1 ? 'draft' : 'drafts'}`
                          : visibleThreads.length === 0
                            ? '0-0 of 0'
                            : `1-${visibleThreads.length} of ${visibleThreads.length}`}
                      </span>
                      <button
                        type="button"
                        className="gm-ib xs"
                        disabled
                        aria-label="Newer"
                      >
                        <ChevronLeft />
                      </button>
                      <button
                        type="button"
                        className="gm-ib xs"
                        disabled
                        aria-label="Older"
                      >
                        <ChevronRight />
                      </button>
                      <button
                        type="button"
                        className="gm-ib xs"
                        title="Open full Email page"
                        aria-label="Open full Email page"
                        onClick={() => setActivePage('Email')}
                      >
                        <Columns2 />
                      </button>
                    </div>
                    <div className="gm-title relative">
                      <button
                        type="button"
                        className="gm-folderbtn"
                        aria-expanded={folderDropOpen}
                        onClick={() => setFolderDropOpen((v) => !v)}
                      >
                        <span>{folderLabel}</span>
                        <ChevronDown className="h-3.5 w-3.5 text-[var(--ink-2)]" />
                      </button>
                      <small>
                        {activeMailbox ? activeMailbox.email : 'All accounts'}
                      </small>

                      {folderDropOpen && (
                        <div className="gm-flyout" style={{ top: '100%', left: 8, right: 'auto', width: 224 }}>
                          {PORTED_EMAIL_FOLDERS.map((f) => {
                            const Icon = f.icon;
                            const count = getFolderBadgeCount(f.id);
                            return (
                              <button
                                key={f.id}
                                type="button"
                                className="menu-item"
                                aria-checked={activeFolder === f.id}
                                onClick={() => {
                                  setActiveFolder(f.id);
                                  setOpenThreadId(null);
                                  setCompactDraftId(null);
                                  setFolderDropOpen(false);
                                }}
                              >
                                <Icon />
                                <span className="flex-1 truncate">{f.label}</span>
                                {count > 0 && <span className="hint">{count}</span>}
                              </button>
                            );
                          })}
                          {mailboxes.length > 0 && (
                            <>
                              <div className="my-1 border-t border-[var(--line-soft)]" />
                              <button
                                type="button"
                                className="menu-item"
                                aria-checked={activeMailboxId === 'all'}
                                onClick={() => {
                                  setSelectedMailboxId('all');
                                  setOpenThreadId(null);
                                  setFolderDropOpen(false);
                                }}
                              >
                                <Users />
                                <span className="flex-1 truncate">All accounts</span>
                              </button>
                              {mailboxes.map((mb) => (
                                <button
                                  key={mb.id}
                                  type="button"
                                  className="menu-item"
                                  aria-checked={activeMailboxId === mb.id}
                                  onClick={() => {
                                    setSelectedMailboxId(mb.id);
                                    setOpenThreadId(null);
                                    setFolderDropOpen(false);
                                  }}
                                >
                                  <Mail />
                                  <span className="flex-1 truncate">{mb.email}</span>
                                </button>
                              ))}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  /* Full-Mode Action Bar (.gm-bar) */
                  <div className="gm-bar">
                    {activeFolder !== 'drafts' && (
                      <label className="gm-selall">
                        <input
                          type="checkbox"
                          checked={visibleThreads.length > 0 && selectedIds.size === visibleThreads.length}
                          onChange={toggleSelectAll}
                          aria-label="Select all emails"
                        />
                      </label>
                    )}

                    {selectedIds.size > 0 && activeFolder !== 'drafts' ? (
                      <>
                        <span className="gm-selcount num">{selectedIds.size}</span>
                        <button
                          type="button"
                          className="gm-ib sm"
                          title={anyUnreadSelected ? 'Mark as read' : 'Mark as unread'}
                          onClick={() => {
                            markEmailThreadsRead(selectedArr, !anyUnreadSelected);
                            setSelectedIds(new Set());
                          }}
                        >
                          <MailOpen />
                        </button>
                        {activeFolder === 'trash' || activeFolder === 'spam' ? (
                          <button
                            type="button"
                            className="gm-ib sm"
                            title="Restore to Inbox"
                            onClick={() => {
                              restoreEmailThreadsFromTrash(selectedArr);
                              setSelectedIds(new Set());
                            }}
                          >
                            <RotateCcw />
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="gm-ib sm"
                            title="Archive"
                            onClick={() => {
                              moveEmailThreadsToFolder(selectedArr, 'archived');
                              setSelectedIds(new Set());
                            }}
                          >
                            <Archive />
                          </button>
                        )}
                        {activeFolder !== 'spam' && (
                          <button
                            type="button"
                            className="gm-ib sm"
                            title="Report spam"
                            onClick={() => {
                              moveEmailThreadsToFolder(selectedArr, 'spam');
                              setSelectedIds(new Set());
                            }}
                          >
                            <ShieldAlert />
                          </button>
                        )}
                        <button
                          type="button"
                          className="gm-ib sm"
                          data-tone="danger"
                          title={activeFolder === 'trash' ? 'Delete permanently' : 'Delete'}
                          onClick={() => {
                            if (activeFolder === 'trash') permanentlyDeleteEmailThreads(selectedArr);
                            else moveEmailThreadsToFolder(selectedArr, 'trash');
                            setSelectedIds(new Set());
                          }}
                        >
                          <Trash2 />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="gm-ib sm"
                        title="Refresh"
                        aria-label="Refresh mailbox"
                        onClick={handleRefresh}
                      >
                        <RefreshCw className={syncing ? 'animate-spin' : ''} />
                      </button>
                    )}

                    <span className="flex-1" />

                    <span className="gm-range num">
                      {activeFolder === 'drafts'
                        ? `${visibleDrafts.length} ${visibleDrafts.length === 1 ? 'draft' : 'drafts'}`
                        : visibleThreads.length === 0
                          ? '0'
                          : `1-${visibleThreads.length} of ${visibleThreads.length}`}
                    </span>

                    <div className="gm-split-grp" role="group" aria-label="Reading pane layout">
                      <button
                        type="button"
                        className="gm-ib xs"
                        aria-pressed={splitMode === 'none'}
                        title="No split (Single-line list)"
                        onClick={() => setSplitMode('none')}
                      >
                        <Square />
                      </button>
                      <button
                        type="button"
                        className="gm-ib xs"
                        aria-pressed={splitMode === 'vertical'}
                        title="Right of inbox"
                        onClick={() => setSplitMode('vertical')}
                      >
                        <Columns2 />
                      </button>
                      <button
                        type="button"
                        className="gm-ib xs"
                        aria-pressed={splitMode === 'horizontal'}
                        title="Below inbox"
                        onClick={() => setSplitMode('horizontal')}
                      >
                        <Rows2 />
                      </button>
                    </div>

                    <select
                      className="gm-density-sel"
                      aria-label="List density"
                      value={density}
                      onChange={(e) => setDensity(e.target.value as DensityMode)}
                    >
                      <option value="default">Default</option>
                      <option value="comfortable">Comfortable</option>
                      <option value="compact">Compact</option>
                    </select>
                  </div>
                )}

                {/* Scrollable Email Rows */}
                <div ref={listRef} className="gm-rows scroll" tabIndex={0} aria-label="Email messages">
                  {activeFolder === 'drafts' ? (
                    visibleDrafts.length === 0 ? (
                      <div className="gm-read-empty">
                        <FileEdit className="h-9 w-9 text-[var(--dim)]" />
                        <div>No saved drafts</div>
                      </div>
                    ) : (
                      visibleDrafts.map((draft) => {
                        const preview = draft.bodyText.replace(/\s+/g, ' ').trim();
                        return (
                          <div
                            key={draft.id}
                            role="button"
                            tabIndex={0}
                            className="gm-row"
                            onClick={() => handleOpenDraft(draft.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleOpenDraft(draft.id);
                              }
                            }}
                          >
                            <div className="gm-row-from">
                              <span className="gm-draft-lbl">Draft</span>
                              <span className="gm-row-names">{draft.to[0] || 'No recipient'}</span>
                            </div>
                            <div className="gm-row-main">
                              <span className="gm-row-subj">
                                {draft.subject.trim() || '(no subject)'}
                              </span>
                              {preview && <span className="gm-row-snip">{preview}</span>}
                            </div>
                            <span className="gm-row-date num">{draft.updatedTimeLabel}</span>
                            <button
                              type="button"
                              className="gm-ib xs ml-1"
                              title="Discard draft"
                              onClick={(e) => {
                                e.stopPropagation();
                                discardDraft(draft.id);
                              }}
                            >
                              <Trash2 />
                            </button>
                          </div>
                        );
                      })
                    )
                  ) : visibleThreads.length === 0 ? (
                    <div className="gm-read-empty">
                      <Inbox className="h-9 w-9 text-[var(--dim)]" />
                      <div>Nothing in {folderLabel}</div>
                    </div>
                  ) : (
                    visibleThreads.map((thread) => {
                      const isSelected = activeThread?.id === thread.id;
                      const isChecked = selectedIds.has(thread.id);
                      const latest = getLatestMessage(thread);
                      const tracking = getThreadTrackingSummary(thread);
                      const sender =
                        activeFolder === 'sent' ||
                        activeFolder === 'tracked' ||
                        activeFolder === 'scheduled'
                          ? `To: ${latest?.to[0] ?? 'Recipient'}`
                          : latest?.direction === 'out' && thread.messages.length === 1
                            ? `To: ${latest.to[0]}`
                            : latest?.fromName ?? 'Unknown sender';
                      const snippet = latest?.bodyText.replace(/\s+/g, ' ').trim() ?? '';
                      const hasAtt = threadHasAttachments(thread);
                      const isTrackedSent = Boolean(
                        tracking && tracking.sendState === 'sent'
                      );

                      const rowClasses = [
                        'gm-row',
                        thread.unread ? 'unread' : '',
                        isChecked ? 'sel' : '',
                        isSelected ? 'open' : '',
                      ]
                        .filter(Boolean)
                        .join(' ');

                      return (
                        <div
                          key={thread.id}
                          role="button"
                          tabIndex={0}
                          className={rowClasses}
                          onClick={() => handleOpenThread(thread.id)}
                          onKeyDown={(e) => {
                            if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                              e.preventDefault();
                              handleOpenThread(thread.id);
                            }
                          }}
                        >
                          <label className="gm-row-check" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => toggleSelect(thread.id, e)}
                              aria-label={`Select ${thread.subject}`}
                            />
                          </label>

                          <div className="gm-row-from">
                            {isTrackedSent && tracking && (
                              <ThreadTrackingCheck tracking={tracking} />
                            )}
                            <span className="gm-row-names">{sender}</span>
                            {thread.messages.length > 1 && (
                              <span className="gm-n num">{thread.messages.length}</span>
                            )}
                          </div>

                          <div className="gm-row-main">
                            {activeFolder !== 'inbox' && activeFolder !== 'all' && (
                              <span className="gm-label">{getFolderTag(thread)}</span>
                            )}
                            <span className="gm-row-subj">{thread.subject}</span>
                            {snippet && <span className="gm-row-snip">{snippet}</span>}
                          </div>

                          {hasAtt && (
                            <span className="gm-row-clip" title="Has attachment">
                              <Paperclip />
                            </span>
                          )}

                          <span className="gm-row-date num">{thread.lastTime}</span>

                          <div className="gm-row-hover" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              className="gm-ib xs"
                              title="Archive"
                              onClick={() => moveEmailThreadsToFolder([thread.id], 'archived')}
                            >
                              <Archive />
                            </button>
                            <button
                              type="button"
                              className="gm-ib xs"
                              title={thread.unread ? 'Mark as read' : 'Mark as unread'}
                              onClick={() => markEmailThreadsRead([thread.id], !thread.unread)}
                            >
                              <MailOpen />
                            </button>
                            <button
                              type="button"
                              className="gm-ib xs"
                              data-tone="danger"
                              title="Delete"
                              onClick={() => moveEmailThreadsToFolder([thread.id], 'trash')}
                            >
                              <Trash2 />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>
            )}

            {/* Reading Pane */}
            {showReadPane && (
              <section className="gm-readpane" aria-label="Email reading pane">
                {activeThread ? (
                  <>
                    <div className="gm-bar gm-reader-actions">
                      {(isCompact || splitMode === 'none') && (
                        <button
                          type="button"
                          className="gm-ib sm gm-back"
                          aria-label="Back to list"
                          title="Back"
                          onClick={() => setOpenThreadId(null)}
                        >
                          <ArrowLeft />
                        </button>
                      )}
                      {activeThread.folder === 'trash' || activeThread.folder === 'spam' ? (
                        <button
                          type="button"
                          className="gm-ib sm"
                          title="Restore to Inbox"
                          onClick={() => {
                            restoreEmailThreadsFromTrash([activeThread.id]);
                            setOpenThreadId(null);
                          }}
                        >
                          <RotateCcw />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="gm-ib sm"
                          title="Archive"
                          onClick={() => {
                            moveEmailThreadsToFolder([activeThread.id], 'archived');
                            setOpenThreadId(null);
                          }}
                        >
                          <Archive />
                        </button>
                      )}
                      <button
                        type="button"
                        className="gm-ib sm"
                        data-tone="danger"
                        title={activeThread.folder === 'trash' ? 'Delete permanently' : 'Delete'}
                        onClick={() => {
                          if (activeThread.folder === 'trash') {
                            permanentlyDeleteEmailThreads([activeThread.id]);
                          } else {
                            moveEmailThreadsToFolder([activeThread.id], 'trash');
                          }
                          setOpenThreadId(null);
                        }}
                      >
                        <Trash2 />
                      </button>
                      <Menu label="More email actions" className="gm-ib sm" width={225} items={[
                        { label: activeThread.unread ? 'Mark as read' : 'Mark as unread', icon: <MailOpen />, onSelect: () => {
                          markEmailThreadsRead([activeThread.id], !activeThread.unread);
                          showToast(activeThread.unread ? 'Marked as read' : 'Marked as unread');
                        } },
                        { label: activeThread.starred ? 'Remove star' : 'Add star', icon: <Star />, onSelect: () => toggleEmailThreadStar(activeThread.id) },
                        ...(activeThread.folder !== 'spam' ? [{ label: 'Report spam', icon: <ShieldAlert />, onSelect: () => {
                          moveEmailThreadsToFolder([activeThread.id], 'spam'); setOpenThreadId(null);
                        } }] : []),
                      ]} />

                      <span className="flex-1" />

                      {isCompact ? (
                        <button
                          type="button"
                          className="gm-link"
                          onClick={() => {
                            openEmailThread(activeThread.id);
                            setActivePage('Email');
                          }}
                        >
                          Open full page
                        </button>
                      ) : (
                        visibleThreads.length > 0 &&
                        activeIndex >= 0 && (
                          <div className="flex items-center gap-0.5">
                            <span className="gm-range num">
                              {activeIndex + 1} of {visibleThreads.length}
                            </span>
                            <button
                              type="button"
                              className="gm-ib xs"
                              disabled={activeIndex <= 0}
                              aria-label="Newer email"
                              onClick={() => {
                                const prev = visibleThreads[activeIndex - 1];
                                if (prev) handleOpenThread(prev.id);
                              }}
                            >
                              <ChevronLeft />
                            </button>
                            <button
                              type="button"
                              className="gm-ib xs"
                              disabled={activeIndex >= visibleThreads.length - 1}
                              aria-label="Older email"
                              onClick={() => {
                                const next = visibleThreads[activeIndex + 1];
                                if (next) handleOpenThread(next.id);
                              }}
                            >
                              <ChevronRight />
                            </button>
                          </div>
                        )
                      )}
                    </div>

                    <EmailThreadViewer
                      thread={activeThread}
                      compact={isCompact}
                      hideTopActions
                      onAfterMove={() => setOpenThreadId(null)}
                    />
                  </>
                ) : (
                  <div className="gm-read-empty">
                    <Mail className="h-10 w-10 text-[var(--line-strong)]" />
                    <div className="font-medium text-[var(--muted)]">
                      {activeFolder === 'drafts'
                        ? 'Select a draft to continue writing'
                        : 'Select a conversation to read'}
                    </div>
                  </div>
                )}
              </section>
            )}
          </div>
        </div>
        {isCompact && !activeThread && !compactDraft && (
          <button type="button" className="gm-fab" onClick={handleCompose} title="Compose email">
            <PenLine />
            <span>Compose</span>
          </button>
        )}
      </div>
    </div>
  );
}
