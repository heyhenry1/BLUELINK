import type { EmailTrackingInfo } from './crm';

export type CampaignViewTab = 'all' | 'email' | 'messages';

export type CampaignChannel = 'email' | 'sms' | 'whatsapp';

export type CampaignRecordStatus =
  | 'draft'
  | 'ready'
  | 'scheduled'
  | 'queued'
  | 'sending'
  | 'sent'
  | 'delivered'
  | 'open_detected'
  | 'replied'
  | 'failed'
  | 'bounced'
  | 'skipped'
  | 'suppressed'
  | 'paused'
  | 'canceled'
  | 'completed'
  | 'unknown';

export type CampaignLifecycleStatus =
  | 'draft'
  | 'scheduled'
  | 'running'
  | 'paused'
  | 'completed'
  | 'canceled';

export type PipelineStatus = 'Clear' | 'Attempted' | 'Engaging' | 'Contract' | 'Ignore' | 'Do Not Engage';

export type MessageDeviceRouting =
  | 'least_used'
  | 'round_robin'
  | 'primary_fallback'
  | 'fixed_phone';

export interface CampaignRep {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  authorized: boolean;
  defaultMailboxId: string;
  defaultMailboxEmail: string;
  defaultDeviceName: string;
  newestSheetId: string;
  newestSheetName: string; // e.g. LS-1207B, LS-1207E
  availableSheets: Array<{ id: string; name: string; createdDate: string; leadCount: number }>;
  resumePositions: {
    email?: { sheetId: string; lastLeadNumber: number; lastSuccessTime: string };
    messages?: { sheetId: string; lastLeadNumber: number; lastSuccessTime: string };
  };
}

export interface CampaignAudienceLead {
  id: string;
  leadNumber: number;
  repId: string;
  repName: string;
  sheetId: string;
  sheetName: string;
  company: string;
  ownerFirstName: string;
  ownerFullName: string;
  pipelineStatus: PipelineStatus;
  attempted: boolean;
  favorite: boolean;
  bankQualified: boolean;
  repliedPreviously: boolean;
  priorCampaignSent: boolean;
  hasFollowUp: boolean;
  lastContactDaysAgo: number | null;
  approvalAmount: number | null;
  monthlyRevenue: number | null;
  avgMonthlyDeposits: number | null;
  // Email addresses belonging ONLY to this individual lead
  primaryEmail: string | null;
  additionalEmails: string[]; // Distinct secondary addresses -> Bcc only
  invalidEmails?: string[];
  emailSuppressed?: boolean;
  emailSuppressionReason?: string;
  // Messages destinations (SMS & WhatsApp independent consent/eligibility)
  smsNumber: string | null;
  smsConsented: boolean;
  smsBlockedReason?: string;
  whatsappNumber: string | null;
  whatsappConsented: boolean;
  whatsappTemplateRequired?: boolean;
  whatsappBlockedReason?: string;
  dnc?: boolean;
}

export interface EmailRecipientGroupPreview {
  leadId: string;
  company: string;
  primaryTo: string | null;
  bcc: string[]; // Never Cc, never includes other leads
  dedupedRemoved: string[];
  excludedAddresses: Array<{ address: string; reason: string }>;
  needsPrimaryReview: boolean;
  fallbackChoice?: string;
}

export interface CampaignDeliveryAttempt {
  attemptNumber: number;
  timestamp: string;
  status: CampaignRecordStatus;
  detail: string;
}

/**
 * Canonical unified record in the single Campaign results grid.
 * Email, SMS, and WhatsApp share this schema with independent channel outcomes.
 */
export interface CampaignDeliveryRecord {
  id: string;
  campaignId: string;
  campaignName: string;
  leadId: string;
  leadNumber: number;
  company: string;
  ownerName: string;
  repId: string;
  repName: string;
  sheetId: string;
  sheetName: string;
  channel: CampaignChannel;
  /** For Email: designated primary To address only. Additional addresses live in emailBcc. */
  primaryRecipient: string;
  /** Additional eligible addresses for this same lead (Bcc only: hidden by default, authorized reveal only). */
  emailBcc?: string[];
  senderIdentity: string;
  rawBackendStatus: string;
  status: CampaignRecordStatus;
  /** MailSuite-style email tracking metadata (read-only from authoritative event/fixture) */
  emailTracking?: EmailTrackingInfo;
  /** WhatsApp read receipt event when supported by provider */
  whatsappReadAt?: string;
  templateName: string;
  aiMode: 'Template' | 'AI Personalized (Mock)' | 'Manual';
  attempts: number;
  attemptHistory: CampaignDeliveryAttempt[];
  timeLabel: string;
  sortTimestamp: number;
  nextScheduledTime?: string;
  errorReason?: string;
  partialOutcomeNote?: string;
  isDemo?: boolean;
}

export interface CampaignSummary {
  id: string;
  name: string;
  status: CampaignLifecycleStatus;
  createdAt: string;
  channels: {
    email: boolean;
    messages: boolean;
  };
  repIds: string[];
  sheetNames: string[];
  totalPlanned: number;
  processedCount: number;
  currentRepName?: string;
  currentCompany?: string;
  currentSender?: string;
  currentChannelMode?: string;
  nextScheduledLabel?: string;
  recoveryCheckpoint?: {
    recordedAt: string;
    lastCompletedLeadNumber: number;
    remainingQueueCount: number;
    retryableFailuresCount: number;
    skippedCount: number;
  };
  isDemo: boolean;
}

export interface CampaignTemplate {
  id: string;
  name: string;
  status: 'approved' | 'draft' | 'archived';
  channels: CampaignChannel[];
  whatsappApproved?: boolean;
  subject?: string;
  emailBody?: string;
  messageBody?: string;
  whatsappBody?: string;
  updatedAt: string;
  author: string;
}

export interface AudiencePreset {
  id: string;
  name: string;
  description: string;
  criteria: Partial<CampaignAudienceCriteria>;
}

export interface CampaignAudienceCriteria {
  repIds: string[];
  sheetOverrides: Record<string, string>; // repId -> sheetId (defaults to newest active sheet)
  runMode: 'resume' | 'new' | 'retry_failures';
  leadNumMin: string;
  leadNumMax: string;
  pipelineStatuses: PipelineStatus[];
  attemptedFilter: 'all' | 'attempted' | 'not_attempted';
  favoritesOnly: boolean;
  bankQualifiedOnly: boolean;
  replyState: 'all' | 'replied' | 'no_reply';
  priorCampaignFilter: 'all' | 'exclude_prior' | 'only_prior';
  hasFollowUpOnly: boolean;
  approvalMin: string;
  approvalMax: string;
  revenueMin: string;
  revenueMax: string;
  requireValidEmail: boolean;
  requireValidPhone: boolean;
}

export interface RepSendingOverride {
  mailboxEmail?: string;
  replyTo?: string;
  dailyEmailLimit?: number;
  dailyMessageLimit?: number;
  deviceRouting?: MessageDeviceRouting;
  fixedDeviceName?: string;
}

export interface CampaignSendingConfig {
  emailEnabled: boolean;
  messagesEnabled: boolean;
  smsSubchannelEnabled: boolean;
  whatsappSubchannelEnabled: boolean;
  useAssignedRepMailbox: boolean;
  allowPermittedMailboxFallback: boolean;
  replyToOverride: string;
  deviceRouting: MessageDeviceRouting;
  fixedDeviceName: string;
  dailyPerRepLimit: number;
  dailyPerMailboxLimit: number;
  dailyPerDeviceLimit: number;
  campaignTotalCap: number;
  hourlyCap: number;
  pacingMinSec: number;
  pacingMaxSec: number;
  queueOrder: 'lead_number_asc' | 'highest_revenue' | 'newest_first';
  priority: 'normal' | 'high';
  allowedWeekdays: string[];
  windowStart: string;
  windowEnd: string;
  timeZone: string;
  scheduleMode: 'now' | 'scheduled';
  scheduledAt: string;
  retryLimit: number;
  repOverrides: Record<string, RepSendingOverride>;
}

export interface CampaignProtectionConfig {
  enforceConsentAndOptOut: boolean;
  excludeIgnoreAndDne: boolean;
  enforceDncSuppression: boolean;
  dedupePriorSuccessfulSends: boolean;
  enableOpenTracking: boolean;
  requireOptOutFooter: boolean;
  warmupDailyRamp: boolean;
  maxBouncePct: number;
  maxComplaintPct: number;
  pauseOnProviderError: boolean;
  aiEmailPersonalization: boolean; // OFF by default
  aiMessagesPersonalization: boolean; // OFF by default
  aiProvider: 'none' | 'gemini' | 'groq';
}

export interface CampaignDraftState {
  name: string;
  channels: {
    email: boolean;
    messages: boolean;
  };
  audience: CampaignAudienceCriteria;
  emailTemplateId: string;
  emailSubject: string;
  emailBody: string;
  messageTemplateId: string;
  messageBody: string;
  useSeparateWhatsappVariant: boolean;
  whatsappBody: string;
  updatedAt: string;
}

export type CampaignColumnKey =
  | 'company'
  | 'channel'
  | 'recipients'
  | 'repSheet'
  | 'sender'
  | 'status'
  | 'templateMode'
  | 'time'
  | 'leadNumber'
  | 'campaign'
  | 'attempts'
  | 'nextScheduled'
  | 'errorReason';

export interface CampaignGridPrefs {
  columnWidths?: Partial<Record<CampaignColumnKey,number>>;
  visibleColumns: CampaignColumnKey[];
  compactDensity: boolean;
}

export interface CampaignMockDataset {
  reps: CampaignRep[];
  campaigns: CampaignSummary[];
  records: CampaignDeliveryRecord[];
  audienceLeads: CampaignAudienceLead[];
  templates: CampaignTemplate[];
  presets: AudiencePreset[];
}
