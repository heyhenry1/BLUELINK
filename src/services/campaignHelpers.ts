import type {
  CampaignAudienceCriteria,
  CampaignAudienceLead,
  CampaignRep,
  CampaignSendingConfig,
  CampaignProtectionConfig,
  EmailRecipientGroupPreview,
} from '../types/campaign';
import { isValidEmail } from '../utils/emailUtils';

const SPAM_TRIGGER_PHRASES = [
  'act now',
  '100% free',
  'guaranteed approval',
  'wire transfer today',
  'urgent cash',
  'no credit check guaranteed',
  'click immediately',
];

/**
 * Builds the required per-lead private Email recipient group:
 * - One message per individual lead
 * - Primary valid address in To
 * - Distinct additional valid addresses for THAT SAME LEAD in Bcc (never Cc)
 * - Deduplicates normalized addresses; excludes invalid/suppressed addresses
 * - Never mixes addresses across unrelated leads
 */
export function buildLeadEmailPrivacyGroup(lead: CampaignAudienceLead): EmailRecipientGroupPreview {
  const seen = new Set<string>();
  const invalid = new Set((lead.invalidEmails ?? []).map((address) => address.trim().toLowerCase()));
  const dedupedRemoved: string[] = [];
  const excludedAddresses: Array<{ address: string; reason: string }> = [];

  if (lead.dnc || lead.emailSuppressed) {
    const reason = lead.dnc
      ? 'Do Not Contact (DNC)'
      : lead.emailSuppressionReason || 'Email unsubscribed / suppressed';
    const all = [lead.primaryEmail, ...lead.additionalEmails].filter((a): a is string => Boolean(a));
    all.forEach((a) => excludedAddresses.push({ address: a, reason }));
    return {
      leadId: lead.id,
      company: lead.company,
      primaryTo: null,
      bcc: [],
      dedupedRemoved,
      excludedAddresses,
      needsPrimaryReview: false,
    };
  }

  let primaryTo: string | null = null;
  if (lead.primaryEmail) {
    const trimmed = lead.primaryEmail.trim();
    if (isValidEmail(trimmed) && !invalid.has(trimmed.toLowerCase())) {
      primaryTo = trimmed;
      seen.add(trimmed.toLowerCase());
    } else {
      excludedAddresses.push({ address: trimmed, reason: 'Invalid email syntax' });
    }
  }

  const bcc: string[] = [];
  for (const raw of lead.additionalEmails) {
    const trimmed = (raw || '').trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (!isValidEmail(trimmed) || invalid.has(lower)) {
      excludedAddresses.push({ address: trimmed, reason: 'Invalid email syntax' });
      continue;
    }
    if (seen.has(lower)) {
      dedupedRemoved.push(trimmed);
      continue;
    }
    seen.add(lower);
    bcc.push(trimmed);
  }

  for (const inv of lead.invalidEmails ?? []) {
    if (!excludedAddresses.some((entry) => entry.address.trim().toLowerCase() === inv.trim().toLowerCase())) {
      excludedAddresses.push({ address: inv, reason: 'Marked invalid' });
    }
  }

  const needsPrimaryReview = !primaryTo && bcc.length > 0;
  return {
    leadId: lead.id,
    company: lead.company,
    primaryTo,
    bcc,
    dedupedRemoved,
    excludedAddresses,
    needsPrimaryReview,
    fallbackChoice: needsPrimaryReview ? bcc[0] : undefined,
  };
}

export interface EvaluatedLeadAudience {
  lead: CampaignAudienceLead;
  included: boolean;
  exclusionReasons: string[];
  emailGroup: EmailRecipientGroupPreview | null;
  emailEligible: boolean;
  emailBlockedReason?: string;
  smsEligible: boolean;
  smsBlockedReason?: string;
  whatsappEligible: boolean;
  whatsappBlockedReason?: string;
}

export interface AudienceEvaluationSummary {
  rows: EvaluatedLeadAudience[];
  uniqueEligibleLeads: number;
  excludedLeads: number;
  plannedEmailMessages: number; // Strictly 1 message per eligible lead
  plannedEmailAddresses: number; // Primary To + Bcc total across eligible leads
  plannedSmsDeliveries: number;
  plannedWhatsappDeliveries: number;
  primaryReviewNeededCount: number;
  byRep: Array<{
    rep: CampaignRep;
    sheetName: string;
    senderEmail: string;
    eligibleLeads: number;
    excludedLeads: number;
    emailMessages: number;
    smsCount: number;
    whatsappCount: number;
    estimatedMinutes: number | null;
    blockedNote?: string;
  }>;
  exclusionBreakdown: Array<{ reason: string; count: number }>;
}

export function evaluateCampaignAudience(opts: {
  leads: CampaignAudienceLead[];
  reps: CampaignRep[];
  criteria: CampaignAudienceCriteria;
  channels: { email: boolean; messages: boolean };
  sending: CampaignSendingConfig;
  protection: CampaignProtectionConfig;
}): AudienceEvaluationSummary {
  const { leads, reps, criteria, channels, sending, protection } = opts;
  const authorizedRepMap = new Map(reps.filter((r) => r.authorized).map((r) => [r.id, r]));
  const selectedRepSet = new Set(criteria.repIds.filter((id) => authorizedRepMap.has(id)));

  const lnMin = criteria.leadNumMin !== '' ? Number(criteria.leadNumMin) : null;
  const lnMax = criteria.leadNumMax !== '' ? Number(criteria.leadNumMax) : null;
  const appMin = criteria.approvalMin !== '' ? Number(criteria.approvalMin) : null;
  const appMax = criteria.approvalMax !== '' ? Number(criteria.approvalMax) : null;
  const revMin = criteria.revenueMin !== '' ? Number(criteria.revenueMin) : null;
  const revMax = criteria.revenueMax !== '' ? Number(criteria.revenueMax) : null;

  const evaluated: EvaluatedLeadAudience[] = [];
  const exclusionCounts = new Map<string, number>();

  const bumpExclusion = (reason: string) => {
    exclusionCounts.set(reason, (exclusionCounts.get(reason) ?? 0) + 1);
  };

  for (const lead of leads) {
    if (!selectedRepSet.has(lead.repId)) continue;

    const rep = authorizedRepMap.get(lead.repId)!;
    const targetSheetId = criteria.sheetOverrides[rep.id] || rep.newestSheetId;
    if (lead.sheetId !== targetSheetId) continue;

    const reasons: string[] = [];

    if (protection.enforceDncSuppression && lead.dnc) {
      reasons.push('DNC / Suppressed');
    }
    if (
      protection.excludeIgnoreAndDne &&
      (lead.pipelineStatus === 'Ignore' || lead.pipelineStatus === 'Do Not Engage')
    ) {
      reasons.push(`Pipeline status: ${lead.pipelineStatus}`);
    }
    if (
      criteria.pipelineStatuses.length > 0 &&
      !criteria.pipelineStatuses.includes(lead.pipelineStatus)
    ) {
      reasons.push('Outside selected pipeline status');
    }
    if (criteria.attemptedFilter === 'attempted' && !lead.attempted) {
      reasons.push('Not yet attempted');
    }
    if (criteria.attemptedFilter === 'not_attempted' && lead.attempted) {
      reasons.push('Already attempted');
    }
    if (criteria.favoritesOnly && !lead.favorite) {
      reasons.push('Not marked favorite');
    }
    if (criteria.bankQualifiedOnly && !lead.bankQualified) {
      reasons.push('Not bank qualified');
    }
    if (criteria.replyState === 'replied' && !lead.repliedPreviously) {
      reasons.push('No prior reply');
    }
    if (criteria.replyState === 'no_reply' && lead.repliedPreviously) {
      reasons.push('Already replied');
    }
    if (
      (criteria.priorCampaignFilter === 'exclude_prior' ||
        protection.dedupePriorSuccessfulSends) &&
      lead.priorCampaignSent
    ) {
      reasons.push('Prior successful send (deduped)');
    }
    if (criteria.priorCampaignFilter === 'only_prior' && !lead.priorCampaignSent) {
      reasons.push('No prior campaign');
    }
    if (criteria.hasFollowUpOnly && !lead.hasFollowUp) {
      reasons.push('No follow-up scheduled');
    }
    if (lnMin !== null && lead.leadNumber < lnMin) reasons.push('Below lead # range');
    if (lnMax !== null && lead.leadNumber > lnMax) reasons.push('Above lead # range');

    // Missing data never silently passes a numeric range requirement
    if (appMin !== null && (lead.approvalAmount === null || lead.approvalAmount < appMin)) {
      reasons.push('Approval missing or below minimum');
    }
    if (appMax !== null && (lead.approvalAmount === null || lead.approvalAmount > appMax)) {
      reasons.push('Approval missing or above maximum');
    }
    if (revMin !== null && (lead.monthlyRevenue === null || lead.monthlyRevenue < revMin)) {
      reasons.push('Revenue missing or below minimum');
    }
    if (revMax !== null && (lead.monthlyRevenue === null || lead.monthlyRevenue > revMax)) {
      reasons.push('Revenue missing or above maximum');
    }

    // Resume position awareness (recorded only, never silently skips without explicit note)
    if (criteria.runMode === 'resume') {
      const emailResume = rep.resumePositions.email;
      const msgResume = rep.resumePositions.messages;
      const maxResume = Math.max(
        channels.email && emailResume?.sheetId === targetSheetId ? emailResume.lastLeadNumber : 0,
        channels.messages && msgResume?.sheetId === targetSheetId ? msgResume.lastLeadNumber : 0
      );
      if (maxResume > 0 && lead.leadNumber <= maxResume) {
        reasons.push(`Already processed before resume checkpoint (#${maxResume})`);
      }
    }

    const emailGroup = channels.email ? buildLeadEmailPrivacyGroup(lead) : null;
    let emailEligible = false;
    let emailBlockedReason: string | undefined;
    if (channels.email && emailGroup) {
      if (emailGroup.primaryTo) {
        emailEligible = true;
      } else if (emailGroup.needsPrimaryReview) {
        emailBlockedReason = 'Primary email missing (review fallback required)';
      } else {
        emailBlockedReason =
          emailGroup.excludedAddresses[0]?.reason || 'No valid email address';
      }
    }

    // Independent SMS & WhatsApp eligibility (neither silently substitutes for the other)
    let smsEligible = false;
    let smsBlockedReason: string | undefined;
    let whatsappEligible = false;
    let whatsappBlockedReason: string | undefined;

    if (channels.messages) {
      if (!sending.smsSubchannelEnabled) {
        smsBlockedReason = 'SMS disabled in advanced routing';
      } else if (!lead.smsNumber) {
        smsBlockedReason = 'No SMS phone number';
      } else if (protection.enforceConsentAndOptOut && !lead.smsConsented) {
        smsBlockedReason = lead.smsBlockedReason || 'Missing SMS consent / opted out';
      } else {
        smsEligible = true;
      }

      if (!sending.whatsappSubchannelEnabled) {
        whatsappBlockedReason = 'WhatsApp disabled in advanced routing';
      } else if (!lead.whatsappNumber) {
        whatsappBlockedReason = 'No WhatsApp destination';
      } else if (protection.enforceConsentAndOptOut && !lead.whatsappConsented) {
        whatsappBlockedReason = lead.whatsappBlockedReason || 'Missing WhatsApp consent';
      } else {
        whatsappEligible = true;
      }
    }

    if (criteria.requireValidEmail && channels.email && !emailEligible) {
      reasons.push(emailBlockedReason || 'No eligible email');
    }
    if (criteria.requireValidPhone && channels.messages && !smsEligible && !whatsappEligible) {
      reasons.push('No eligible SMS or WhatsApp destination');
    }

    const hasAnyChannel = emailEligible || smsEligible || whatsappEligible;
    if (reasons.length === 0 && !hasAnyChannel) {
      reasons.push(
        emailBlockedReason || smsBlockedReason || whatsappBlockedReason || 'No eligible channel'
      );
    }

    const included = reasons.length === 0 && hasAnyChannel;
    if (!included) {
      bumpExclusion(reasons[0] || 'Excluded');
    }

    evaluated.push({
      lead,
      included,
      exclusionReasons: reasons,
      emailGroup,
      emailEligible: included && emailEligible,
      emailBlockedReason,
      smsEligible: included && smsEligible,
      smsBlockedReason,
      whatsappEligible: included && whatsappEligible,
      whatsappBlockedReason,
    });
  }

  let uniqueEligibleLeads = 0;
  let excludedLeads = 0;
  let plannedEmailMessages = 0;
  let plannedEmailAddresses = 0;
  let plannedSmsDeliveries = 0;
  let plannedWhatsappDeliveries = 0;
  let primaryReviewNeededCount = 0;

  for (const item of evaluated) {
    if (item.emailGroup?.needsPrimaryReview) primaryReviewNeededCount += 1;
    if (item.included) {
      uniqueEligibleLeads += 1;
      if (item.emailEligible && item.emailGroup?.primaryTo) {
        plannedEmailMessages += 1;
        plannedEmailAddresses += 1 + item.emailGroup.bcc.length;
      }
      if (item.smsEligible) plannedSmsDeliveries += 1;
      if (item.whatsappEligible) plannedWhatsappDeliveries += 1;
    } else {
      excludedLeads += 1;
    }
  }

  const byRep = Array.from(selectedRepSet).map((repId) => {
    const rep = authorizedRepMap.get(repId)!;
    const sheetId = criteria.sheetOverrides[rep.id] || rep.newestSheetId;
    const sheetObj = rep.availableSheets.find((s) => s.id === sheetId);
    const repRows = evaluated.filter((r) => r.lead.repId === rep.id);
    const elig = repRows.filter((r) => r.included);
    const emailMsgs = elig.filter((r) => r.emailEligible).length;
    const smsCount = elig.filter((r) => r.smsEligible).length;
    const waCount = elig.filter((r) => r.whatsappEligible).length;
    const totalActions = emailMsgs + smsCount + waCount;
    const avgSec = (sending.pacingMinSec + sending.pacingMaxSec) / 2;
    const override = sending.repOverrides[rep.id];

    return {
      rep,
      sheetName: sheetObj?.name || rep.newestSheetName,
      senderEmail: override?.mailboxEmail || rep.defaultMailboxEmail,
      eligibleLeads: elig.length,
      excludedLeads: repRows.length - elig.length,
      emailMessages: emailMsgs,
      smsCount,
      whatsappCount: waCount,
      estimatedMinutes: totalActions > 0 ? Math.max(1, Math.ceil((totalActions * avgSec) / 60)) : null,
      blockedNote: elig.length === 0 ? 'No eligible leads in selected sheet' : undefined,
    };
  });

  const exclusionBreakdown = Array.from(exclusionCounts.entries())
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count);

  return {
    rows: evaluated,
    uniqueEligibleLeads,
    excludedLeads,
    plannedEmailMessages,
    plannedEmailAddresses,
    plannedSmsDeliveries,
    plannedWhatsappDeliveries,
    primaryReviewNeededCount,
    byRep,
    exclusionBreakdown,
  };
}

/**
 * Renders template variables for a specific lead without ever fabricating financial values.
 * Flags any missing variable and displays the approved fallback clearly.
 */
export function renderTemplatePreview(
  templateText: string,
  lead: CampaignAudienceLead | null,
  custom: Record<string,string> = {}
): { rendered: string; missingVariables: string[] } {
  if (!templateText) return { rendered: '', missingVariables: [] };
  const missing: string[] = [];

  const formatMoney = (v: number | null) =>
    v !== null && Number.isFinite(v)
      ? `$${Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 0 })}`
      : null;

  const lookup: Record<string, { value: string | null; fallback: string }> = {
    ...Object.fromEntries(Object.entries(custom).map(([key,value])=>[key,{value,fallback:"[Requires value]"}])),
    owner_last_name: {value:lead?.ownerFullName?.split(" ").slice(1).join(" ")||null,fallback:"[Requires last name]"},
    revenue:{value:formatMoney(lead?.monthlyRevenue??null),fallback:"[Requires revenue]"},
    owner_first_name: { value: lead?.ownerFirstName || null, fallback: 'there' },
    company: { value: lead?.company || null, fallback: 'your business' },
    rep_email: {value: custom.rep_email || null, fallback: "[Requires sender email]"},
    rep_phone: {value: custom.rep_phone || null, fallback: "[Requires sender phone]"},
    rep_name: { value: lead?.repName || null, fallback: 'your funding advisor' },
    estimated_offer: {
      value: formatMoney(lead?.approvalAmount ?? null),
      fallback: '[Requires verified offer]',
    },
    avg_monthly_deposits: {
      value: formatMoney(lead?.avgMonthlyDeposits ?? null),
      fallback: '[Requires verified deposits]',
    },
  };

  const rendered = templateText.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, key: string) => {
    const entry = Object.prototype.hasOwnProperty.call(lookup,key) ? lookup[key] : undefined;
    if (!entry) {
      if (!missing.includes(key)) missing.push(key);
      return `[Unknown: ${key}]`;
    }
    if (!entry.value) {
      if (!missing.includes(key)) missing.push(key);
      return entry.fallback;
    }
    return entry.value;
  });

  return { rendered, missingVariables: missing };
}

/**
 * Local advisory content check (not a deliverability guarantee; never attempts carrier evasion).
 */
export function runAdvisoryContentCheck(text: string): string[] {
  const warnings: string[] = [];
  const lower = text.toLowerCase();
  const hits = SPAM_TRIGGER_PHRASES.filter((p) => lower.includes(p));
  if (hits.length > 0) {
    warnings.push(`Advisory: promotional phrasing detected (${hits.join(', ')}).`);
  }
  const letters = text.replace(/[^A-Za-z]/g, '');
  const upper = text.replace(/[^A-Z]/g, '');
  if (letters.length >= 24 && upper.length / letters.length > 0.45) {
    warnings.push('Advisory: high ratio of ALL CAPS characters may trigger carrier/spam filters.');
  }
  if ((text.match(/https?:\/\//gi) ?? []).length > 3) {
    warnings.push('Advisory: more than 3 links in one message can increase spam scoring.');
  }
  return warnings;
}
