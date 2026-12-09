export type AppPage = 'Leads' | 'Email' | 'Scanner' | 'Campaign';

export type LeadStatus =
  | 'New'
  | 'Contacted'
  | 'Underwriting'
  | 'Approved'
  | 'Follow-Up'
  | 'Archived';

export type CommTab = 'all' | 'messages' | 'calls' | 'email';
export type MessageChannel = 'sms' | 'whatsapp';
export type ActivityType = 'call' | 'message' | 'email' | 'note' | 'followup';

// Canonical CRM folder order + ported Gmail-light folders
export type EmailFolder =
  | 'inbox'
  | 'snoozed'
  | 'sent'
  | 'scheduled'
  | 'drafts'
  | 'tracked'
  | 'favorites'
  | 'spam'
  | 'trash'
  | 'all';

export type ThreadStorageFolder = 'inbox' | 'sent' | 'archived' | 'spam' | 'trash' | 'snoozed' | 'scheduled';

export type EmailSendState = 'sent' | 'queued' | 'failed';

export interface EmailOpenEvent {
  id: string;
  timestamp: string;
  sortTimestamp: number;
  suspectedAutomated?: boolean;
  sourceNote?: string;
}

export interface EmailTrackingInfo {
  enabled: boolean;
  trackingToken?: string;
  sendState: EmailSendState;
  errorDetail?: string;
  openCount: number;
  lastOpenedAt?: string;
  events: EmailOpenEvent[];
  suspectedAutomatedOnly?: boolean;
}

export interface MailboxSignature {
  id: string;
  name: string;
  html: string;
  text: string;
}

export interface MailboxRule {
  id: string;
  name: string;
  condition: string;
  action: string;
  enabled: boolean;
}

export interface MailboxAccount {
  id: string;
  displayName: string;
  email: string;
  roleLabel: string;
  color?: string;
  connectionState: 'connected' | 'syncing' | 'error';
  connectionError?: string;
  lastSyncedLabel?: string;
  defaultTrackingEnabled: boolean;
  defaultSignatureId?: string;
  signatures: MailboxSignature[];
  rules: MailboxRule[];
}

export interface StatementMonth {
  id: string;
  month: string;
  asOfDate?: string;
  isMtd?: boolean;
  deposits: number;
  withdrawals: number;
  openingBalance: number;
  endingBalance: number;
}

export interface FollowUpItem {
  id: string;
  title: string;
  dueLabel: string;
  completed: boolean;
  createdAt: string;
}

export interface ActivityItem {
  id: string;
  type: ActivityType;
  summary: string;
  detail?: string;
  timestamp: string;
  actor: string;
}

export interface Lead {
  sheetName?: string;
  sheetDate?: string;
  scannerSourceId?: string;
  unclassifiedPhones?: string[];
  scannerStatements?: import("./scanner").ScannerStatementMonth[];
  id: string;
  company: string;
  dba?: string;
  ownerFirstName: string;
  ownerLastName: string;
  monthlyRevenue: number | null;
  lastActivityTime: string;
  sortTimestamp: number;
  localTime: string;
  status: LeadStatus;
  mobiles: string[];
  landlines: string[];
  emails: string[];
  bankName: string;
  accountNumber: string;
  statements: StatementMonth[];
  industry?: string;
  founded?: string;
  applied?: string;
  ein?: string;
  ssn?: string;
  birthDate?: string;
  address?: string;
  assignedRep: string;
  lastContact: string;
  nextFollowUp: string;
  salesPitch: string;
  notes: string;
  followUps: FollowUpItem[];
  activities: ActivityItem[];
}

export interface AttachmentItem {
  id: string;
  name: string;
  size: string;
  sizeBytes?: number;
  mimeType?: string;
  kind: 'pdf' | 'image' | 'doc';
  uploadState?: 'ready' | 'uploading' | 'error';
  errorMessage?: string;
  dataUrl?: string; // Durable local recovery for small files
}

export interface ChatMessage {
  id: string;
  direction: 'in' | 'out';
  text: string;
  time: string;
  dateGroup: string;
  channel: MessageChannel;
  senderDevice?: string;
  readStatus?: 'sent' | 'delivered' | 'read';
  attachments?: AttachmentItem[];
  replyTo?: {
    id: string;
    sender: string;
    preview: string;
  };
}

export interface CallEntry {
  id: string;
  direction: 'inbound' | 'outbound' | 'missed';
  number: string;
  time: string;
  dateGroup: string;
  outcome: string;
  duration: string;
  notes?: string;
}

export interface CommThread {
  id: string;
  leadId: string;
  contactName: string;
  phoneOrAddress: string;
  kind: 'sms' | 'whatsapp' | 'call' | 'email';
  service?: 'imessage' | 'sms';
  lastTime: string;
  sortTimestamp: number;
  preview: string;
  unread: boolean;
  unreadCount?: number;
  messages?: ChatMessage[];
  calls?: CallEntry[];
  emailThreadId?: string;
}

export interface EmailThreadMessage {
  id: string;
  threadId: string;
  mailboxId: string;
  messageIdHeader: string;
  inReplyToHeader?: string;
  referencesHeaders?: string[];
  direction: 'in' | 'out';
  fromName: string;
  fromAddress: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  bodyHtml: string;
  bodyText: string;
  dateLabel: string;
  time: string;
  sortTimestamp: number;
  attachments?: AttachmentItem[];
  hasRemoteImages?: boolean;
  tracking?: EmailTrackingInfo;
}

export interface EmailThread {
  id: string;
  mailboxId: string;
  leadId?: string;
  subject: string;
  folder: ThreadStorageFolder;
  starred: boolean;
  important?: boolean;
  unread: boolean;
  snoozedUntil?: string;
  scheduledFor?: string;
  messages: EmailThreadMessage[];
  lastDateLabel: string;
  lastTime: string;
  sortTimestamp: number;
}

export type EmailComposeMode = 'new' | 'reply' | 'replyAll' | 'forward';
export type ComposerWindowState = 'inline' | 'floating' | 'expanded' | 'minimized' | 'closed';
export type DraftSaveStatus = 'idle' | 'saving' | 'saved_local' | 'error';

export interface EmailDraft {
  id: string;
  mailboxId: string;
  fromAddress: string;
  leadId?: string;
  threadId?: string;
  replyToMessageId?: string;
  mode: EmailComposeMode;
  to: string[];
  cc: string[];
  bcc: string[];
  showCcBcc: boolean;
  pendingRecipients?: Partial<Record<'to' | 'cc' | 'bcc', string>>;
  subject: string;
  showSubjectOverride?: boolean;
  bodyHtml: string;
  bodyText: string;
  quotedHtml?: string;
  showQuoted?: boolean;
  attachments: AttachmentItem[];
  trackingEnabled: boolean;
  plainTextMode: boolean;
  priority: 'normal' | 'high';
  signatureId?: string;
  sendAllConfirmationRequired?: boolean;
  windowState: ComposerWindowState;
  updatedAt: number;
  updatedTimeLabel: string;
  saveStatus: DraftSaveStatus;
  saveError?: string;
  lastSendError?: string;
  materialized: boolean; // True once user adds meaningful content (prevents empty draft spam)
}

export type NotificationKind = 'inbound_email' | 'inbound_sms' | 'inbound_whatsapp' | 'missed_call' | 'email_open' | 'delivery_failure';

export interface NotificationItem {
  id: string;
  kind: NotificationKind;
  leadId?: string;
  mailboxId?: string;
  emailThreadId?: string;
  commThreadId?: string;
  sender: string;
  senderAddressOrPhone?: string;
  phone?: string;
  channel: 'sms' | 'whatsapp' | 'call' | 'email';
  accountLabel?: string;
  time: string;
  sortTimestamp: number;
  preview: string;
  unread: boolean;
  canCall: boolean;
  canReply: boolean;
}

export interface DialerDevice {
  id: string;
  name: string;
  state: 'Ready' | 'Standby' | 'Local Only';
}

export interface NotificationPreferences {
  trackedOpenAlerts: boolean;
  soundAlerts: boolean;
}

export interface AppearanceSettings {
  autoEmailSignature: boolean;
  defaultEmailTemplateId: string;
  customEmailTemplates: EmailTemplate[];
  aiAssistantEnabled: boolean;
  topbarColor: string;
  accentColor: string;
  backgroundColor: string;
  panelColor: string;
  dividerColor: string;
  fontOffset: number;
  fontWeightOffset: number;
  leadRowHeight: number;
  commRowHeight: number;
  emailRowHeight: number;
  campaignRowHeight: number;
  buttonRadius: number;
  animationSpeed: number;
  doNotDisturb: boolean;
  defaultLeadSort: 'recent' | 'revenueDesc' | 'revenueAsc' | 'companyAsc';
  navigationShortcuts: boolean;
  defaultCommChannel: MessageChannel;
  showMessageTimes: boolean;
  showReadReceipts: boolean;
  messageTextOffset: number;
  messageSpacing: number;
  channelSounds: Record<'email' | 'sms' | 'whatsapp' | 'call', {enabled:boolean;volume:number}>;
  panelGap: number;
  cornerRadius: number;
  dtmfEnabled: boolean;
  customVariables: Record<string, string>;
  displayScale: 'compact' | 'normal' | 'comfortable';
  viewportScale: number;
  textSize: 'standard' | 'large';
  blockRemoteImagesByDefault: boolean;
  soundVolume: number;
  notifications: NotificationPreferences;
}

export interface EmailFilterState {
  unreadOnly: boolean;
  hasAttachments: boolean;
  starredOnly: boolean;
  trackingFilter: 'all' | 'tracked' | 'opened' | 'unopened';
  dateRange: 'all' | 'today' | 'week';
}

export interface EmailTemplate {
  id: string;
  label: string;
  subject: string;
  bodyHtml: string;
  bodyText: string;
}

export interface MockDataset {
  mailboxes: MailboxAccount[];
  leads: Lead[];
  threads: CommThread[];
  emailThreads: EmailThread[];
  emailDrafts: EmailDraft[];
  notifications: NotificationItem[];
}
