import { playAlertTone } from '../services/alertSounds';
import { resolveVariables, leadVariableValues } from '../services/variables';
import { storageKey } from '../services/storage';
import { parsePreferenceFile } from '../services/workspacePreferences';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { makeLead } from '../services/leadSheets';
import { loadOptionalMockData } from '../data/loadOptionalMockData';
import type {
  AppPage,
  AppearanceSettings,
  AttachmentItem,
  CommTab,
  CommThread,
  ComposerWindowState,
  DialerDevice,
  EmailComposeMode,
  EmailDraft,
  EmailFolder,
  EmailTemplate,
  EmailThread,
  EmailThreadMessage,
  Lead,
  LeadStatus,
  MailboxAccount,
  MessageChannel,
  NotificationItem,
  ThreadStorageFolder,
} from '../types/crm';
import {
  getLatestMessage,
  getThreadTrackingSummary,
  htmlToPlainText,
  plainTextToHtml,
  sanitizeEmailHtml,
  resolveDraftRecipients,
} from '../utils/emailUtils';
import { formatCurrentTimeShort, formatPhoneUS, getOwnerFullName } from '../utils/formatters';

export const STORAGE_KEY = storageKey('state');

export type ActiveModal =
  | null
  | 'financials'
  | 'addLead'
  | 'editLead'
  | 'settings'
  | 'logoutConfirm'
  | 'mailboxSettings';

export const DIALER_DEVICES: DialerDevice[] = [
  { id: 'dev-iphone', name: 'Office iPhone 15', state: 'Ready' },
  { id: 'dev-voip', name: 'Desk VoIP Line 2', state: 'Standby' },
  { id: 'dev-bridge', name: 'Local Softphone', state: 'Local Only' },
];

export const EMAIL_TEMPLATES: EmailTemplate[] = [
  {
    id: 'tpl-docs',
    label: 'Request Updated Statements',
    subject: 'Quick Follow-Up: Latest Bank Statements',
    bodyText:
      'Hi,\n\nTo complete your commercial funding review today, please reply with your latest month-to-date bank activity.\n\nBest regards,\nDaniel Carter\niPhoneLink Funding Desk',
    bodyHtml:
      '<p>Hi,</p><p>To complete your commercial funding review today, please reply with your latest month-to-date bank activity.</p><p>Best regards,<br />Daniel Carter<br />iPhoneLink Funding Desk</p>',
  },
  {
    id: 'tpl-terms',
    label: 'Send Approval Options',
    subject: 'Commercial Funding Options Ready for Review',
    bodyText:
      'Hi,\n\nYour underwriting review is complete and updated funding options are ready. Let me know a good time for a brief call today to walk through the details.\n\nBest regards,\nDaniel Carter\niPhoneLink Funding Desk',
    bodyHtml:
      '<p>Hi,</p><p>Your underwriting review is complete and updated funding options are ready. Let me know a good time for a brief call today to walk through the details.</p><p>Best regards,<br />Daniel Carter<br />iPhoneLink Funding Desk</p>',
  },
  {
    id: 'tpl-intro',
    label: 'Initial Introduction',
    subject: 'Following Up on Your Commercial Finance Inquiry',
    bodyText:
      'Hi,\n\nThank you for submitting your application. I reviewed your recent business deposits and would like to share two streamlined working capital options.\n\nBest regards,\nDaniel Carter\niPhoneLink Funding Desk',
    bodyHtml:
      '<p>Hi,</p><p>Thank you for submitting your application. I reviewed your recent business deposits and would like to share two streamlined working capital options.</p><p>Best regards,<br />Daniel Carter<br />iPhoneLink Funding Desk</p>',
  },
];

export interface OpenComposeOptions {
  leadId?: string;
  mailboxId?: string;
  to?: string[];
  cc?: string[];
  bcc?: string[];
  subject?: string;
  bodyText?: string;
  bodyHtml?: string;
  attachments?: AttachmentItem[];
  windowState?: ComposerWindowState;
  sendAllConfirmationRequired?: boolean;
  stayOnCurrentPage?: boolean;
}

export interface OpenReplyOptions {
  threadId: string;
  messageId?: string;
  mode: Exclude<EmailComposeMode, 'new'>;
  windowState?: ComposerWindowState;
  initialBodyText?: string;
}

interface PersistedState {
  activePage: AppPage;
  mailboxes: MailboxAccount[];
  selectedMailboxId: string; // 'all' or mailbox.id
  leads: Lead[];
  threads: CommThread[];
  emailThreads: EmailThread[];
  emailDrafts: EmailDraft[];
  notifications: NotificationItem[];
  selectedLeadId: string | null;
  selectedEmailThreadId: string | null;
  emailFolder: EmailFolder;
  drafts: Record<string, string>; // SMS/WhatsApp drafts keyed by threadId
  notifDrafts: Record<string, string>;
  settings: AppearanceSettings;
  selectedDeviceId: string;
}

export const DEFAULT_SETTINGS: AppearanceSettings = {
  autoEmailSignature: true, defaultEmailTemplateId: "", customEmailTemplates: [],
  aiAssistantEnabled: false,
  topbarColor: "#172335", accentColor: "#2563EB", backgroundColor: "#F4F5F7", panelColor: "#FFFFFF", dividerColor: "#E8EBEF",
  fontWeightOffset: 0, leadRowHeight: 84, commRowHeight: 84, emailRowHeight: 54, campaignRowHeight: 42, buttonRadius: 8, animationSpeed: 100, doNotDisturb: false, defaultLeadSort: 'recent', navigationShortcuts: false, defaultCommChannel: 'sms', showMessageTimes: true, showReadReceipts: true, messageTextOffset: 0, messageSpacing: 7,
  channelSounds: {email:{enabled:true,volume:65},sms:{enabled:true,volume:65},whatsapp:{enabled:true,volume:65},call:{enabled:true,volume:65}},
  fontOffset: 1, panelGap: 6, cornerRadius: 10, dtmfEnabled: false, customVariables: {},
  displayScale: 'normal',
  viewportScale: 100,
  textSize: 'standard',
  blockRemoteImagesByDefault: true,
  soundVolume: 65,
  notifications: {
    trackedOpenAlerts: true,
    soundAlerts: false,
  },
};

function loadInitialState(): PersistedState {
  const mock = loadOptionalMockData();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      const leads = Array.isArray(parsed.leads) ? parsed.leads : mock.leads;
      const mailboxes = Array.isArray(parsed.mailboxes) ? parsed.mailboxes : mock.mailboxes;
      const emailThreads = Array.isArray(parsed.emailThreads)
        ? parsed.emailThreads
        : mock.emailThreads;
      const emailDrafts = Array.isArray(parsed.emailDrafts)
        ? parsed.emailDrafts
        : mock.emailDrafts;

      return {
        activePage: (['Leads','Email','Scanner','Campaign'] as const).includes(parsed.activePage!) ? parsed.activePage! : 'Leads',
        mailboxes,
        selectedMailboxId:
          parsed.selectedMailboxId === 'all' ||
          (parsed.selectedMailboxId &&
            mailboxes.some((m) => m.id === parsed.selectedMailboxId))
            ? parsed.selectedMailboxId
            : 'all',
        leads,
        threads: Array.isArray(parsed.threads) ? parsed.threads : mock.threads,
        emailThreads,
        emailDrafts: emailDrafts.map(d=>({...d,attachments:d.attachments.map(a=>a.uploadState==='uploading'?{...a,uploadState:'error' as const,errorMessage:'File save interrupted. Attach again.'}:a)})),
        notifications: Array.isArray(parsed.notifications)
          ? parsed.notifications
          : mock.notifications,
        selectedLeadId:
          parsed.selectedLeadId && leads.some((l) => l.id === parsed.selectedLeadId)
            ? parsed.selectedLeadId
            : leads[0]?.id ?? null,
        selectedEmailThreadId: null,
        emailFolder: ['favorites','snoozed','scheduled'].includes(parsed.emailFolder) ? 'inbox' : parsed.emailFolder || 'inbox',
        drafts: parsed.drafts && typeof parsed.drafts === 'object' ? parsed.drafts : {},
        notifDrafts:
          parsed.notifDrafts && typeof parsed.notifDrafts === 'object' ? parsed.notifDrafts : {},
        settings: {
          ...DEFAULT_SETTINGS,
          ...parsePreferenceFile({ kind: 'studiophone-preferences', version: 1, settings: parsed.settings ?? {} }, DEFAULT_SETTINGS),
          ...(!Object.prototype.hasOwnProperty.call(parsed.settings ?? {}, "autoEmailSignature") ? { ...(parsed.settings?.panelGap === 4 ? {panelGap:6}:{}), ...(parsed.settings?.fontOffset === 0 ? {fontOffset:1}:{}), ...(parsed.settings?.accentColor === "#1C1F24" ? {accentColor:"#2563EB"}:{}), ...(parsed.settings?.dividerColor === "#E6E8EB" ? {dividerColor:"#E8EBEF"}:{}) } : {}),
        },
        selectedDeviceId: parsed.selectedDeviceId ?? DIALER_DEVICES[0].id,
      };
    }
  } catch {
    // Corrupt localStorage ignored cleanly
  }

  return {
    activePage: 'Leads',
    mailboxes: mock.mailboxes,
    selectedMailboxId: 'all',
    leads: mock.leads,
    threads: mock.threads,
    emailThreads: mock.emailThreads,
    emailDrafts: mock.emailDrafts,
    notifications: mock.notifications,
    selectedLeadId: mock.leads[0]?.id ?? null,
    selectedEmailThreadId: null,
    emailFolder: 'inbox',
    drafts: {},
    notifDrafts: {},
    settings: DEFAULT_SETTINGS,
    selectedDeviceId: DIALER_DEVICES[0].id,
  };
}

export interface ToastNotice {
  message: string;
  undoAction?: () => void;
  undoLabel?: string;
}

interface CrmContextValue {
  // Navigation
  activePage: AppPage;
  setActivePage: (page: AppPage) => void;

  // Mailboxes
  mailboxes: MailboxAccount[];
  selectedMailboxId: string; // 'all' | mailbox.id
  setSelectedMailboxId: (id: string) => void;
  activeMailbox: MailboxAccount | null;
  connectedMailboxes: MailboxAccount[];
  syncMailbox: (mailboxId: string) => void;
  reconnectMailboxLocal: (mailboxId: string) => void;
  updateMailboxSettings: (mailboxId: string, updates: Partial<MailboxAccount>) => void;
  getMailboxUnreadCount: (mailboxId: string) => number;
  getFolderBadgeCount: (folder: EmailFolder, mailboxScope?: string) => number;

  // Core Data
  leads: Lead[];
  threads: CommThread[];
  emailThreads: EmailThread[];
  emailDrafts: EmailDraft[];
  notifications: NotificationItem[];
  selectedLeadId: string | null;
  selectedLead: Lead | null;
  selectLead: (id: string) => void;
  navigateLead: (dir: -1 | 1) => void;

  // Lead mutations
  addLead: (
    lead: Omit<Lead, 'id' | 'sortTimestamp' | 'lastActivityTime' | 'followUps' | 'activities'>
  ) => void;
  updateLead: (id: string, updates: Partial<Lead>) => void;
  mutateLeads: (fn: (leads: Lead[]) => Lead[]) => void;
  updateLeadStatus: (id: string, status: LeadStatus) => void;
  updateLeadNotes: (id: string, notes: string) => void;
  addFollowUp: (leadId: string, title: string, dueLabel: string) => void;
  toggleFollowUp: (leadId: string, followUpId: string) => void;

  // Email workspace state & thread operations
  emailFolder: EmailFolder;
  setEmailFolder: (folder: EmailFolder) => void;
  selectedEmailThreadId: string | null;
  setSelectedEmailThreadId: (id: string | null) => void;
  openEmailThread: (threadId: string) => void;
  markEmailThreadsRead: (threadIds: string[], unread: boolean) => void;
  toggleEmailThreadStar: (threadId: string) => void;
  toggleEmailThreadImportant: (threadId: string) => void;
  moveEmailThreadsToFolder: (threadIds: string[], folder: ThreadStorageFolder) => void;
  restoreEmailThreadsFromTrash: (threadIds: string[]) => void;
  permanentlyDeleteEmailThreads: (threadIds: string[]) => void;
  recordLocalTestOpenEvent: (threadId: string, messageId: string, suspectedAutomated?: boolean) => void;

  // Unified Gmail-style Composer & Automatic Draft Saving
  openComposeDraft: (opts?: OpenComposeOptions) => string;
  openReplyDraft: (opts: OpenReplyOptions) => string;
  openExistingDraft: (draftId: string, windowState?: ComposerWindowState) => void;
  updateDraft: (draftId: string, patch: Partial<EmailDraft> | ((draft:EmailDraft)=>Partial<EmailDraft>), immediate?: boolean) => void;
  setDraftWindowState: (draftId: string, windowState: ComposerWindowState) => void;
  saveAndCloseDraft: (draftId: string) => void;
  discardDraft: (draftId: string) => void;
  sendDraft: (draftId: string, simulateFailure?: boolean) => { ok: boolean; error?: string };
  flushPendingDraftSaves: () => void;

  // Communications third-panel UI state
  commTab: CommTab;
  setCommTab: (tab: CommTab) => void;
  selectedLeadOnly: boolean;
  setSelectedLeadOnly: (v: boolean) => void;
  activeThreadId: string | null;
  setActiveThreadId: (id: string | null) => void;
  commActiveEmailThreadId: string | null;
  setCommActiveEmailThreadId: (id: string | null) => void;
  commEmailFolder: EmailFolder;
  setCommEmailFolder: (f: EmailFolder) => void;
  commViewMode: 'list' | 'thread' | 'contacts' | 'composeMessage';
  setCommViewMode: (m: 'list' | 'thread' | 'contacts' | 'composeMessage') => void;

  // SMS/WhatsApp Drafts & Actions
  drafts: Record<string, string>;
  setDraft: (key: string, text: string) => void;
  sendMessageToThread: (
    threadId: string,
    text: string,
    attachments?: AttachmentItem[],
    replyTo?: { id: string; sender: string; preview: string }
  ) => void;
  openOrStartMessageThread: (
    leadId: string | undefined,
    contactName: string,
    phone: string,
    channel: MessageChannel
  ) => string;
  toggleThreadRead: (threadId: string) => void;
  markAllThreadsRead: () => void;

  // Dialer
  dialerNumber: string;
  setDialerNumber: (v: string) => void;
  callState: 'idle' | 'ringing' | 'active';
  callSeconds: number;
  isMuted: boolean;
  setIsMuted: React.Dispatch<React.SetStateAction<boolean>>;
  selectedDeviceId: string;
  setSelectedDeviceId: (id: string) => void;
  populateDialer: (phone: string, autoStart?: boolean) => void;
  toggleCall: () => void;

  // Notifications
  notifDrafts: Record<string, string>;
  setNotifDraft: (id: string, text: string) => void;
  markNotifRead: (id: string, unread?: boolean) => void;
  markAllNotifsRead: () => void;
  replyToNotification: (notifId: string, text: string, attachments?: AttachmentItem[]) => void;
  popOutNotificationEmailReply: (notifId: string) => void;
  openNotificationTarget: (notifId: string) => void;

  // Modals, Settings & Quiet Toast
  activeModal: ActiveModal;
  setActiveModal: (m: ActiveModal) => void;
  settings: AppearanceSettings;
  updateSettings: (next: Partial<AppearanceSettings>) => void;
  toast: ToastNotice | null;
  showToast: (msg: string, opts?: { undoAction?: () => void; undoLabel?: string }) => void;
  localSaveFailed: boolean;
  resetLocalSession: () => void;
}

const CrmContext = createContext<CrmContextValue | null>(null);

function isDraftMeaningful(draft: EmailDraft): boolean {
  return Boolean(
    Object.values(draft.pendingRecipients ?? {}).some(v => !!v.trim()) ||
      draft.to.length > 0 ||
      draft.cc.length > 0 ||
      draft.bcc.length > 0 ||
      draft.subject.trim().length > 0 ||
      draft.bodyText.trim().length > 0 ||
      draft.attachments.length > 0
  );
}

export function CrmProvider({ children }: { children: React.ReactNode }) {
  const [initial] = useState<PersistedState>(() => loadInitialState());

  const [activePage, setActivePageState] = useState<AppPage>(initial.activePage);
  const [mailboxes, setMailboxes] = useState<MailboxAccount[]>(initial.mailboxes);
  const [selectedMailboxId, setSelectedMailboxIdState] = useState<string>(initial.selectedMailboxId);
  const [leads, setLeads] = useState<Lead[]>(initial.leads);
  const [threads, setThreads] = useState<CommThread[]>(initial.threads);
  const [emailThreads, setEmailThreads] = useState<EmailThread[]>(initial.emailThreads);
  const [emailDrafts, setEmailDrafts] = useState<EmailDraft[]>(initial.emailDrafts);
  const [notifications, setNotifications] = useState<NotificationItem[]>(initial.notifications);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(initial.selectedLeadId);
  const [selectedEmailThreadId, setSelectedEmailThreadId] = useState<string | null>(
    initial.selectedEmailThreadId
  );
  const [emailFolder, setEmailFolderState] = useState<EmailFolder>(initial.emailFolder);
  const [drafts, setDrafts] = useState<Record<string, string>>(initial.drafts);
  const [notifDrafts, setNotifDrafts] = useState<Record<string, string>>(initial.notifDrafts);
  const [settings, setSettings] = useState<AppearanceSettings>(initial.settings);
  const seenAlerts = useRef(new Set(initial.notifications.map(n=>n.id)));
  useEffect(()=>{const added=notifications.filter(n=>!seenAlerts.current.has(n.id));notifications.forEach(n=>seenAlerts.current.add(n.id));if(settings.doNotDisturb||!settings.notifications.soundAlerts)return;const alert=added.find(n=>n.unread&&settings.channelSounds[n.channel]?.enabled);if(alert)playAlertTone(alert.channel,settings.channelSounds[alert.channel].volume);},[notifications,settings.doNotDisturb,settings.notifications.soundAlerts,settings.channelSounds]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(initial.selectedDeviceId);

  // Communications third-panel UI state
  const [commTab, setCommTabState] = useState<CommTab>('all');
  const [selectedLeadOnly, setSelectedLeadOnly] = useState(false);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [commActiveEmailThreadId, setCommActiveEmailThreadId] = useState<string | null>(null);
  const [commEmailFolder, setCommEmailFolder] = useState<EmailFolder>('inbox');
  const [commViewMode, setCommViewMode] = useState<
    'list' | 'thread' | 'contacts' | 'composeMessage'
  >('list');

  // Dialer state (initially empty)
  const [dialerNumber, setDialerNumberState] = useState('');
  const [callState, setCallState] = useState<'idle' | 'ringing' | 'active'>('idle');
  const [callSeconds, setCallSeconds] = useState(0);
  const [isMuted, setIsMuted] = useState(false);

  // Modals & toast
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  // Draft debounce timers and send idempotency lock
  const draftTimersRef = useRef<Record<string, number>>({});
  const sendingLocksRef = useRef<Set<string>>(new Set());
  const latestStateRef = useRef<PersistedState | null>(null);

  const showToast = useCallback(
    (message: string, opts?: { undoAction?: () => void; undoLabel?: string }) => {
      setToast({ message, undoAction: opts?.undoAction, undoLabel: opts?.undoLabel });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), toast.undoAction ? 4500 : 2500);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Keep latest state ref for immediate persistence & beforeunload recovery
  const persistPayload = useMemo<PersistedState>(
    () => ({
      activePage,
      mailboxes,
      selectedMailboxId,
      leads,
      threads,
      emailThreads,
      emailDrafts,
      notifications,
      selectedLeadId,
      selectedEmailThreadId,
      emailFolder,
      drafts,
      notifDrafts,
      settings,
      selectedDeviceId,
    }),
    [
      activePage,
      mailboxes,
      selectedMailboxId,
      leads,
      threads,
      emailThreads,
      emailDrafts,
      notifications,
      selectedLeadId,
      selectedEmailThreadId,
      emailFolder,
      drafts,
      notifDrafts,
      settings,
      selectedDeviceId,
    ]
  );

  latestStateRef.current = persistPayload;

  const writeStateNow = useCallback((stateToSave: PersistedState): boolean => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stateToSave));
      return true;
    } catch {
      return false;
    }
  }, []);

  const [localSaveFailed, setLocalSaveFailed] = useState(false);
  useEffect(() => {
    setLocalSaveFailed(!writeStateNow(persistPayload));
  }, [persistPayload, writeStateNow]);

  const flushPendingDraftSaves = useCallback(() => {
    Object.values(draftTimersRef.current).forEach((timerId) => window.clearTimeout(timerId));
    draftTimersRef.current = {};

    setEmailDrafts((prev) =>
      prev.map((d) =>
        d.saveStatus === 'saving'
          ? {
              ...d,
              saveStatus: 'saved_local',
              updatedAt: Date.now(),
              updatedTimeLabel: formatCurrentTimeShort(),
            }
          : d
      )
    );
    if (latestStateRef.current) {
      writeStateNow(latestStateRef.current);
    }
  }, [writeStateNow]);

  // Guarantee zero data loss on tab reload/close
  useEffect(() => {
    const onBeforeUnload = () => {
      if (latestStateRef.current) {
        writeStateNow(latestStateRef.current);
      }
    };
    const onVisibility = () => { if (document.hidden) onBeforeUnload(); };
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('pagehide', onBeforeUnload);
    document.addEventListener('visibilitychange', onVisibility);
    return () => { window.removeEventListener('beforeunload', onBeforeUnload); window.removeEventListener('pagehide', onBeforeUnload); document.removeEventListener('visibilitychange', onVisibility); };
  }, [writeStateNow]);

  // Dialer call timer
  useEffect(() => {
    if (callState === 'ringing') {
      const connectTimer = window.setTimeout(() => setCallState('active'), 1100);
      return () => window.clearTimeout(connectTimer);
    }
    if (callState === 'active') {
      const interval = window.setInterval(() => setCallSeconds((s) => s + 1), 1000);
      return () => window.clearInterval(interval);
    }
    return undefined;
  }, [callState]);

  const connectedMailboxes = useMemo(
    () => mailboxes.filter((m) => m.connectionState !== 'error'),
    [mailboxes]
  );

  const activeMailbox = useMemo(
    () => mailboxes.find((m) => m.id === selectedMailboxId) ?? null,
    [mailboxes, selectedMailboxId]
  );

  const selectedLead = useMemo(
    () => leads.find((l) => l.id === selectedLeadId) ?? leads[0] ?? null,
    [leads, selectedLeadId]
  );

  const setActivePage = useCallback(
    (page: AppPage) => {
      flushPendingDraftSaves();
      setActivePageState(page);
    },
    [flushPendingDraftSaves]
  );

  const setSelectedMailboxId = useCallback(
    (id: string) => {
      flushPendingDraftSaves();
      setSelectedMailboxIdState(id);
    },
    [flushPendingDraftSaves]
  );

  const setEmailFolder = useCallback(
    (folder: EmailFolder) => {
      flushPendingDraftSaves();
      setEmailFolderState(folder);
    },
    [flushPendingDraftSaves]
  );

  const selectLead = useCallback(
    (id: string) => {
      flushPendingDraftSaves();
      setSelectedLeadId(id);
    },
    [flushPendingDraftSaves]
  );

  const navigateLead = useCallback(
    (dir: -1 | 1) => {
      if (leads.length === 0) return;
      flushPendingDraftSaves();
      const idx = leads.findIndex((l) => l.id === selectedLead?.id);
      const nextIdx = idx < 0 ? 0 : (idx + dir + leads.length) % leads.length;
      setSelectedLeadId(leads[nextIdx].id);
    },
    [leads, selectedLead, flushPendingDraftSaves]
  );

  // Canonical unread/folder counts (consistent unit: threads; Drafts = materialized saved drafts; Tracked = opened tracked threads)
  const getMailboxUnreadCount = useCallback(
    (mailboxId: string) => {
      return emailThreads.filter(
        (t) =>
          t.folder === 'inbox' &&
          t.unread &&
          (mailboxId === 'all' || t.mailboxId === mailboxId)
      ).length;
    },
    [emailThreads]
  );

  const getFolderBadgeCount = useCallback(
    (folder: EmailFolder, mailboxScope?: string) => {
      const scope = mailboxScope ?? selectedMailboxId;
      const inScope = (mbId: string) => scope === 'all' || mbId === scope;

      if (folder === 'inbox') {
        return emailThreads.filter((t) => t.folder === 'inbox' && t.unread && inScope(t.mailboxId))
          .length;
      }
      if (folder === 'snoozed') {
        return emailThreads.filter((t) => t.folder === 'snoozed' && inScope(t.mailboxId)).length;
      }
      if (folder === 'scheduled') {
        return emailThreads.filter((t) => t.folder === 'scheduled' && inScope(t.mailboxId)).length;
      }
      if (folder === 'drafts') {
        return emailDrafts.filter((d) => d.materialized && inScope(d.mailboxId)).length;
      }
      if (folder === 'tracked') {
        return emailThreads.filter((t) => {
          if (!inScope(t.mailboxId) || t.folder === 'trash' || t.folder === 'spam') return false;
          const tr = getThreadTrackingSummary(t);
          return Boolean(tr && tr.enabled && tr.sendState === 'sent' && tr.openCount > 0);
        }).length;
      }
      if (folder === 'favorites') {
        return emailThreads.filter(
          (t) => t.starred && t.folder !== 'trash' && t.folder !== 'spam' && inScope(t.mailboxId)
        ).length;
      }
      if (folder === 'spam') {
        return emailThreads.filter((t) => t.folder === 'spam' && inScope(t.mailboxId)).length;
      }
      if (folder === 'trash') {
        return emailThreads.filter((t) => t.folder === 'trash' && inScope(t.mailboxId)).length;
      }
      return 0;
    },
    [emailThreads, emailDrafts, selectedMailboxId]
  );

  const syncMailbox = useCallback(
    (mailboxId: string) => {
      const target = mailboxes.find((m) => m.id === mailboxId);
      if (!target) return;
      if (target.connectionState === 'error') {
        showToast(`${target.email} needs reconnection before syncing`);
        return;
      }
      setMailboxes((prev) =>
        prev.map((m) => (m.id === mailboxId ? { ...m, connectionState: 'syncing' } : m))
      );
      window.setTimeout(() => {
        setMailboxes((prev) =>
          prev.map((m) =>
            m.id === mailboxId
              ? { ...m, connectionState: 'connected', lastSyncedLabel: 'Just now' }
              : m
          )
        );
        showToast(`Synced ${target.email} (local state)`);
      }, 450);
    },
    [mailboxes, showToast]
  );

  const reconnectMailboxLocal = useCallback(
    (mailboxId: string) => {
      showToast('Server OAuth/IMAP reconnection requires a live mail backend');
      setMailboxes((prev) =>
        prev.map((m) =>
          m.id === mailboxId
            ? {
                ...m,
                connectionError:
                  'Live IMAP/OAuth server endpoint is not connected in this offline/local preview.',
              }
            : m
        )
      );
    },
    [showToast]
  );

  const updateMailboxSettings = useCallback(
    (mailboxId: string, updates: Partial<MailboxAccount>) => {
      setMailboxes((prev) => prev.map((m) => (m.id === mailboxId ? { ...m, ...updates } : m)));
      showToast('Mailbox preference updated');
    },
    [showToast]
  );

  // Sync read state across EmailThreads, CommThreads, and Notifications cleanly (single canonical pipeline)
  const markEmailThreadsRead = useCallback((threadIds: string[], unread: boolean) => {
    const idSet = new Set(threadIds);
    setEmailThreads((prev) => prev.map((t) => (idSet.has(t.id) ? { ...t, unread } : t)));
    setThreads((prev) =>
      prev.map((t) => (t.emailThreadId && idSet.has(t.emailThreadId) ? { ...t, unread } : t))
    );
    if (!unread) {
      setNotifications((prev) =>
        prev.map((n) => (n.emailThreadId && idSet.has(n.emailThreadId) ? { ...n, unread: false } : n))
      );
    }
  }, []);

  const openEmailThread = useCallback(
    (threadId: string) => {
      flushPendingDraftSaves();
      setSelectedEmailThreadId(threadId);
      const found = emailThreads.find((t) => t.id === threadId);
      if (found?.unread) {
        markEmailThreadsRead([threadId], false);
      }
    },
    [emailThreads, markEmailThreadsRead, flushPendingDraftSaves]
  );

  const toggleEmailThreadStar = useCallback((threadId: string) => {
    setEmailThreads((prev) =>
      prev.map((t) => (t.id === threadId ? { ...t, starred: !t.starred } : t))
    );
  }, []);

  const toggleEmailThreadImportant = useCallback((threadId: string) => {
    setEmailThreads((prev) =>
      prev.map((t) => (t.id === threadId ? { ...t, important: !t.important } : t))
    );
  }, []);

  const moveEmailThreadsToFolder = useCallback(
    (threadIds: string[], folder: ThreadStorageFolder) => {
      if (threadIds.length === 0) return;
      const idSet = new Set(threadIds);
      const previousFolders = new Map<string, ThreadStorageFolder>();
      emailThreads.forEach((t) => {
        if (idSet.has(t.id)) previousFolders.set(t.id, t.folder);
      });

      setEmailThreads((prev) => prev.map((t) => (idSet.has(t.id) ? { ...t, folder } : t)));

      const labelMap: Record<ThreadStorageFolder, string> = {
        inbox: 'Inbox',
        sent: 'Sent',
        scheduled: 'Scheduled',
        snoozed: 'Snoozed',
        archived: 'All Mail (Archived)',
        spam: 'Spam',
        trash: 'Trash',
      };
      showToast(
        `${threadIds.length === 1 ? 'Conversation' : `${threadIds.length} conversations`} moved to ${labelMap[folder]}`,
        {
          undoLabel: 'Undo',
          undoAction: () => {
            setEmailThreads((prev) =>
              prev.map((t) =>
                previousFolders.has(t.id) ? { ...t, folder: previousFolders.get(t.id)! } : t
              )
            );
          },
        }
      );
    },
    [emailThreads, showToast]
  );

  const restoreEmailThreadsFromTrash = useCallback(
    (threadIds: string[]) => {
      if (threadIds.length === 0) return;
      const idSet = new Set(threadIds);
      setEmailThreads((prev) =>
        prev.map((t) => {
          if (!idSet.has(t.id)) return t;
          const lastMsg = getLatestMessage(t);
          const target: ThreadStorageFolder = lastMsg?.direction === 'out' && t.messages.length === 1 ? 'sent' : 'inbox';
          return { ...t, folder: target };
        })
      );
      showToast(
        `Restored ${threadIds.length === 1 ? 'conversation' : `${threadIds.length} conversations`}`
      );
    },
    [showToast]
  );

  const permanentlyDeleteEmailThreads = useCallback(
    (threadIds: string[]) => {
      if (threadIds.length === 0) return;
      const idSet = new Set(threadIds);
      setEmailThreads((prev) => prev.filter((t) => !idSet.has(t.id)));
      setThreads((prev) => prev.filter((t) => !t.emailThreadId || !idSet.has(t.emailThreadId)));
      if (selectedEmailThreadId && idSet.has(selectedEmailThreadId)) {
        setSelectedEmailThreadId(null);
      }
      if (commActiveEmailThreadId && idSet.has(commActiveEmailThreadId)) {
        setCommActiveEmailThreadId(null);
        setCommViewMode('list');
      }
      showToast('Deleted permanently');
    },
    [selectedEmailThreadId, commActiveEmailThreadId, showToast]
  );

  // Local test-only tracking open simulator (explicitly never marks lead as replied/answered)
  const recordLocalTestOpenEvent = useCallback(
    (threadId: string, messageId: string, suspectedAutomated = false) => {
      const nowTime = formatCurrentTimeShort();
      const nowTs = Math.floor(Date.now() / 1000);
      const thread = emailThreads.find((t) => t.id === threadId);
      if (!thread) return;
      const msg = thread.messages.find((m) => m.id === messageId);
      if (!msg || !msg.tracking?.enabled || msg.tracking.sendState !== 'sent') return;

      const isFirstOpen = msg.tracking.openCount === 0;
      const newEvent = {
        id: `ev-local-${Date.now()}`,
        timestamp: `Today, ${nowTime}`,
        sortTimestamp: nowTs,
        suspectedAutomated,
        sourceNote: suspectedAutomated
          ? 'Suspected privacy proxy or scanner prefetch (local test)'
          : 'Simulated tracking pixel event (local test)',
      };

      setEmailThreads((prev) =>
        prev.map((t) =>
          t.id !== threadId
            ? t
            : {
                ...t,
                messages: t.messages.map((m) => {
                  if (m.id !== messageId || !m.tracking) return m;
                  const events = [...m.tracking.events, newEvent];
                  const hasReliable = events.some((ev) => !ev.suspectedAutomated);
                  return {
                    ...m,
                    tracking: {
                      ...m.tracking,
                      openCount: events.length,
                      lastOpenedAt: newEvent.timestamp,
                      suspectedAutomatedOnly: !hasReliable,
                      events,
                    },
                  };
                }),
              }
        )
      );

      // Optional first-open notification controlled by user preference (suppress repeat open spam)
      if (isFirstOpen && settings.notifications.trackedOpenAlerts && !suspectedAutomated) {
        const mb = mailboxes.find((m) => m.id === thread.mailboxId);
        const lead = leads.find((l) => l.id === thread.leadId);
        const recipientLabel = lead
          ? getOwnerFullName(lead.ownerFirstName, lead.ownerLastName)
          : msg.to[0] || 'Recipient';

        setNotifications((prev) => [
          {
            id: `notif-open-${Date.now()}`,
            kind: 'email_open',
            leadId: thread.leadId,
            mailboxId: thread.mailboxId,
            emailThreadId: thread.id,
            sender: recipientLabel,
            senderAddressOrPhone: msg.to[0],
            channel: 'email',
            accountLabel: mb?.email,
            time: nowTime,
            sortTimestamp: nowTs,
            preview: `Open detected, ${thread.subject}`,
            unread: true,
            canCall: false,
            canReply: false,
          },
          ...prev,
        ]);
      }

      showToast(
        suspectedAutomated
          ? 'Recorded suspected proxy scan (local test)'
          : 'Recorded open event (local test)'
      );
    },
    [emailThreads, mailboxes, leads, settings.notifications.trackedOpenAlerts, showToast]
  );

  // Pick default authorized mailbox for new drafts
  const resolveDefaultSendingMailbox = useCallback(
    (preferredMailboxId?: string): MailboxAccount | null => {
      if (preferredMailboxId && preferredMailboxId !== 'all') {
        const exact = mailboxes.find(
          (m) => m.id === preferredMailboxId && m.connectionState !== 'error'
        );
        if (exact) return exact;
      }
      if (selectedMailboxId !== 'all') {
        const current = mailboxes.find(
          (m) => m.id === selectedMailboxId && m.connectionState !== 'error'
        );
        if (current) return current;
      }
      return connectedMailboxes[0] ?? mailboxes[0] ?? null;
    },
    [mailboxes, selectedMailboxId, connectedMailboxes]
  );

  // Unified Gmail-style Composer & Automatic Draft Engine
  const openComposeDraft = useCallback(
    (opts?: OpenComposeOptions): string => {
      flushPendingDraftSaves();
      const mb = resolveDefaultSendingMailbox(opts?.mailboxId);
      const fromAddress = mb?.email ?? 'unconfigured@iphonelink.example';
      const defaultSig = settings.autoEmailSignature ? mb?.signatures.find((s) => s.id === mb.defaultSignatureId) : undefined;
      const template = opts?.bodyHtml === undefined && opts?.bodyText === undefined ? [...EMAIL_TEMPLATES, ...settings.customEmailTemplates].find(t => t.id === settings.defaultEmailTemplateId) : undefined;
      const initialBodyHtml = sanitizeEmailHtml(opts?.bodyHtml ?? (opts?.bodyText !== undefined ? plainTextToHtml(opts.bodyText) : (template?.bodyHtml ?? '') + (defaultSig ? `<p><br /></p>${defaultSig.html}` : '')));
      const initialBodyText = htmlToPlainText(initialBodyHtml);

      const draftId = `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const to = opts?.to ?? [];
      const cc = opts?.cc ?? [];
      const bcc = opts?.bcc ?? [];
      const subject = opts?.subject ?? template?.subject ?? '';
      const attachments = opts?.attachments ?? [];
      const hasContent =
        to.length > 0 ||
        cc.length > 0 ||
        bcc.length > 0 ||
        subject.trim().length > 0 ||
        initialBodyText.trim().length > 0 ||
        attachments.length > 0;

      const newDraft: EmailDraft = {
        id: draftId,
        mailboxId: mb?.id ?? 'mb-none',
        fromAddress,
        leadId: opts?.leadId,
        mode: 'new',
        to,
        cc,
        bcc,
        showCcBcc: cc.length > 0 || bcc.length > 0,
        subject,
        bodyHtml: initialBodyHtml,
        bodyText: initialBodyText,
        attachments,
        trackingEnabled: mb?.defaultTrackingEnabled ?? true,
        plainTextMode: false,
        priority: 'normal',
        signatureId: defaultSig?.id,
        sendAllConfirmationRequired: opts?.sendAllConfirmationRequired ?? false,
        windowState: opts?.windowState ?? 'floating',
        updatedAt: Date.now(),
        updatedTimeLabel: formatCurrentTimeShort(),
        saveStatus: hasContent ? 'saved_local' : 'idle',
        materialized: hasContent,
      };

      setEmailDrafts((prev) => [newDraft, ...prev]);
      if (!opts?.stayOnCurrentPage && newDraft.windowState !== 'closed' && newDraft.windowState !== 'inline') {
        setActivePage('Email');
      }
      return draftId;
    },
    [flushPendingDraftSaves, resolveDefaultSendingMailbox, setActivePage, settings.autoEmailSignature, settings.defaultEmailTemplateId, settings.customEmailTemplates]
  );

  const openReplyDraft = useCallback(
    (opts: OpenReplyOptions): string => {
      flushPendingDraftSaves();
      const thread = emailThreads.find((t) => t.id === opts.threadId);
      if (!thread) return openComposeDraft();

      const targetMsg =
        (opts.messageId ? thread.messages.find((m) => m.id === opts.messageId) : null) ??
        getLatestMessage(thread);

      // Replies ALWAYS default to the actual receiving account of the thread, never silently switched
      const receivingMb =
        mailboxes.find((m) => m.id === thread.mailboxId) ?? resolveDefaultSendingMailbox();
      const fromAddress = receivingMb?.email ?? 'daniel.carter@iphonelink.example';
      const defaultSig = receivingMb?.signatures.find(
        (s) => s.id === receivingMb.defaultSignatureId
      );

      let to: string[] = [];
      let cc: string[] = [];
      if (targetMsg) {
        if (opts.mode === 'reply') {
          to =
            targetMsg.direction === 'in'
              ? [targetMsg.fromAddress]
              : [...targetMsg.to];
        } else if (opts.mode === 'replyAll') {
          const allTo =
            targetMsg.direction === 'in'
              ? [targetMsg.fromAddress, ...targetMsg.to]
              : [...targetMsg.to];
          to = Array.from(
            new Set(
              allTo.filter((addr) => addr.toLowerCase() !== fromAddress.toLowerCase())
            )
          );
          cc = Array.from(
            new Set(
              (targetMsg.cc ?? []).filter(
                (addr) =>
                  addr.toLowerCase() !== fromAddress.toLowerCase() &&
                  !to.some((tAddr) => tAddr.toLowerCase() === addr.toLowerCase())
              )
            )
          );
        } else if (opts.mode === 'forward') {
          to = [];
          cc = [];
        }
      }

      const baseSubject = thread.subject.replace(/^(Re:|Fwd:)\s*/i, '');
      const subject =
        opts.mode === 'forward' ? `Fwd: ${baseSubject}` : `Re: ${baseSubject}`;

      const quotedHtml = targetMsg
        ? `<div class="quoted-block"><p>On ${targetMsg.dateLabel} at ${targetMsg.time}, ${targetMsg.fromName} &lt;${targetMsg.fromAddress}&gt; wrote:</p><blockquote>${targetMsg.bodyHtml}</blockquote></div>`
        : '';

      // Reuse existing draft for this thread regardless of previous mode/windowState so clicking any reply/forward arrow works immediately
      const existing =
        emailDrafts.find((d) => d.threadId === opts.threadId && d.windowState !== 'closed') ??
        emailDrafts.find((d) => d.threadId === opts.threadId);
      if (existing) {
        const nextWindow = opts.windowState ?? 'inline';
        const nextAttachments =
          opts.mode === 'forward' && existing.attachments.length === 0 && targetMsg?.attachments
            ? targetMsg.attachments.map((a) => ({ ...a }))
            : existing.attachments;
        setEmailDrafts((prev) =>
          prev.map((d) =>
            d.id === existing.id
              ? {
                  ...d,
                  mode: opts.mode,
                  replyToMessageId: targetMsg?.id ?? d.replyToMessageId,
                  to,
                  cc,
                  showCcBcc: cc.length > 0 || d.bcc.length > 0,
                  subject,
                  showSubjectOverride: opts.mode === 'forward',
                  quotedHtml,
                  showQuoted: opts.mode === 'forward' ? true : d.showQuoted,
                  attachments: nextAttachments,
                  windowState: nextWindow,
                  updatedAt: Date.now(),
                  updatedTimeLabel: formatCurrentTimeShort(),
                  bodyText: opts.initialBodyText
                    ? `${opts.initialBodyText}${d.bodyText ? `\n\n${d.bodyText}` : ''}`
                    : d.bodyText,
                  bodyHtml: opts.initialBodyText
                    ? `${plainTextToHtml(opts.initialBodyText)}${d.bodyHtml}`
                    : d.bodyHtml,
                  materialized: d.materialized || Boolean(opts.initialBodyText),
                }
              : d
          )
        );
        return existing.id;
      }

      const initialBodyText = opts.initialBodyText ?? '';
      const initialBodyHtml = initialBodyText
        ? plainTextToHtml(initialBodyText)
        : defaultSig
          ? `<p><br /></p>${defaultSig.html}`
          : '';

      const draftId = `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newDraft: EmailDraft = {
        id: draftId,
        mailboxId: receivingMb?.id ?? thread.mailboxId,
        fromAddress,
        leadId: thread.leadId,
        threadId: thread.id,
        replyToMessageId: targetMsg?.id,
        mode: opts.mode,
        to,
        cc,
        bcc: [],
        showCcBcc: cc.length > 0,
        subject,
        showSubjectOverride: opts.mode === 'forward',
        bodyHtml: initialBodyHtml,
        bodyText: initialBodyText,
        quotedHtml,
        showQuoted: opts.mode === 'forward',
        attachments:
          opts.mode === 'forward' && targetMsg?.attachments
            ? targetMsg.attachments.map((a) => ({ ...a }))
            : [],
        trackingEnabled: receivingMb?.defaultTrackingEnabled ?? true,
        plainTextMode: false,
        priority: 'normal',
        signatureId: defaultSig?.id,
        windowState: opts.windowState ?? 'inline',
        updatedAt: Date.now(),
        updatedTimeLabel: formatCurrentTimeShort(),
        saveStatus: initialBodyText ? 'saved_local' : 'idle',
        materialized: Boolean(initialBodyText || (opts.mode === 'forward' && targetMsg?.attachments?.length)),
      };

      setEmailDrafts((prev) => [newDraft, ...prev]);
      return draftId;
    },
    [emailThreads, emailDrafts, mailboxes, resolveDefaultSendingMailbox, openComposeDraft, flushPendingDraftSaves]
  );

  const openExistingDraft = useCallback(
    (draftId: string, windowState: ComposerWindowState = 'floating') => {
      flushPendingDraftSaves();
      if (windowState === 'floating' || windowState === 'expanded') setActivePage('Email');
      setEmailDrafts((prev) =>
        prev.map((d) => (d.id === draftId ? { ...d, windowState } : d))
      );
    },
    [flushPendingDraftSaves, setActivePage]
  );

  const updateDraft = useCallback(
    (draftId: string, update: Partial<EmailDraft> | ((draft:EmailDraft)=>Partial<EmailDraft>), immediate = false) => {
      setEmailDrafts((prev) =>
        prev.map((d) => {
          if (d.id !== draftId) return d;
          const patch = typeof update === "function" ? update(d) : update;
          const next: EmailDraft = {
            ...d,
            ...patch,
            updatedAt: Date.now(),
            updatedTimeLabel: formatCurrentTimeShort(),
            lastSendError: patch.lastSendError !== undefined ? patch.lastSendError : d.lastSendError,
          };
          next.materialized = d.materialized || isDraftMeaningful(next);
          next.saveStatus = next.materialized
            ? immediate
              ? 'saved_local'
              : 'saving'
            : 'idle';
          return next;
        })
      );

      if (draftTimersRef.current[draftId]) {
        window.clearTimeout(draftTimersRef.current[draftId]);
        delete draftTimersRef.current[draftId];
      }

      if (!immediate) {
        draftTimersRef.current[draftId] = window.setTimeout(() => {
          delete draftTimersRef.current[draftId];
          setEmailDrafts((prev) =>
            prev.map((d) => {
              if (d.id !== draftId || !d.materialized) return d;
              return {
                ...d,
                saveStatus: 'saved_local',
                updatedAt: Date.now(),
                updatedTimeLabel: formatCurrentTimeShort(),
              };
            })
          );
        }, 650);
      }
    },
    []
  );

  const setDraftWindowState = useCallback(
    (draftId: string, windowState: ComposerWindowState) => {
      flushPendingDraftSaves();
      if (windowState === 'floating' || windowState === 'expanded') setActivePage('Email');
      setEmailDrafts((prev) =>
        prev.map((d) =>
          d.id === draftId
            ? {
                ...d,
                windowState,
                saveStatus: d.materialized ? 'saved_local' : d.saveStatus,
              }
            : d
        )
      );
    },
    [flushPendingDraftSaves, setActivePage]
  );

  const saveAndCloseDraft = useCallback(
    (draftId: string) => {
      if (draftTimersRef.current[draftId]) {
        window.clearTimeout(draftTimersRef.current[draftId]);
        delete draftTimersRef.current[draftId];
      }
      const target = emailDrafts.find((d) => d.id === draftId);
      if (!target) return;

      if (!isDraftMeaningful(target) && !target.materialized) {
        // Do not pollute Drafts with empty untouched compose shells
        setEmailDrafts((prev) => prev.filter((d) => d.id !== draftId));
        return;
      }

      setEmailDrafts((prev) =>
        prev.map((d) =>
          d.id === draftId
            ? {
                ...d,
                materialized: true,
                windowState: 'closed',
                saveStatus: 'saved_local',
                updatedAt: Date.now(),
                updatedTimeLabel: formatCurrentTimeShort(),
              }
            : d
        )
      );
      showToast('Draft saved locally');
    },
    [emailDrafts, showToast]
  );

  const discardDraft = useCallback(
    (draftId: string) => {
      if (draftTimersRef.current[draftId]) {
        window.clearTimeout(draftTimersRef.current[draftId]);
        delete draftTimersRef.current[draftId];
      }
      const removed = emailDrafts.find((d) => d.id === draftId);
      setEmailDrafts((prev) => prev.filter((d) => d.id !== draftId));
      if (removed && (removed.materialized || isDraftMeaningful(removed))) {
        showToast('Draft discarded', {
          undoLabel: 'Undo',
          undoAction: () => {
            setEmailDrafts((prev) => [
              { ...removed, windowState: removed.windowState === 'closed' ? 'floating' : removed.windowState },
              ...prev.filter((d) => d.id !== removed.id),
            ]);
          },
        });
      }
    },
    [emailDrafts, showToast]
  );

  const sendDraft = useCallback(
    (draftId: string, simulateFailure = false): { ok: boolean; error?: string } => {
      if (sendingLocksRef.current.has(draftId)) {
        return { ok: false, error: 'Send already in progress' };
      }
      const draft = emailDrafts.find((d) => d.id === draftId);
      if (!draft) return { ok: false, error: 'Draft not found' };

      const sendingMailbox = mailboxes.find((m) => m.id === draft.mailboxId);
      if (sendingMailbox && sendingMailbox.connectionState === 'error') {
        const err = `Mailbox ${sendingMailbox.email} is disconnected. Switch From account or reconnect.`;
        updateDraft(draftId, { lastSendError: err }, true);
        return { ok: false, error: err };
      }

      const recipients = resolveDraftRecipients(draft);
      if (recipients.invalid.length) {
        const err = 'Check invalid recipient addresses before sending.';
        updateDraft(draftId, { lastSendError: err }, true);
        return { ok: false, error: err };
      }
      const { to: validTo, cc: validCc, bcc: validBcc } = recipients;

      if (validTo.length === 0 && validCc.length === 0 && validBcc.length === 0) {
        const err = 'Add at least one valid recipient address.';
        updateDraft(draftId, { lastSendError: err }, true);
        return { ok: false, error: err };
      }

      const hasFailedAttachment = draft.attachments.some((a) => a.uploadState === 'error' || a.uploadState === 'uploading');
      if (hasFailedAttachment) {
        const err = 'Remove or retry failed attachments before sending.';
        updateDraft(draftId, { lastSendError: err }, true);
        return { ok: false, error: err };
      }

      sendingLocksRef.current.add(draftId);

      try {
        if (simulateFailure) {
          const err = 'Mail transport rejected message (simulated failure). Draft preserved.';
          updateDraft(draftId, { lastSendError: err, materialized: true }, true);
          showToast(err);
          return { ok: false, error: err };
        }

        const nowTime = formatCurrentTimeShort();
        const nowTs = Math.floor(Date.now() / 1000);
        const variableLead = leads.find(l=>l.id===draft.leadId) ?? leads.find(l=>l.emails.some(e=>validTo.includes(e)));
        const values=leadVariableValues(variableLead,settings.customVariables,sendingMailbox);
        const subjectResult=resolveVariables(draft.subject,values);const bodyResult=resolveVariables(draft.bodyText,values);const htmlResult=resolveVariables(draft.bodyHtml,values,true);
        const missing=[...new Set([...subjectResult.missing,...bodyResult.missing,...htmlResult.missing])];if(missing.length){const error=`Missing variable values: ${missing.join(', ')}`;updateDraft(draftId,{lastSendError:error},true);return {ok:false,error};}
        const subject = subjectResult.rendered.trim() || '(No subject)';
        const cleanBodyHtml = draft.plainTextMode
          ? plainTextToHtml(bodyResult.rendered)
          : sanitizeEmailHtml(htmlResult.rendered || plainTextToHtml(bodyResult.rendered));
        const finalHtml =
          draft.quotedHtml && (draft.mode !== 'new')
            ? `${cleanBodyHtml}${draft.quotedHtml}`
            : cleanBodyHtml;
        const finalText = bodyResult.rendered.trim() || htmlToPlainText(cleanBodyHtml);

        const targetLead =
          leads.find((l) => l.id === draft.leadId) ??
          leads.find((l) => l.emails.some((e) => validTo.includes(e))) ??
          null;

        const existingThread = draft.threadId
          ? emailThreads.find((t) => t.id === draft.threadId)
          : undefined;
        const parentMsg = existingThread ? getLatestMessage(existingThread) : undefined;
        const newThreadId = existingThread ? existingThread.id : `eth-sent-${Date.now()}`;
        const newMsgId = `emsg-${Date.now()}`;

        const newMessage: EmailThreadMessage = {
          id: newMsgId,
          threadId: newThreadId,
          mailboxId: draft.mailboxId,
          messageIdHeader: `<${newMsgId}@iphonelink.example>`,
          inReplyToHeader: parentMsg?.messageIdHeader,
          referencesHeaders: parentMsg
            ? [...(parentMsg.referencesHeaders ?? []), parentMsg.messageIdHeader]
            : undefined,
          direction: 'out',
          fromName: sendingMailbox?.displayName ?? draft.fromAddress,
          fromAddress: draft.fromAddress,
          to: validTo,
          cc: validCc.length > 0 ? validCc : undefined,
          bcc: validBcc.length > 0 ? validBcc : undefined,
          subject,
          bodyHtml: finalHtml,
          bodyText: finalText,
          dateLabel: 'Today',
          time: nowTime,
          sortTimestamp: nowTs,
          attachments: draft.attachments.length > 0 ? draft.attachments : undefined,
          tracking: {
            enabled: draft.trackingEnabled,
            trackingToken: draft.trackingEnabled ? `trk-${Date.now()}` : undefined,
            sendState: 'sent',
            openCount: 0,
            events: [],
          },
        };

        if (existingThread) {
          setEmailThreads((prev) =>
            prev
              .map((t) =>
                t.id === existingThread.id
                  ? {
                      ...t,
                      messages: [...t.messages, newMessage],
                      lastDateLabel: 'Today',
                      lastTime: nowTime,
                      sortTimestamp: nowTs,
                      unread: false,
                    }
                  : t
              )
              .sort((a, b) => b.sortTimestamp - a.sortTimestamp)
          );
        } else {
          const createdThread: EmailThread = {
            id: newThreadId,
            mailboxId: draft.mailboxId,
            leadId: targetLead?.id,
            subject,
            folder: 'sent',
            starred: false,
            unread: false,
            messages: [newMessage],
            lastDateLabel: 'Today',
            lastTime: nowTime,
            sortTimestamp: nowTs,
          };
          setEmailThreads((prev) => [createdThread, ...prev]);
        }

        // Sync Communications email thread item
        const primaryRecipient = validTo[0] ?? validCc[0] ?? validBcc[0] ?? 'Recipient';
        setThreads((prev) => {
          const existingComm = prev.find((t) => t.emailThreadId === newThreadId);
          if (existingComm) {
            return prev
              .map((t) =>
                t.id === existingComm.id
                  ? {
                      ...t,
                      lastTime: nowTime,
                      sortTimestamp: nowTs,
                      preview: subject,
                      unread: false,
                    }
                  : t
              )
              .sort((a, b) => b.sortTimestamp - a.sortTimestamp);
          }
          return [
            {
              id: `thr-email-${Date.now()}`,
              leadId: targetLead?.id ?? 'custom',
              contactName: targetLead
                ? getOwnerFullName(targetLead.ownerFirstName, targetLead.ownerLastName)
                : primaryRecipient,
              phoneOrAddress: primaryRecipient,
              kind: 'email',
              lastTime: nowTime,
              sortTimestamp: nowTs,
              preview: subject,
              unread: false,
              emailThreadId: newThreadId,
            },
            ...prev,
          ];
        });

        // Log lead activity
        if (targetLead) {
          setLeads((prev) =>
            prev.map((l) =>
              l.id === targetLead.id
                ? {
                    ...l,
                    lastContact: `Today, ${nowTime}`,
                    lastActivityTime: nowTime,
                    activities: [
                      {
                        id: `act-em-${Date.now()}`,
                        type: 'email',
                        summary: `Sent email: ${subject}`,
                        detail: `To ${validTo.join(', ')}${validBcc.length ? ` (+${validBcc.length} BCC)` : ''}`,
                        timestamp: `Today, ${nowTime}`,
                        actor: sendingMailbox?.displayName ?? 'Daniel Carter',
                      },
                      ...l.activities,
                    ],
                  }
                : l
            )
          );
        }

        // Remove draft ONLY after confirmed send outcome
        if (draftTimersRef.current[draftId]) {
          window.clearTimeout(draftTimersRef.current[draftId]);
          delete draftTimersRef.current[draftId];
        }
        setEmailDrafts((prev) => prev.filter((d) => d.id !== draftId));
        showToast('Message saved to Sent (local workspace, no external mail transmitted)');
        return { ok: true };
      } finally {
        sendingLocksRef.current.delete(draftId);
      }
    },
    [emailDrafts, mailboxes, leads, emailThreads, updateDraft, showToast, settings.customVariables]
  );

  // Leads mutations (preserved intact)
  const addLead = useCallback(
    (
      input: Omit<
        Lead,
        'id' | 'sortTimestamp' | 'lastActivityTime' | 'followUps' | 'activities'
      >
    ) => {
      const newLead = makeLead(input);
      setLeads((prev) => [newLead, ...prev]);
      setSelectedLeadId(newLead.id);
      showToast(`Added ${newLead.company}`);
    },
    [showToast]
  );

  const mutateLeads = useCallback((fn: (leads: Lead[]) => Lead[]) => setLeads(fn), []);

  const updateLead = useCallback(
    (id: string, updates: Partial<Lead>) => {
      setLeads((prev) => prev.map((l) => (l.id === id ? { ...l, ...updates } : l)));
      showToast('Lead updated');
    },
    [showToast]
  );

  const updateLeadStatus = useCallback(
    (id: string, status: LeadStatus) => {
      const nowTime = formatCurrentTimeShort();
      setLeads((prev) =>
        prev.map((l) =>
          l.id === id
            ? {
                ...l,
                status,
                activities: [
                  {
                    id: `act-st-${Date.now()}`,
                    type: 'note',
                    summary: `Status updated to ${status}`,
                    timestamp: `Today, ${nowTime}`,
                    actor: 'Daniel Carter',
                  },
                  ...l.activities,
                ],
              }
            : l
        )
      );
      showToast(`Status set to ${status}`);
    },
    [showToast]
  );

  const updateLeadNotes = useCallback((id: string, notes: string) => {
    setLeads((prev) => prev.map((l) => (l.id === id ? { ...l, notes } : l)));
  }, []);

  const addFollowUp = useCallback(
    (leadId: string, title: string, dueLabel: string) => {
      const nowTime = formatCurrentTimeShort();
      const item = {
        id: `fu-${Date.now()}`,
        title: title.trim(),
        dueLabel: dueLabel.trim() || 'Tomorrow, 10:00AM',
        completed: false,
        createdAt: `Today, ${nowTime}`,
      };
      setLeads((prev) =>
        prev.map((l) =>
          l.id === leadId
            ? {
                ...l,
                nextFollowUp: item.dueLabel,
                followUps: [item, ...l.followUps],
                activities: [
                  {
                    id: `act-fu-${Date.now()}`,
                    type: 'followup',
                    summary: `Follow-up scheduled: ${item.title}`,
                    detail: `Due ${item.dueLabel}`,
                    timestamp: `Today, ${nowTime}`,
                    actor: 'Daniel Carter',
                  },
                  ...l.activities,
                ],
              }
            : l
        )
      );
      showToast('Follow-up added');
    },
    [showToast]
  );

  const toggleFollowUp = useCallback((leadId: string, followUpId: string) => {
    setLeads((prev) =>
      prev.map((l) =>
        l.id === leadId
          ? {
              ...l,
              followUps: l.followUps.map((f) =>
                f.id === followUpId ? { ...f, completed: !f.completed } : f
              ),
            }
          : l
      )
    );
  }, []);

  // Communications third panel actions
  const setCommTab = useCallback((tab: CommTab) => {
    setCommTabState(tab);
    setCommViewMode('list');
    setActiveThreadId(null);
    setCommActiveEmailThreadId(null);
  }, []);

  const setDraft = useCallback((key: string, text: string) => {
    setDrafts((prev) => ({ ...prev, [key]: text }));
  }, []);

  const sendMessageToThread = useCallback(
    (
      threadId: string,
      text: string,
      attachments?: AttachmentItem[],
      replyTo?: { id: string; sender: string; preview: string }
    ) => {
      const trimmed = text.trim();
      if (!trimmed && (!attachments || attachments.length === 0)) return;
      const nowTime = formatCurrentTimeShort();
      const nowTs = Math.floor(Date.now() / 1000);
      const previewText = trimmed || `Sent ${attachments?.[0]?.name ?? 'attachment'}`;
      const device = DIALER_DEVICES.find((d) => d.id === selectedDeviceId)?.name;

      let targetLeadId: string | null = null;
      let targetChannel: MessageChannel = 'sms';
      let targetName = '';

      setThreads((prev) => {
        const updated = prev.map((t) => {
          if (t.id !== threadId) return t;
          targetLeadId = t.leadId;
          targetChannel = t.kind === 'whatsapp' ? 'whatsapp' : 'sms';
          targetName = t.contactName;
          return {
            ...t,
            lastTime: nowTime,
            sortTimestamp: nowTs,
            preview: previewText,
            unread: false,
            messages: [
              ...(t.messages ?? []),
              {
                id: `msg-${Date.now()}`,
                direction: 'out' as const,
                text: trimmed,
                time: nowTime,
                dateGroup: 'Today',
                channel: targetChannel,
                senderDevice: device,
                attachments: attachments && attachments.length > 0 ? attachments : undefined,
                replyTo,
              },
            ],
          };
        });
        return updated.sort((a, b) => b.sortTimestamp - a.sortTimestamp);
      });

      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[threadId];
        return copy;
      });

      setNotifications((prev) =>
        prev.map((n) => (n.commThreadId === threadId ? { ...n, unread: false } : n))
      );

      if (targetLeadId) {
        setLeads((prev) =>
          prev.map((l) =>
            l.id === targetLeadId
              ? {
                  ...l,
                  lastActivityTime: nowTime,
                  lastContact: `Today, ${nowTime}`,
                  activities: [
                    {
                      id: `act-msg-${Date.now()}`,
                      type: 'message',
                      summary: `Outbound ${targetChannel === 'whatsapp' ? 'WhatsApp' : 'SMS'} to ${targetName}`,
                      detail: previewText,
                      timestamp: `Today, ${nowTime}`,
                      actor: 'Daniel Carter',
                    },
                    ...l.activities,
                  ],
                }
              : l
          )
        );
      }
    },
    [selectedDeviceId]
  );

  const openOrStartMessageThread = useCallback(
    (
      leadId: string | undefined,
      contactName: string,
      phone: string,
      channel: MessageChannel
    ) => {
      const formatted = formatPhoneUS(phone) || phone;
      const existing = threads.find(
        (t) =>
          t.kind === channel &&
          ((leadId && t.leadId === leadId && t.phoneOrAddress === formatted) ||
            t.phoneOrAddress === formatted)
      );
      setCommTabState('messages');
      if (existing) {
        setThreads((prev) =>
          prev.map((t) => (t.id === existing.id ? { ...t, unread: false } : t))
        );
        setActiveThreadId(existing.id);
        setCommActiveEmailThreadId(null);
        setCommViewMode('thread');
        return existing.id;
      }

      const newId = `thr-${channel}-${Date.now()}`;
      const nowTime = formatCurrentTimeShort();
      const newThread: CommThread = {
        id: newId,
        leadId: leadId ?? selectedLead?.id ?? 'custom',
        contactName: contactName || formatted,
        phoneOrAddress: formatted,
        kind: channel,
        lastTime: nowTime,
        sortTimestamp: Math.floor(Date.now() / 1000),
        preview: `New ${channel === 'whatsapp' ? 'WhatsApp' : 'SMS'} conversation`,
        unread: false,
        messages: [],
      };
      setThreads((prev) => [newThread, ...prev]);
      setActiveThreadId(newId);
      setCommActiveEmailThreadId(null);
      setCommViewMode('thread');
      return newId;
    },
    [threads, selectedLead]
  );

  const toggleThreadRead = useCallback((threadId: string) => {
    setThreads((prev) => prev.map((t) => (t.id === threadId ? { ...t, unread: !t.unread } : t)));
  }, []);

  const markAllThreadsRead = useCallback(() => {
    setThreads((prev) => prev.map((t) => ({ ...t, unread: false })));
    setEmailThreads((prev) => prev.map((t) => ({ ...t, unread: false })));
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
    showToast('All conversations marked read');
  }, [showToast]);

  // Dialer actions
  const setDialerNumber = useCallback((val: string) => {
    setDialerNumberState(formatPhoneUS(val));
  }, []);

  const logLocalCall = useCallback(
    (number: string, durationSec: number) => {
      const formatted = formatPhoneUS(number) || number;
      if (!formatted) return;
      const nowTime = formatCurrentTimeShort();
      const nowTs = Math.floor(Date.now() / 1000);
      const mins = Math.floor(durationSec / 60);
      const secs = durationSec % 60;
      const durStr = `${mins}:${String(secs).padStart(2, '0')}`;
      const matchedLead = leads.find(
        (l) => l.mobiles.includes(formatted) || l.landlines.includes(formatted)
      );
      const contactName = matchedLead
        ? getOwnerFullName(matchedLead.ownerFirstName, matchedLead.ownerLastName)
        : formatted;

      const entry = {
        id: `call-${Date.now()}`,
        direction: 'outbound' as const,
        number: formatted,
        time: nowTime,
        dateGroup: 'Today',
        outcome: durationSec > 0 ? 'Connected (local)' : 'Canceled',
        duration: durStr,
      };

      setThreads((prev) => {
        const existing = prev.find(
          (t) =>
            t.kind === 'call' &&
            ((matchedLead && t.leadId === matchedLead.id) || t.phoneOrAddress === formatted)
        );
        if (existing) {
          return prev
            .map((t) =>
              t.id === existing.id
                ? {
                    ...t,
                    lastTime: nowTime,
                    sortTimestamp: nowTs,
                    preview: `Outbound call (${durStr})`,
                    calls: [entry, ...(t.calls ?? [])],
                  }
                : t
            )
            .sort((a, b) => b.sortTimestamp - a.sortTimestamp);
        }
        return [
          {
            id: `thr-call-${Date.now()}`,
            leadId: matchedLead?.id ?? 'custom',
            contactName,
            phoneOrAddress: formatted,
            kind: 'call',
            lastTime: nowTime,
            sortTimestamp: nowTs,
            preview: `Outbound call (${durStr})`,
            unread: false,
            calls: [entry],
          },
          ...prev,
        ];
      });

      if (matchedLead) {
        setLeads((prev) =>
          prev.map((l) =>
            l.id === matchedLead.id
              ? {
                  ...l,
                  lastContact: `Today, ${nowTime}`,
                  lastActivityTime: nowTime,
                  activities: [
                    {
                      id: `act-call-${Date.now()}`,
                      type: 'call',
                      summary: `Outbound call to ${formatted} (${durStr})`,
                      timestamp: `Today, ${nowTime}`,
                      actor: 'Daniel Carter',
                    },
                    ...l.activities,
                  ],
                }
              : l
          )
        );
      }
    },
    [leads]
  );

  const toggleCall = useCallback(() => {
    if (callState === 'idle') {
      if (!dialerNumber.replace(/\D/g, '')) {
        showToast('Enter a phone number to dial');
        return;
      }
      setCallSeconds(0);
      setCallState('ringing');
      return;
    }
    const elapsed = callSeconds;
    setCallState('idle');
    setCallSeconds(0);
    setIsMuted(false);
    logLocalCall(dialerNumber, elapsed);
    showToast('Local call ended');
  }, [callState, callSeconds, dialerNumber, logLocalCall, showToast]);

  const populateDialer = useCallback(
    (phone: string, autoStart = false) => {
      const formatted = formatPhoneUS(phone) || phone;
      setDialerNumberState(formatted);
      if (autoStart && callState === 'idle') {
        setCallSeconds(0);
        setCallState('ringing');
      }
    },
    [callState]
  );

  // Notifications
  const setNotifDraft = useCallback((id: string, text: string) => {
    setNotifDrafts((prev) => ({ ...prev, [id]: text }));
  }, []);

  const markNotifRead = useCallback((id: string, unread = false) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, unread } : n)));
  }, []);

  const markAllNotifsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
  }, []);

  const replyToNotification = useCallback(
    (notifId: string, text: string, attachments?: AttachmentItem[]) => {
      const trimmed = text.trim();
      const atts = attachments ?? [];
      if (!trimmed && atts.length === 0) return;
      const notif = notifications.find((n) => n.id === notifId);
      if (!notif || !notif.canReply) return;

      if (notif.channel === 'email' && notif.emailThreadId) {
        const draftId = openReplyDraft({
          threadId: notif.emailThreadId,
          mode: 'reply',
          windowState: 'closed',
          initialBodyText: trimmed,
        });
        // Send immediately via direct thread append so state stays synchronous
        const thread = emailThreads.find((t) => t.id === notif.emailThreadId);
        if (thread) {
          const mb = mailboxes.find((m) => m.id === thread.mailboxId) ?? resolveDefaultSendingMailbox();
          const lastMsg = getLatestMessage(thread);
          const toAddr =
            lastMsg?.direction === 'in'
              ? [lastMsg.fromAddress]
              : lastMsg?.to ?? (notif.senderAddressOrPhone ? [notif.senderAddressOrPhone] : []);
          const nowTime = formatCurrentTimeShort();
          const nowTs = Math.floor(Date.now() / 1000);
          const msgId = `emsg-nreply-${Date.now()}`;
          const replyMessage: EmailThreadMessage = {
            id: msgId,
            threadId: thread.id,
            mailboxId: thread.mailboxId,
            messageIdHeader: `<${msgId}@iphonelink.example>`,
            inReplyToHeader: lastMsg?.messageIdHeader,
            direction: 'out',
            fromName: mb?.displayName ?? 'Daniel Carter',
            fromAddress: mb?.email ?? 'daniel.carter@iphonelink.example',
            to: toAddr,
            subject: thread.subject.startsWith('Re:') ? thread.subject : `Re: ${thread.subject}`,
            bodyHtml: plainTextToHtml(trimmed || 'Attached files.'),
            bodyText: trimmed || 'Attached files.',
            attachments: atts.length > 0 ? atts : undefined,
            dateLabel: 'Today',
            time: nowTime,
            sortTimestamp: nowTs,
            tracking: {
              enabled: mb?.defaultTrackingEnabled ?? true,
              trackingToken: mb?.defaultTrackingEnabled ? `trk-${Date.now()}` : undefined,
              sendState: 'sent',
              openCount: 0,
              events: [],
            },
          };
          setEmailThreads((prev) =>
            prev
              .map((t) =>
                t.id === thread.id
                  ? {
                      ...t,
                      messages: [...t.messages, replyMessage],
                      lastDateLabel: 'Today',
                      lastTime: nowTime,
                      sortTimestamp: nowTs,
                      unread: false,
                    }
                  : t
              )
              .sort((a, b) => b.sortTimestamp - a.sortTimestamp)
          );
          setEmailDrafts((prev) => prev.filter((d) => d.id !== draftId));
          markEmailThreadsRead([thread.id], false);
        }
      } else {
        const targetThread =
          (notif.commThreadId ? threads.find((t) => t.id === notif.commThreadId) : null) ??
          threads.find(
            (t) => t.leadId === notif.leadId && (t.kind === 'sms' || t.kind === 'whatsapp')
          );
        if (targetThread) {
          sendMessageToThread(targetThread.id, trimmed, atts.length > 0 ? atts : undefined);
        }
      }

      markNotifRead(notifId, false);
      setNotifDrafts((prev) => {
        const copy = { ...prev };
        delete copy[notifId];
        return copy;
      });
      showToast(`Reply saved for ${notif.sender} (local workspace)`);
    },
    [
      notifications,
      emailThreads,
      mailboxes,
      threads,
      openReplyDraft,
      resolveDefaultSendingMailbox,
      markEmailThreadsRead,
      sendMessageToThread,
      markNotifRead,
      showToast,
    ]
  );

  const popOutNotificationEmailReply = useCallback(
    (notifId: string) => {
      const notif = notifications.find((n) => n.id === notifId);
      if (!notif || !notif.emailThreadId) return;
      const draftText = notifDrafts[notifId] ?? '';
      setActivePage('Email');
      openReplyDraft({
        threadId: notif.emailThreadId,
        mode: 'reply',
        windowState: 'floating',
        initialBodyText: draftText,
      });
      setNotifDrafts((prev) => {
        const copy = { ...prev };
        delete copy[notifId];
        return copy;
      });
      markNotifRead(notifId, false);
    },
    [notifications, notifDrafts, openReplyDraft, markNotifRead]
  );

  const openNotificationTarget = useCallback(
    (notifId: string) => {
      const notif = notifications.find((n) => n.id === notifId);
      if (!notif) return;
      markNotifRead(notifId, false);

      if (notif.channel === 'email' && notif.emailThreadId) {
        const thread = emailThreads.find((t) => t.id === notif.emailThreadId);
        if (thread) {
          setActivePage('Email');
          if (selectedMailboxId !== 'all' && selectedMailboxId !== thread.mailboxId) {
            setSelectedMailboxId(thread.mailboxId);
          }
          if (notif.kind === 'email_open') {
            setEmailFolder('tracked');
          } else if (thread.folder === 'sent') {
            setEmailFolder('sent');
          } else if (thread.folder === 'inbox') {
            setEmailFolder('inbox');
          } else {
            setEmailFolder('all');
          }
          openEmailThread(thread.id);
        }
        return;
      }

      // Route SMS/WhatsApp/Calls to Leads page + exact Communications thread
      setActivePage('Leads');
      if (notif.leadId && leads.some((l) => l.id === notif.leadId)) {
        setSelectedLeadId(notif.leadId);
      }
      const targetThread =
        (notif.commThreadId ? threads.find((t) => t.id === notif.commThreadId) : null) ??
        threads.find((t) => t.leadId === notif.leadId && t.kind === notif.channel);
      if (targetThread) {
        setCommTabState(targetThread.kind === 'call' ? 'calls' : 'messages');
        setActiveThreadId(targetThread.id);
        setCommActiveEmailThreadId(null);
        setCommViewMode('thread');
        setThreads((prev) =>
          prev.map((t) => (t.id === targetThread.id ? { ...t, unread: false } : t))
        );
      }
    },
    [
      notifications,
      emailThreads,
      selectedMailboxId,
      leads,
      threads,
      markNotifRead,
      setActivePage,
      setSelectedMailboxId,
      setEmailFolder,
      openEmailThread,
    ]
  );

  const updateSettings = useCallback((next: Partial<AppearanceSettings>) => {
    setSettings((prev) => ({
      ...prev,
      ...next,
      notifications: {
        ...prev.notifications,
        ...(next.notifications ?? {}),
      },
    }));
  }, []);

  const resetLocalSession = useCallback(() => {
    Object.values(draftTimersRef.current).forEach((t) => window.clearTimeout(t));
    draftTimersRef.current = {};
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    const fresh = loadOptionalMockData();
    setMailboxes(fresh.mailboxes);
    setSelectedMailboxIdState(fresh.mailboxes[0]?.id ?? '');
    setLeads(fresh.leads);
    setThreads(fresh.threads);
    setEmailThreads(fresh.emailThreads);
    setEmailDrafts(fresh.emailDrafts);
    setNotifications(fresh.notifications);
    setSelectedLeadId(fresh.leads[1]?.id ?? fresh.leads[0]?.id ?? null);
    setSelectedEmailThreadId(null);
    setEmailFolderState('inbox');
    setDrafts({});
    setNotifDrafts({});
    setActiveModal(null);
    showToast('Local session reset');
  }, [showToast]);

  const value: CrmContextValue = {
    activePage,
    setActivePage,
    mailboxes,
    selectedMailboxId,
    setSelectedMailboxId,
    activeMailbox,
    connectedMailboxes,
    syncMailbox,
    reconnectMailboxLocal,
    updateMailboxSettings,
    getMailboxUnreadCount,
    getFolderBadgeCount,
    leads,
    threads,
    emailThreads,
    emailDrafts,
    notifications,
    selectedLeadId,
    selectedLead,
    selectLead,
    navigateLead,
    addLead,
    mutateLeads,
    updateLead,
    updateLeadStatus,
    updateLeadNotes,
    addFollowUp,
    toggleFollowUp,
    emailFolder,
    setEmailFolder,
    selectedEmailThreadId,
    setSelectedEmailThreadId,
    openEmailThread,
    markEmailThreadsRead,
    toggleEmailThreadStar,
    toggleEmailThreadImportant,
    moveEmailThreadsToFolder,
    restoreEmailThreadsFromTrash,
    permanentlyDeleteEmailThreads,
    recordLocalTestOpenEvent,
    openComposeDraft,
    openReplyDraft,
    openExistingDraft,
    updateDraft,
    setDraftWindowState,
    saveAndCloseDraft,
    discardDraft,
    sendDraft,
    flushPendingDraftSaves,
    commTab,
    setCommTab,
    selectedLeadOnly,
    setSelectedLeadOnly,
    activeThreadId,
    setActiveThreadId,
    commActiveEmailThreadId,
    setCommActiveEmailThreadId,
    commEmailFolder,
    setCommEmailFolder,
    commViewMode,
    setCommViewMode,
    drafts,
    setDraft,
    sendMessageToThread,
    openOrStartMessageThread,
    toggleThreadRead,
    markAllThreadsRead,
    dialerNumber,
    setDialerNumber,
    callState,
    callSeconds,
    isMuted,
    setIsMuted,
    selectedDeviceId,
    setSelectedDeviceId,
    populateDialer,
    toggleCall,
    notifDrafts,
    setNotifDraft,
    markNotifRead,
    markAllNotifsRead,
    replyToNotification,
    popOutNotificationEmailReply,
    openNotificationTarget,
    activeModal,
    setActiveModal,
    settings,
    updateSettings,
    toast,
    showToast,
    localSaveFailed,
    resetLocalSession,
  };

  return <CrmContext.Provider value={value}>{children}</CrmContext.Provider>;
}

export function useCrm() {
  const ctx = useContext(CrmContext);
  if (!ctx) {
    throw new Error('useCrm must be used within CrmProvider');
  }
  return ctx;
}
