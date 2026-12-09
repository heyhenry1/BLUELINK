import { useRememberedScroll } from "../../components/useRememberedScroll";
import { resolveVariables, leadVariableValues } from '../../services/variables';
import { VariablePicker } from '../../components/VariablePicker';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUp,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  CornerUpLeft,
  Mail,
  MessageCircle,
  MessageSquare,
  Paperclip,
  Phone,
  PhoneMissed,
  Plus,
  Smile,
  Sparkles,
  SquarePen,
  Users,
  X,
} from 'lucide-react';
import { useCrm } from '../../app/store';
import type { AttachmentItem, CommTab, CommThread, MessageChannel } from '../../types/crm';
import {
  computeSmsSegments,
  formatBytesCompact,
  getLatestMessage,
  validateAttachmentFile,
} from '../../utils/emailUtils';
import { formatPhoneUS, getOwnerFullName } from '../../utils/formatters';
import { AiComposePopover } from '../email/AiComposePopover';
import {
  MailsuiteDoubleCheckIcon,
  MailsuiteSingleCheckIcon,
} from '../email/GmailIcons';
import { motion } from 'motion/react';
import { UnifiedEmailWorkspace } from '../email/UnifiedEmailWorkspace';
import { Menu, Popover, Segmented } from '../../ui';

const QUICK_EMOJIS = ['\u{1F44D}', '\u2705', '\u{1F4C4}', '\u{1F4DE}', '\u{1F64F}', '\u{1F44B}'];

const SMS_TEMPLATES = [
  {
    id: 'sms-tpl-1',
    label: 'Request MTD statement',
    text: 'Hi, checking in on your latest MTD bank activity printout so we can finalize your review today.',
  },
  {
    id: 'sms-tpl-2',
    label: 'Confirm quick call',
    text: 'Do you have 5 minutes today for a quick call to walk through your funding options?',
  },
];

interface ContactEntry {
  leadId: string;
  firstName: string;
  lastName: string;
  owner: string;
  company: string;
  mobiles: string[];
  landlines: string[];
  emails: string[];
}

function shortenPreview(text: string, max = 38): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 3).trimEnd()}...`;
}

export function CommunicationsPanel({ focusAction }: { focusAction?: React.ReactNode } = {}) {
  const {
    settings,
    leads,
    selectedLead,
    threads,
    emailThreads,
    commTab,
    setCommTab,
    selectedLeadOnly,
    setSelectedLeadOnly,
    activeThreadId,
    setActiveThreadId,
    setCommActiveEmailThreadId,
    commViewMode,
    setCommViewMode,
    drafts,
    setDraft,
    sendMessageToThread,
    openOrStartMessageThread,
    toggleThreadRead,
    openComposeDraft,
    populateDialer,
    selectLead,
    showToast,
  } = useCrm();

  const [msgChannel, setMsgChannel] = useState<MessageChannel>(settings.defaultCommChannel);
  useEffect(()=>setMsgChannel(settings.defaultCommChannel),[settings.defaultCommChannel]);
  const [callsFilter, setCallsFilter] = useState<'all' | 'missed'>('all');
  const [activeContactId, setActiveContactId] = useState<string | null>(null);
  const listScroll = useRememberedScroll(`comm:${commTab}:${msgChannel}:${callsFilter}:${commViewMode}:${selectedLeadOnly ? selectedLead?.id : "all"}:${activeContactId ?? ""}`);
  const [pendingEmailOpenId, setPendingEmailOpenId] = useState<string | null>(null);

  const [replyTo, setReplyTo] = useState<{ id: string; sender: string; preview: string } | null>(null);
  const [pendingAttachments, setPendingAttachments] = useState<AttachmentItem[]>([]);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [smsAiOpen, setSmsAiOpen] = useState(false);

  // Keep the new-message form in the same persistent draft store as open conversations.
  const newMsgChannel: MessageChannel = drafts['@new-message:channel'] === 'whatsapp' ? 'whatsapp' : 'sms';
  const newMsgRecipient = drafts['@new-message:recipient'] ?? '';
  const newMsgText = drafts['@new-message:body'] ?? '';
  const setNewMsgChannel = (value: MessageChannel) => setDraft('@new-message:channel', value);
  const setNewMsgRecipient = (value: string) => setDraft('@new-message:recipient', value);
  const setNewMsgText = (value: string) => setDraft('@new-message:body', value);

  const messageBodyRef = useRef<HTMLTextAreaElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) ?? null,
    [threads, activeThreadId]
  );

  useEffect(() => {
    if (commViewMode === 'thread' && activeThread) {
      if (activeThread.kind === 'whatsapp') setMsgChannel('whatsapp');
      else if (activeThread.kind === 'sms') setMsgChannel('sms');
    }
  }, [commViewMode, activeThread]);

  useEffect(() => {
    if (commViewMode === 'thread' && activeThread) {
      chatEndRef.current?.scrollIntoView({ behavior: 'auto' });
    }
  }, [commViewMode, activeThread?.id, activeThread?.messages?.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEmojiOpen(false);
        setSmsAiOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const activeThreadLead = useMemo(() => {
    if (!activeThread) return selectedLead;
    return leads.find((l) => l.id === activeThread.leadId) ?? selectedLead;
  }, [activeThread, leads, selectedLead]);

  const unreadMsgCount = useMemo(
    () => threads.filter((t) => (t.kind === 'sms' || t.kind === 'whatsapp') && t.unread).length,
    [threads]
  );
  const missedCallsCount = useMemo(
    () =>
      threads.filter(
        (t) => t.kind === 'call' && (t.unread || (t.calls ?? []).some((c) => c.direction === 'missed'))
      ).length,
    [threads]
  );
  const unreadEmailCount = useMemo(
    () => emailThreads.filter((e) => e.folder === 'inbox' && e.unread).length,
    [emailThreads]
  );

  type AllFeedItem =
    | { kind: 'comm'; sortTs: number; thread: CommThread }
    | {
        kind: 'email';
        sortTs: number;
        emailThreadId: string;
        leadId?: string;
        sender: string;
        subject: string;
        preview: string;
        time: string;
        unread: boolean;
      };

  const allFeed = useMemo<AllFeedItem[]>(() => {
    const items: AllFeedItem[] = [];

    threads.forEach((t) => {
      if (t.kind === 'email') return;
      if (selectedLeadOnly && selectedLead && t.leadId !== selectedLead.id) return;
      items.push({ kind: 'comm', sortTs: t.sortTimestamp, thread: t });
    });

    emailThreads.forEach((eth) => {
      if (eth.folder === 'trash' || eth.folder === 'spam') return;
      if (selectedLeadOnly && selectedLead && eth.leadId !== selectedLead.id) return;
      const latest = getLatestMessage(eth);
      const sender = latest?.fromName || 'Unknown sender';
      const preview = latest?.bodyText.replace(/\s+/g, ' ').trim() || '';
      items.push({
        kind: 'email',
        sortTs: eth.sortTimestamp,
        emailThreadId: eth.id,
        leadId: eth.leadId,
        sender,
        subject: eth.subject,
        preview,
        time: eth.lastTime,
        unread: eth.unread,
      });
    });

    return items.sort((a, b) => b.sortTs - a.sortTs);
  }, [threads, emailThreads, selectedLeadOnly, selectedLead]);

  const visibleMessageThreads = useMemo(() => {
    return threads
      .filter((t) => {
        if (t.kind !== msgChannel) return false;
        if (selectedLeadOnly && selectedLead && t.leadId !== selectedLead.id) return false;
        return true;
      })
      .sort((a, b) => b.sortTimestamp - a.sortTimestamp);
  }, [threads, msgChannel, selectedLeadOnly, selectedLead]);

  const visibleCallThreads = useMemo(() => {
    return threads
      .filter((t) => {
        if (t.kind !== 'call') return false;
        if (selectedLeadOnly && selectedLead && t.leadId !== selectedLead.id) return false;
        if (callsFilter === 'missed') {
          const latest = t.calls?.[0];
          if (!latest || latest.direction !== 'missed') return false;
        }
        return true;
      })
      .sort((a, b) => b.sortTimestamp - a.sortTimestamp);
  }, [threads, callsFilter, selectedLeadOnly, selectedLead]);

  const groupedContacts = useMemo(() => {
    const list: ContactEntry[] = leads
      .map((l) => ({
        leadId: l.id,
        firstName: l.ownerFirstName,
        lastName: l.ownerLastName,
        owner: getOwnerFullName(l.ownerFirstName, l.ownerLastName),
        company: l.company,
        mobiles: l.mobiles,
        landlines: l.landlines,
        emails: l.emails,
      }))
      .sort((a, b) => (a.lastName || a.owner).localeCompare(b.lastName || b.owner));

    const groups = new Map<string, ContactEntry[]>();
    list.forEach((c) => {
      const source = (c.lastName || c.owner || '#')[0].toUpperCase();
      const key = /[A-Z]/.test(source) ? source : '#';
      const arr = groups.get(key) ?? [];
      arr.push(c);
      groups.set(key, arr);
    });
    return Array.from(groups.entries());
  }, [leads]);

  const activeContact = useMemo<ContactEntry | null>(() => {
    if (!activeContactId) return null;
    const l = leads.find((x) => x.id === activeContactId);
    if (!l) return null;
    return {
      leadId: l.id,
      firstName: l.ownerFirstName,
      lastName: l.ownerLastName,
      owner: getOwnerFullName(l.ownerFirstName, l.ownerLastName),
      company: l.company,
      mobiles: l.mobiles,
      landlines: l.landlines,
      emails: l.emails,
    };
  }, [activeContactId, leads]);

  const handleTabSwitch = (next: CommTab) => {
    setCommTab(next);
    setCommViewMode('list');
    setActiveThreadId(null);
    setCommActiveEmailThreadId(null);
    setActiveContactId(null);
    setReplyTo(null);
    setPendingAttachments([]);
    setEmojiOpen(false);
    setSmsAiOpen(false);
  };

  const handleBackToList = () => {
    if (commViewMode === 'contacts' && activeContactId) {
      setActiveContactId(null);
      return;
    }
    setCommViewMode('list');
    setActiveThreadId(null);
    setCommActiveEmailThreadId(null);
    setActiveContactId(null);
    setReplyTo(null);
    setPendingAttachments([]);
    setEmojiOpen(false);
    setSmsAiOpen(false);
  };

  const openCommThread = (thread: CommThread) => {
    if (thread.kind === 'sms' || thread.kind === 'whatsapp') {
      setMsgChannel(thread.kind);
    }
    setActiveThreadId(thread.id);
    setCommActiveEmailThreadId(null);
    if (thread.unread) toggleThreadRead(thread.id);
    setReplyTo(null);
    setPendingAttachments([]);
    setCommViewMode('thread');
  };

  const openEmailFromAllFeed = (emailThreadId: string) => {
    setCommTab('email');
    setPendingEmailOpenId(emailThreadId);
    setCommActiveEmailThreadId(emailThreadId);
  };

  const openNewMessage = (channel: MessageChannel) => {
    setNewMsgChannel(channel);
    if (!newMsgRecipient && !newMsgText) setNewMsgRecipient(selectedLead?.mobiles[0] ?? '');
    setCommViewMode('composeMessage');
  };

  const activeDraft = activeThread ? drafts[activeThread.id] ?? '' : '';
  const smsStats =
    activeThread && activeThread.kind === 'sms' && activeDraft.length > 0
      ? computeSmsSegments(activeDraft)
      : null;


  const handleSendChat = () => {
    if (!activeThread) return;
    if (!activeDraft.trim() && pendingAttachments.length === 0) return;
    const lead=leads.find(l=>l.id===activeThread.leadId);
    const resolved=resolveVariables(activeDraft,leadVariableValues(lead,settings.customVariables));
    if(resolved.missing.length){showToast(`Missing variable values: ${resolved.missing.join(', ')}`);return;}
    sendMessageToThread(
      activeThread.id,
      resolved.rendered,
      pendingAttachments.length > 0 ? pendingAttachments : undefined,
      replyTo ?? undefined
    );
    setReplyTo(null);
    setPendingAttachments([]);
    setEmojiOpen(false);
    setSmsAiOpen(false);
  };

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    const validAdded: AttachmentItem[] = [];
    Array.from(files).forEach((file, i) => {
      const check = validateAttachmentFile(file);
      if (!check.ok) {
        showToast(check.error || 'Unsupported file');
        return;
      }
      validAdded.push({
        id: `chat-att-${Date.now()}-${i}`,
        name: file.name,
        size: formatBytesCompact(file.size),
        sizeBytes: file.size,
        kind: file.type.startsWith('image/')
          ? 'image'
          : file.name.toLowerCase().endsWith('.pdf')
            ? 'pdf'
            : 'doc',
        uploadState: 'ready',
      });
    });
    if (validAdded.length > 0) {
      setPendingAttachments((prev) => [...prev, ...validAdded]);
    }
    e.target.value = '';
  };

  const handleStartNewMessage = (e: React.FormEvent) => {
    e.preventDefault();
    const formatted = formatPhoneUS(newMsgRecipient) || newMsgRecipient.trim();
    if (!formatted) return;
    const matched = leads.find(
      (l) => l.mobiles.includes(formatted) || l.landlines.includes(formatted)
    );
    const contactName = matched
      ? getOwnerFullName(matched.ownerFirstName, matched.ownerLastName)
      : formatted;
    const threadId = openOrStartMessageThread(matched?.id, contactName, formatted, newMsgChannel);
    if (newMsgText.trim()) {
      const prior = drafts[threadId] ?? '';
      setDraft(threadId, prior && prior !== newMsgText ? `${prior}\n\n${newMsgText}` : newMsgText);
    }
    setNewMsgText('');
    setNewMsgRecipient('');
  };

  const isWhatsAppOpen = commViewMode === 'thread' && activeThread?.kind === 'whatsapp';
  const isSmsOpen = commViewMode === 'thread' && activeThread?.kind === 'sms';
  const isCallOpen = commViewMode === 'thread' && activeThread?.kind === 'call';
  const isImessage = Boolean(isSmsOpen && activeThread?.service === 'imessage');

  const channelLabel = (kind: CommThread['kind'], service?: CommThread['service']) =>
    kind === 'whatsapp'
      ? 'WhatsApp'
      : kind === 'sms'
        ? service === 'imessage'
          ? 'iMessage'
          : 'SMS'
        : kind === 'call'
          ? 'Call'
          : 'Email';

  const navRootTitle =
    commTab === 'all'
      ? 'All'
      : commTab === 'calls'
        ? 'Calls'
        : msgChannel === 'whatsapp'
          ? 'WhatsApp'
          : 'Messages';

  const newCommMenuItems = [
    {
      label: 'New SMS',
      icon: <MessageSquare />,
      onSelect: () => openNewMessage('sms'),
    },
    {
      label: 'New WhatsApp',
      icon: <MessageCircle />,
      onSelect: () => openNewMessage('whatsapp'),
    },
    {
      label: 'New Email',
      icon: <Mail />,
      onSelect: () =>
        openComposeDraft({
          leadId: selectedLead?.id,
          to: selectedLead?.emails[0] ? [selectedLead.emails[0]] : [],
          windowState: 'floating',
        }),
    },
  ];

  return (
    <div className="flex h-full flex-col bg-[var(--surface)]">
      {/* Primary Communications Header: 4 full-width tabs (All, Messages, Calls, Email) */}
      <header className="comm-head comms-tabs" aria-label="Communications"><div className="comm-tab-group" role="tablist" aria-label="Communications channels">
        {(
          [
            { id: 'all', label: 'All', count: 0 },
            { id: 'messages', label: 'Messages', count: unreadMsgCount },
            { id: 'calls', label: 'Calls', count: missedCallsCount },
            { id: 'email', label: 'Email', count: unreadEmailCount },
          ] as Array<{ id: CommTab; label: string; count: number }>
        ).map((tab) => {
          const active = commTab === tab.id && commViewMode !== 'contacts';
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`tab-btn ${active ? 'active' : ''}`}
              onClick={() => handleTabSwitch(tab.id)}
            >
              {active && <motion.span layoutId="comm-tab-thumb" className="tab-thumb" transition={{ type: 'spring', stiffness: 520, damping: 42 }} />}
              <span className="tab-label">{tab.label}</span>
              {tab.count > 0 && <i className="tab-badge count-square num">{tab.count}</i>}
            </button>
          );
        })}
      </div>{focusAction}</header>

      {/* Selected-lead scope bar (only when active) */}
      {selectedLeadOnly && selectedLead && commViewMode !== 'contacts' && (
        <div className="comm-scope">
          <span className="scope-lead">
            <span className="truncate">{selectedLead.company}</span>
            <button
              type="button"
              aria-label="Show all leads"
              onClick={() => setSelectedLeadOnly(false)}
            >
              <X />
            </button>
          </span>
        </div>
      )}

      {/* Email tab mounts compact Gmail workspace */}
      {commTab === 'email' && commViewMode !== 'contacts' && commViewMode !== 'composeMessage' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <UnifiedEmailWorkspace
            mode="compact"
            leadFilterId={selectedLeadOnly ? selectedLead?.id ?? null : null}
            initialOpenThreadId={pendingEmailOpenId}
            onConsumedInitialThread={() => setPendingEmailOpenId(null)}
            onOpenContacts={() => {
              setActiveContactId(null);
              setCommViewMode('contacts');
            }}
            onNewCommunication={(channel) => openNewMessage(channel)}
          />
        </div>
      ) : (
        <div className="comms">
          {/* 2nd Topbar (.ios-nav) */}
          <div className={`ios-nav ${isWhatsAppOpen ? 'wa' : ''}`} data-filter={commViewMode === 'list' && (commTab === 'messages' || commTab === 'calls') || undefined}>
            {commViewMode === 'thread' && activeThread ? (
              <button type="button" className="ios-back" onClick={handleBackToList}>
                <ChevronLeft />
                <span>
                  {commTab === 'all'
                    ? 'All'
                    : activeThread.kind === 'call'
                      ? 'Calls'
                      : 'Messages'}
                </span>
              </button>
            ) : commViewMode === 'contacts' && activeContact ? (
              <button type="button" className="ios-back" onClick={handleBackToList}>
                <ChevronLeft />
                <span>Contacts</span>
              </button>
            ) : commViewMode === 'contacts' || commViewMode === 'composeMessage' ? (
              <button type="button" className="ios-back" onClick={handleBackToList}>
                <ChevronLeft />
                <span>{commViewMode === 'composeMessage' ? 'Cancel' : 'Back'}</span>
              </button>
            ) : (
              <span />
            )}

            {isWhatsAppOpen && activeThread ? (
              <div className="wa-head">
                <span className="wa-who">
                  <b>{activeThread.contactName}</b>
                  <small>Last message {activeThread.lastTime}</small>
                </span>
              </div>
            ) : commViewMode === 'thread' && activeThread ? (
              <div className="ios-thread-heading"><span>{activeThread.contactName}</span><small>Last activity {activeThread.lastTime}</small></div>
            ) : commViewMode === 'contacts' ? (
              <div className="ios-title">
                <span>{activeContact ? activeContact.owner : 'Contacts'}</span>
              </div>
            ) : commViewMode === 'composeMessage' ? (
              <div className="ios-title">
                <span>New Message</span>
              </div>
            ) : commViewMode === 'list' && (commTab === 'messages' || commTab === 'calls') ? (
              <div className="ios-seg" role="group" aria-label={commTab === 'messages' ? 'Messaging platform' : 'Call filter'}>
                {commTab === 'messages' ? <>
                  <button type="button" aria-pressed={msgChannel === 'sms'} className={msgChannel === 'sms' ? 'on' : ''} onClick={() => setMsgChannel('sms')}>Messages</button>
                  <button type="button" aria-pressed={msgChannel === 'whatsapp'} className={msgChannel === 'whatsapp' ? 'on' : ''} onClick={() => setMsgChannel('whatsapp')}>WhatsApp</button>
                </> : <>
                  <span>Calls</span>
                </>}
              </div>
            ) : (
              <div className="ios-title"><span>{navRootTitle}</span></div>
            )}

            <div className="ios-tools">
              {commViewMode === 'thread' && activeThread && (
                <button
                  type="button"
                  className="ios-icon"
                  onClick={() => populateDialer(activeThread.phoneOrAddress, true)}
                  title={`Call ${activeThread.phoneOrAddress}`}
                  aria-label={`Call ${activeThread.contactName}`}
                >
                  <Phone />
                </button>
              )}
              {(commTab === 'calls' || commViewMode === 'contacts') && (
              <button
                type="button"
                className={`comm-icon-btn ${commViewMode === 'contacts' ? 'on' : ''}`}
                title="Contacts directory"
                aria-label="Contacts directory"
                aria-pressed={commViewMode === 'contacts'}
                onClick={() => {
                  if (commViewMode === 'contacts') {
                    handleBackToList();
                  } else {
                    setActiveContactId(null);
                    setCommViewMode('contacts');
                  }
                }}
              >
                <Users />
              </button>
              )}
              <Menu
                label="New communication"
                icon={<SquarePen />}
                width={196}
                className="comm-icon-btn"
                items={newCommMenuItems}
              />
            </div>
          </div>

          {/* Scrollable Body (.ios-body) */}
          <div ref={listScroll} className="ios-body scroll">
            {commViewMode === 'contacts' ? (
              activeContact ? (
                /* Contact Detail Card (.card-page) */
                <div className="card-page">
                  <div className="card-top">
                    <div className="card-name">{activeContact.owner}</div>
                    <button
                      type="button"
                      className="card-company link"
                      onClick={() => {
                        selectLead(activeContact.leadId);
                        handleBackToList();
                      }}
                    >
                      {activeContact.company}
                    </button>
                  </div>

                  <div className="card-acts">
                    <button
                      type="button"
                      className="card-act"
                      disabled={!activeContact.mobiles[0]}
                      onClick={() => {
                        if (activeContact.mobiles[0]) {
                          openOrStartMessageThread(
                            activeContact.leadId,
                            activeContact.owner,
                            activeContact.mobiles[0],
                            'sms'
                          );
                        }
                      }}
                    >
                      <MessageSquare />
                      <span>message</span>
                    </button>
                    <button
                      type="button"
                      className="card-act"
                      disabled={!activeContact.mobiles[0] && !activeContact.landlines[0]}
                      onClick={() => {
                        const phone = activeContact.mobiles[0] || activeContact.landlines[0];
                        if (phone) populateDialer(phone, true);
                      }}
                    >
                      <Phone />
                      <span>call</span>
                    </button>
                    <button
                      type="button"
                      className="card-act"
                      disabled={!activeContact.mobiles[0]}
                      onClick={() => {
                        if (activeContact.mobiles[0]) {
                          openOrStartMessageThread(
                            activeContact.leadId,
                            activeContact.owner,
                            activeContact.mobiles[0],
                            'whatsapp'
                          );
                        }
                      }}
                    >
                      <MessageCircle />
                      <span>WhatsApp</span>
                    </button>
                    <button
                      type="button"
                      className="card-act"
                      disabled={!activeContact.emails[0]}
                      onClick={() => {
                        if (activeContact.emails[0]) {
                          openComposeDraft({
                            leadId: activeContact.leadId,
                            to: [activeContact.emails[0]],
                            subject: `${activeContact.company} Follow-Up`,
                            windowState: 'floating',
                          });
                        }
                      }}
                    >
                      <Mail />
                      <span>mail</span>
                    </button>
                  </div>

                  {(activeContact.mobiles.length > 0 || activeContact.landlines.length > 0) && (
                    <div className="ios-group">
                      {activeContact.mobiles.map((p, i) => (
                        <button
                          key={`m-${i}`}
                          type="button"
                          className="ios-cell"
                          onClick={() => populateDialer(p, true)}
                        >
                          <div className="cell-label">mobile</div>
                          <div className="cell-val num">{p}</div>
                        </button>
                      ))}
                      {activeContact.landlines.map((p, i) => (
                        <button
                          key={`l-${i}`}
                          type="button"
                          className="ios-cell"
                          onClick={() => populateDialer(p, true)}
                        >
                          <div className="cell-label">work</div>
                          <div className="cell-val num">{p}</div>
                        </button>
                      ))}
                    </div>
                  )}

                  {activeContact.emails.length > 0 && (
                    <div className="ios-group">
                      {activeContact.emails.map((em, i) => (
                        <button
                          key={`e-${i}`}
                          type="button"
                          className="ios-cell"
                          onClick={() =>
                            openComposeDraft({
                              leadId: activeContact.leadId,
                              to: [em],
                              subject: `${activeContact.company} Follow-Up`,
                              windowState: 'floating',
                            })
                          }
                        >
                          <div className="cell-label">email</div>
                          <div className="cell-val">{em}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : groupedContacts.length === 0 ? (
                <div className="ios-empty">No matching contacts</div>
              ) : (
                groupedContacts.map(([letter, entries]) => (
                  <div key={letter}>
                    <div className="ios-letter">{letter}</div>
                    {entries.map((c) => (
                      <button
                        key={c.leadId}
                        type="button"
                        className="ios-row"
                        onClick={() => setActiveContactId(c.leadId)}
                      >
                        <span className="ios-main">
                          <span className="contact-name">
                            {c.firstName ? `${c.firstName} ` : ''}
                            <span>{c.lastName || c.owner}</span>
                          </span>
                          <span className="company">{c.company}</span>
                        </span>
                        <ChevronRight className="h-4 w-4 text-[var(--ink-3)] shrink-0" />
                      </button>
                    ))}
                  </div>
                ))
              )
            ) : commViewMode === 'composeMessage' ? (
              <form onSubmit={handleStartNewMessage} className="new-message">
                <Segmented<MessageChannel>
                  label="Channel"
                  value={newMsgChannel}
                  onChange={setNewMsgChannel}
                  items={[
                    { id: 'sms', label: 'SMS' },
                    { id: 'whatsapp', label: 'WhatsApp' },
                  ]}
                />
                <label className="field">
                  <span>To</span>
                  <input
                    className="input num"
                    value={newMsgRecipient}
                    onChange={(e) => setNewMsgRecipient(formatPhoneUS(e.target.value))}
                    placeholder="(312) 555-0199"
                    required
                    autoFocus
                  />
                </label>
                <label className="field">
                  <span>First message (optional)</span>
                  <textarea
                    className="textarea"
                    rows={4}
                    value={newMsgText}
                    onChange={(e) => setNewMsgText(e.target.value)}
                    placeholder="Write a message"
                  />
                </label>
                <button type="submit" className="btn btn-primary self-start">
                  Open conversation
                </button>
              </form>
            ) : isCallOpen && activeThread ? (
              /* Call History Detail */
              <ol className="call-log">
                {(activeThread.calls ?? []).map((c) => (
                  <li key={c.id} data-dir={c.direction}>
                    <span className="call-glyph">
                      {c.direction === 'missed' ? (
                        <PhoneMissed />
                      ) : c.direction === 'inbound' ? (
                        <ArrowDownLeft />
                      ) : (
                        <ArrowUpRight />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="font-medium capitalize text-[var(--ink-1)]">
                          {c.direction} call
                        </span>
                        <span className="num text-[length:calc(12px_+_var(--type-adjust))] text-[var(--dim)]">
                          {c.dateGroup}, {c.time}
                        </span>
                      </div>
                      <div className="mt-1 flex items-baseline justify-between gap-3 text-[length:calc(12.5px_+_var(--type-adjust))] text-[var(--ink-2)]">
                        <span>{c.outcome}</span>
                        <span className="num">{c.duration}</span>
                      </div>
                      {c.notes && <p className="mt-1.5 text-[length:calc(12.5px_+_var(--type-adjust))] text-[var(--dim)]">{c.notes}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            ) : (isSmsOpen || isWhatsAppOpen) && activeThread ? (
              /* Chat Transcript (.chat / .chat.wa) */
              <div className={`chat ${isWhatsAppOpen ? 'wa' : ''}`}>
                {(activeThread.messages ?? []).length === 0 ? (
                  <div className="ios-empty">No messages yet. Write below to start.</div>
                ) : (
                  (activeThread.messages ?? []).map((msg, idx, arr) => {
                    const showDate = idx === 0 || arr[idx - 1].dateGroup !== msg.dateGroup;
                    const out = msg.direction === 'out';
                    const isLastOut = out && idx === arr.length - 1;
                    const channelCls = !out ? '' : isWhatsAppOpen ? '' : isImessage ? '' : 'sms';
                    return (
                      <React.Fragment key={msg.id}>
                        {showDate && (
                          <div className="chat-day">
                            <b>{msg.dateGroup}</b>
                          </div>
                        )}
                        <div className={`msg ${out ? 'out' : 'in'} ${channelCls}`}>
                          {msg.attachments?.map((att) => (
                            <div key={att.id} className="msg-file">
                              <Paperclip />
                              <span>{att.name}</span>
                              {att.size && <small>{att.size}</small>}
                            </div>
                          ))}
                          {msg.text && (
                            <div className="bubble">
                              {msg.replyTo && (
                                <div className="mb-1 rounded-md bg-black/5 px-2 py-1 text-[length:calc(12px_+_var(--type-adjust))] opacity-80">
                                  <span className="font-medium">{msg.replyTo.sender}</span>: {msg.replyTo.preview}
                                </div>
                              )}
                              <span>{msg.text}</span>
                              {isWhatsAppOpen && (settings.showMessageTimes || (out && settings.showReadReceipts)) && (
                                <span className="wa-time num">
                                  {settings.showMessageTimes && msg.time}
                                  {out && settings.showReadReceipts && (
                                    <span className={`ticks ${msg.readStatus === 'read' ? 'read' : ''}`}>
                                      {msg.readStatus === 'read' ? (
                                        <MailsuiteDoubleCheckIcon />
                                      ) : (
                                        <MailsuiteSingleCheckIcon />
                                      )}
                                    </span>
                                  )}
                                </span>
                              )}
                            </div>
                          )}
                          {!isWhatsAppOpen && (settings.showMessageTimes || (isLastOut && settings.showReadReceipts)) && (idx === arr.length - 1 || arr[idx + 1]?.direction !== msg.direction) && (
                            <div className="msg-time num">
                              <b>{isLastOut && settings.showReadReceipts ? (msg.readStatus === 'read' ? 'Read ' : 'Delivered ') : ''}</b>
                              {settings.showMessageTimes && msg.time}
                            </div>
                          )}
                        </div>
                      </React.Fragment>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>
            ) : commTab === 'all' ? (
              allFeed.length === 0 ? (
                <div className="ios-empty">No recent activity</div>
              ) : (
                allFeed.map((item) => {
                  if (item.kind === 'email') {
                    return (
                      <button
                        key={`all-email-${item.emailThreadId}`}
                        type="button"
                        className="ios-row"
                        onClick={() => openEmailFromAllFeed(item.emailThreadId)}
                      >
                        
                        <span className="ios-main">
                          <span className="ios-top">
                            <span className="ios-name">{item.sender}</span>{item.unread && <span className="thread-unread" aria-label="Unread"/>}
                          </span>
                          <span className="ios-preview">
                            {shortenPreview(item.subject || item.preview)}
                          </span>
                        </span>
                        <span className="ios-right">
                          <span className="ios-time num">
                            {item.time}
                            <ChevronRight />
                          </span>
                          <span className="ios-channel">
                            
                            <span>Email</span>
                          </span>
                        </span>
                      </button>
                    );
                  }

                  const t = item.thread;
                  const latestCall = t.calls?.[0];
                  const isMissed = t.kind === 'call' && latestCall?.direction === 'missed';
                  const isSelected = activeThreadId === t.id;

                  return (
                    <div
                      key={t.id}
                      role="button"
                      tabIndex={0}
                      className="ios-row"
                      data-selected={isSelected || undefined}
                      onClick={() => openCommThread(t)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openCommThread(t);
                        }
                      }}
                    >
                      
                      <span className="ios-main">
                        <span className="ios-top">
                          <span className={`ios-name ${isMissed ? 'missed' : ''}`}>{t.contactName}</span>{t.unread && <span className="thread-unread" aria-label="Unread"/>}
                          {t.kind === 'call' && (
                            <>
                              <button
                                type="button"
                                className="row-icon"
                                title={`Call ${t.contactName}`}
                                aria-label={`Call ${t.contactName}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  populateDialer(t.phoneOrAddress, true);
                                }}
                              >
                                <Phone />
                              </button>
                              <button
                                type="button"
                                className="row-icon"
                                title={`Text ${t.contactName}`}
                                aria-label={`Text ${t.contactName}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openOrStartMessageThread(t.leadId, t.contactName, t.phoneOrAddress, 'sms');
                                }}
                              >
                                <MessageSquare />
                              </button>
                            </>
                          )}
                        </span>
                        <span className="ios-preview">
                          {drafts[t.id]?.trim() && (
                            <span className="mr-1 font-medium text-[var(--bad)]">Draft:</span>
                          )}
                          {shortenPreview(t.preview)}
                        </span>
                      </span>
                      <span className="ios-right">
                        <span className="ios-time num">
                          {t.lastTime}
                          {t.kind !== 'call' && <ChevronRight />}
                        </span>
                        <span className="ios-channel">
                          
                          <span>{channelLabel(t.kind, t.service)}</span>
                        </span>
                      </span>
                    </div>
                  );
                })
              )
            ) : commTab === 'messages' ? (
              visibleMessageThreads.length === 0 ? (
                <div className="ios-empty">No {msgChannel === 'whatsapp' ? 'WhatsApp' : 'SMS'} messages</div>
              ) : msgChannel === 'whatsapp' ? (
                visibleMessageThreads.map((t) => {
                  const isSelected = activeThreadId === t.id;
                  const lastMsg = t.messages?.[t.messages.length - 1];
                  const lastOut = lastMsg?.direction === 'out';
                  return (
                    <button
                      key={t.id}
                      type="button"
                      className="wa-row"
                      data-selected={isSelected || undefined}
                      onClick={() => openCommThread(t)}
                    >
                      
                      <span className="wa-main">
                        <span className="wa-line">
                          <span className="wa-name">{t.contactName}</span>{t.unread && <span className="thread-unread" aria-label="Unread"/>}
                          <span className={`wa-when num ${t.unread ? 'new' : ''}`}>{t.lastTime}</span>
                        </span>
                        <span className="wa-line">
                          <span className="wa-preview">
                            {lastOut && (
                              <span className={`ticks ${lastMsg?.readStatus === 'read' ? 'read' : ''}`}>
                                {lastMsg?.readStatus === 'read' ? (
                                  <MailsuiteDoubleCheckIcon />
                                ) : (
                                  <MailsuiteSingleCheckIcon />
                                )}
                              </span>
                            )}
                            {drafts[t.id]?.trim() ? `Draft: ${shortenPreview(drafts[t.id])}` : shortenPreview(t.preview)}
                          </span>
                          <span className="flex items-center gap-1.5 shrink-0">
                            <span className="ios-channel">
                              
                              <span>WhatsApp</span>
                            </span>
                          </span>
                        </span>
                      </span>
                    </button>
                  );
                })
              ) : (
                visibleMessageThreads.map((t) => {
                  const isSelected = activeThreadId === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      className="ios-row"
                      data-selected={isSelected || undefined}
                      onClick={() => openCommThread(t)}
                    >
                      
                      <span className="ios-main">
                        <span className="ios-top">
                          <span className="ios-name">{t.contactName}</span>{t.unread && <span className="thread-unread" aria-label="Unread"/>}
                        </span>
                        <span className="ios-preview">
                          {drafts[t.id]?.trim() && (
                            <span className="mr-1 font-medium text-[var(--bad)]">Draft:</span>
                          )}
                          {shortenPreview(t.preview)}
                        </span>
                      </span>
                      <span className="ios-right">
                        <span className="ios-time num">
                          {t.lastTime}
                          <ChevronRight />
                        </span>
                        <span className="ios-channel">
                          
                          <span>{t.service === 'imessage' ? 'iMessage' : 'SMS'}</span>
                        </span>
                      </span>
                    </button>
                  );
                })
              )
            ) : visibleCallThreads.length === 0 ? (
              <div className="ios-empty">No {callsFilter === 'missed' ? 'missed ' : ''}calls</div>
            ) : (
              visibleCallThreads.map((t) => {
                const latestCall = t.calls?.[0];
                const isMissed = latestCall?.direction === 'missed';
                const isSelected = activeThreadId === t.id;
                return (
                  <div
                    key={t.id}
                    role="button"
                    tabIndex={0}
                    className="ios-row"
                    data-selected={isSelected || undefined}
                    onClick={() => openCommThread(t)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openCommThread(t);
                      }
                    }}
                  >
                    
                    <span className="ios-main">
                      <span className="ios-top">
                        <span className={`ios-name ${isMissed ? 'missed' : ''}`}>{t.contactName}</span>{t.unread && <span className="thread-unread" aria-label="Unread"/>}
                        <button
                          type="button"
                          className="row-icon"
                          title={`Call ${t.contactName}`}
                          aria-label={`Call ${t.contactName}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            populateDialer(t.phoneOrAddress, true);
                          }}
                        >
                          <Phone />
                        </button>
                        <button
                          type="button"
                          className="row-icon"
                          title={`Text ${t.contactName}`}
                          aria-label={`Text ${t.contactName}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            openOrStartMessageThread(t.leadId, t.contactName, t.phoneOrAddress, 'sms');
                          }}
                        >
                          <MessageSquare />
                        </button>
                      </span>
                      <span className="ios-preview">
                        {latestCall
                          ? shortenPreview(`${latestCall.outcome} · ${latestCall.duration}`)
                          : shortenPreview(t.preview)}
                      </span>
                    </span>
                    <span className="ios-right">
                      <span className="ios-time num">{t.lastTime}</span>
                      <span className="ios-channel">
                        
                        <span>{isMissed ? 'Missed' : 'Call'}</span>
                      </span>
                    </span>
                  </div>
                );
              })
            )}
          </div>

          {/* Bottom Composer (Scoped inside .comms, visible when SMS or WhatsApp thread open) */}
          {(isSmsOpen || isWhatsAppOpen) && activeThread && (
            <div className={`composer chat-composer ${isWhatsAppOpen ? 'wa' : isImessage ? 'imessage' : 'sms'}`} ref={composerRef}>

              {replyTo && (
                <div className="mb-1.5 flex items-center gap-2 rounded-md bg-black/5 px-2.5 py-1 text-[length:calc(12px_+_var(--type-adjust))]">
                  <CornerUpLeft className="h-3.5 w-3.5 shrink-0 text-[var(--dim)]" />
                  <div className="min-w-0 flex-1 truncate">
                    <span className="font-medium text-[var(--ink-1)]">{replyTo.sender}</span>{' '}
                    <span className="text-[var(--dim)]">{replyTo.preview}</span>
                  </div>
                  <button
                    type="button"
                    className="comm-icon-btn"
                    onClick={() => setReplyTo(null)}
                    aria-label="Cancel reply"
                  >
                    <X />
                  </button>
                </div>
              )}

              {pendingAttachments.length > 0 && (
                <div className="cmp-files">
                  {pendingAttachments.map((att) => (
                    <span key={att.id} className="file-chip">
                      <Paperclip className="h-3 w-3 shrink-0" />
                      <span className="max-w-[150px]">{att.name}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingAttachments((prev) => prev.filter((a) => a.id !== att.id))
                        }
                        aria-label={`Remove ${att.name}`}
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                multiple
                onChange={handleFilePicked}
                className="hidden"
              />

              <div className="cmp-row">
                <Menu
                  label="Attachments, emoji and templates"
                  icon={<Plus />}
                  align="start"
                  width={230}
                  className="cmp-attach"
                  items={[
                    {
                      label: isWhatsAppOpen ? 'Attach media or file' : 'Attach MMS file',
                      icon: <Paperclip />,
                      onSelect: () => fileInputRef.current?.click(),
                    },
                    {
                      label: 'Insert emoji',
                      icon: <Smile />,
                      onSelect: () => {
                        setSmsAiOpen(false);
                        setEmojiOpen(true);
                      },
                    },
                    'separator',
                    { section: 'Quick templates' },
                    ...SMS_TEMPLATES.map((t) => ({
                      label: t.label,
                      onSelect: () => setDraft(activeThread.id, t.text),
                    })),
                  ]}
                />

                <VariablePicker onInsert={token=>{const el=messageBodyRef.current;const start=el?.selectionStart??activeDraft.length;const end=el?.selectionEnd??start;setDraft(activeThread.id,activeDraft.slice(0,start)+token+activeDraft.slice(end));requestAnimationFrame(()=>{el?.focus();el?.setSelectionRange(start+token.length,start+token.length);});}} />
                <div className="cmp-field">
                  <textarea
                    ref={messageBodyRef}
                    className="cmp-input"
                    rows={1}
                    value={activeDraft}
                    onChange={(e) => setDraft(activeThread.id, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendChat();
                      }
                    }}
                    placeholder={isWhatsAppOpen ? 'Message' : isImessage ? 'iMessage' : 'Text Message'}
                    aria-label="Message text"
                  />
                  {settings.aiAssistantEnabled && <button
                    type="button"
                    className="cmp-mic"
                    aria-pressed={smsAiOpen}
                    title="AI draft assistant"
                    aria-label="AI draft assistant"
                    onClick={() => {
                      setEmojiOpen(false);
                      setSmsAiOpen((v) => !v);
                    }}
                  >
                    <Sparkles />
                  </button>}
                  <button
                    type="button"
                    className="cmp-mic"
                    title="Emoji"
                    aria-label="Insert emoji"
                    onClick={() => {
                      setSmsAiOpen(false);
                      setEmojiOpen((v) => !v);
                    }}
                  >
                    <Smile />
                  </button>
                </div>

                <button
                  type="button"
                  className="cmp-send"
                  disabled={!activeDraft.trim() && pendingAttachments.length === 0}
                  onClick={handleSendChat}
                  aria-label="Send message"
                  title="Send"
                >
                  <ArrowUp />
                </button>
              </div>

              {smsStats && (
                <div className="mt-1 flex justify-between px-1 text-[length:calc(10.5px_+_var(--type-adjust))] text-[var(--dim)] num">
                  <span>{smsStats.encoding}</span>
                  <span>
                    {smsStats.chars} chars · {smsStats.segments}{' '}
                    {smsStats.segments === 1 ? 'segment' : 'segments'}
                  </span>
                </div>
              )}

              <Popover
                open={emojiOpen}
                onClose={() => setEmojiOpen(false)}
                anchor={composerRef}
                side="top"
                align="start"
                className="emoji-pop"
                label="Quick emoji"
              >
                {QUICK_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      setDraft(activeThread.id, `${activeDraft}${em}`);
                      setEmojiOpen(false);
                    }}
                  >
                    {em}
                  </button>
                ))}
              </Popover>

              {settings.aiAssistantEnabled && smsAiOpen && (
                <AiComposePopover
                  channel="sms"
                  hasThreadContext={(activeThread.messages?.length ?? 0) > 0}
                  hasExistingText={activeDraft.trim().length > 0}
                  currentText={activeDraft}
                  threadContext={(activeThread.messages ?? []).slice(-4).map((m) => ({
                    sender: m.direction === 'out' ? 'You' : activeThread.contactName,
                    text: m.text,
                  }))}
                  leadSummary={
                    activeThreadLead
                      ? {
                          company: activeThreadLead.company,
                          ownerName: getOwnerFullName(
                            activeThreadLead.ownerFirstName,
                            activeThreadLead.ownerLastName
                          ),
                          bankName: activeThreadLead.bankName,
                          status: activeThreadLead.status,
                        }
                      : undefined
                  }
                  onAccept={({ bodyText, mode }) => {
                    const next =
                      mode === 'replace'
                        ? bodyText
                        : `${activeDraft ? `${activeDraft} ` : ''}${bodyText}`;
                    setDraft(activeThread.id, next);
                    setSmsAiOpen(false);
                  }}
                  onClose={() => setSmsAiOpen(false)}
                  align="right"
                />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
