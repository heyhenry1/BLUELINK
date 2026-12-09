import { useRememberedScroll } from "../../components/useRememberedScroll";
import { storageKey } from '../../services/storage';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Download,
  Mail,
  Layers,
  MessageCircle,
  MessageSquare,
  Pause,
  Play,
  Plus,
  Search,
  Settings2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { Menu, Popover, Segmented } from '../../ui';
import { GridResizeHandle } from '../../components/GridResizeHandle';
import type {
  CampaignColumnKey,
  CampaignDeliveryRecord,
  CampaignDraftState,
  CampaignGridPrefs,
  CampaignProtectionConfig,
  CampaignRecordStatus,
  CampaignSendingConfig,
  CampaignSummary,
  CampaignTemplate,
} from '../../types/campaign';
import { loadOptionalCampaignMockData } from '../../data/loadOptionalCampaignMockData';
import type { AudienceEvaluationSummary } from '../../services/campaignHelpers';
import { filterCampaignActivity, type CampaignActivitySort as SortField, type CampaignActivityStatus, type CampaignActivityView } from '../../services/campaignResults';
import { csvEscape, downloadCsvFile } from '../../services/scannerExport';
import { TrackingIndicator } from '../email/TrackingIndicator';
import { CampaignRecordDrawer, formatRecordStatusLabel, getStatusTone } from './CampaignRecordDrawer';
import { CampaignComposerModal, DRAFT_STORAGE_KEY, loadSavedDraft } from './CampaignComposerModal';
import { CampaignChannelSection, type ChannelStat } from './CampaignChannelSection';
import {
  CampaignSecondaryModal,
  type SecondaryModalMode,
  type SettingsSubTab,
} from './CampaignSecondaryModal';

const PREFS_STORAGE_KEY = storageKey('campaign-prefs');
const HISTORY_STORAGE_KEY = storageKey('campaign-history');

interface SavedCampaignDraft { summary: CampaignSummary; rows: CampaignDeliveryRecord[]; draft: CampaignDraftState; sending?:CampaignSendingConfig; protection?:CampaignProtectionConfig }

const SETTINGS_STORAGE_KEY = storageKey('campaign-settings');
function loadCampaignSettings(): {templates?:CampaignTemplate[];sending?:CampaignSendingConfig;protection?:CampaignProtectionConfig}|null {try {const saved=JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY)||'null');return saved&&typeof saved==='object'?saved:null;}catch{return null;}}
function loadSavedCampaigns(): SavedCampaignDraft[] {
  try {
    const value = JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY) || '[]');
    return Array.isArray(value) ? value.filter((entry) => entry?.summary?.status === 'draft' && entry.summary.isDemo === true && Array.isArray(entry.rows) && entry.draft?.audience) : [];
  } catch { return []; }
}

const DEFAULT_COLUMNS: CampaignColumnKey[] = [
  'company',
  'channel',
  'recipients',
  'repSheet',
  'status',
  'time',
];

const DEFAULT_SENDING_CONFIG: CampaignSendingConfig = {
  emailEnabled: true,
  messagesEnabled: true,
  smsSubchannelEnabled: true,
  whatsappSubchannelEnabled: true,
  useAssignedRepMailbox: true,
  allowPermittedMailboxFallback: false,
  replyToOverride: '',
  deviceRouting: 'least_used',
  fixedDeviceName: '',
  dailyPerRepLimit: 120,
  dailyPerMailboxLimit: 100,
  dailyPerDeviceLimit: 90,
  campaignTotalCap: 500,
  hourlyCap: 35,
  pacingMinSec: 35,
  pacingMaxSec: 75,
  queueOrder: 'lead_number_asc',
  priority: 'normal',
  allowedWeekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
  windowStart: '09:00',
  windowEnd: '17:30',
  timeZone: 'America/New_York',
  scheduleMode: 'now',
  scheduledAt: '',
  retryLimit: 2,
  repOverrides: {},
};

const DEFAULT_PROTECTION_CONFIG: CampaignProtectionConfig = {
  enforceConsentAndOptOut: true,
  excludeIgnoreAndDne: true,
  enforceDncSuppression: true,
  dedupePriorSuccessfulSends: true,
  enableOpenTracking: true,
  requireOptOutFooter: true,
  warmupDailyRamp: false,
  maxBouncePct: 5,
  maxComplaintPct: 0.3,
  pauseOnProviderError: true,
  aiEmailPersonalization: false,
  aiMessagesPersonalization: false,
  aiProvider: 'none',
};

function loadGridPrefs(): CampaignGridPrefs {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { visibleColumns: DEFAULT_COLUMNS, compactDensity: false };
    const parsed = JSON.parse(raw) as Partial<CampaignGridPrefs>;
    return {
      visibleColumns:
        Array.isArray(parsed.visibleColumns) && parsed.visibleColumns.length > 0
          ? parsed.visibleColumns
          : DEFAULT_COLUMNS,
      compactDensity: Boolean(parsed.compactDensity),
      columnWidths: parsed.columnWidths ?? {},
    };
  } catch {
    return { visibleColumns: DEFAULT_COLUMNS, compactDensity: false };
  }
}

/**
 * Exports visible Campaign results safely to CSV.
 * Per privacy rules, NEVER exports per-lead Bcc addresses into shared exports.
 */
function exportCampaignCsvSafe(rows: CampaignDeliveryRecord[], filename: string) {
  const headers = [
    'Lead #',
    'Company',
    'Owner',
    'Campaign',
    'Channel',
    'Primary Recipient',
    'Rep',
    'Sheet',
    'Sender',
    'Status',
    'Raw Status',
    'Template',
    'Time',
  ];
  const lines = rows.map((r) =>
    [
      String(r.leadNumber),
      r.company,
      r.ownerName,
      r.campaignName,
      r.channel.toUpperCase(),
      r.primaryRecipient,
      r.repName,
      r.sheetName,
      r.senderIdentity,
      formatRecordStatusLabel(r.status),
      r.rawBackendStatus,
      r.templateName,
      r.timeLabel,
    ]
      .map(csvEscape)
      .join(',')
  );
  downloadCsvFile(`\uFEFF${[headers.map(csvEscape).join(','), ...lines].join('\r\n')}`, filename);
}


export function CampaignWorkspacePage() {
  const initialMock = useMemo(() => loadOptionalCampaignMockData(), []);

  const [reps] = useState(initialMock.reps);
  const [audienceLeads] = useState(initialMock.audienceLeads);
  const [presets] = useState(initialMock.presets);
  const [savedCampaigns, setSavedCampaigns] = useState<SavedCampaignDraft[]>(() => loadSavedCampaigns());
  const campaigns = useMemo(() => [...savedCampaigns.map((entry) => entry.summary), ...initialMock.campaigns], [savedCampaigns, initialMock]);
  const records = useMemo(() => [...savedCampaigns.flatMap((entry) => entry.rows), ...initialMock.records], [savedCampaigns, initialMock]);
  const [duplicateDraftId, setDuplicateDraftId] = useState<string | null>(null);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [templates, setTemplates] = useState<CampaignTemplate[]>(() => loadCampaignSettings()?.templates ?? initialMock.templates);

  const [selectedCampaignId, setSelectedCampaignId] = useState<string>(
    initialMock.campaigns[0]?.id ?? savedCampaigns[0]?.summary.id ?? 'all'
  );
  const [repFilter, setRepFilter] = useState<string>('all');
  const [sheetFilter, setSheetFilter] = useState<string>('all');

  const [resultView, setResultView] = useState<CampaignActivityView>('all');
  const [msgChannelFilter, setMsgChannelFilter] = useState<'all' | 'sms' | 'whatsapp'>('all');
  const gridScroll = useRememberedScroll(`campaign-grid:${resultView}:${selectedCampaignId}`);
  const [resultSearch, setResultSearch] = useState('');
  const [resultStatus, setResultStatus] = useState<CampaignActivityStatus>('all');
  const [resultSort, setResultSort] = useState<SortField>('time');
  const [resultDirection, setResultDirection] = useState<'asc' | 'desc'>('desc');
  const changeResultView = (view: typeof resultView) => {
    setResultView(view); setResultStatus('all'); setMsgChannelFilter('all');
  };

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  const [sendingConfig, setSendingConfig] = useState<CampaignSendingConfig>(()=>({...DEFAULT_SENDING_CONFIG,...loadCampaignSettings()?.sending}));
  const [protectionConfig, setProtectionConfig] =
    useState<CampaignProtectionConfig>(()=>({...DEFAULT_PROTECTION_CONFIG,...loadCampaignSettings()?.protection}));
  const [gridPrefs, setGridPrefs] = useState<CampaignGridPrefs>(() => loadGridPrefs());

  const [campaignMenuOpen, setCampaignMenuOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [secondaryOpen, setSecondaryOpen] = useState(false);
  const [secondaryMode, setSecondaryMode] = useState<SecondaryModalMode>('settings');
  const [settingsTab, setSettingsTab] = useState<SettingsSubTab>('sending');
  const [inspectedRecordId, setInspectedRecordId] = useState<string | null>(null);
  const [inlineNotice, setInlineNotice] = useState<string | null>(null);

  useEffect(()=>{try{localStorage.setItem(SETTINGS_STORAGE_KEY,JSON.stringify({templates,sending:sendingConfig,protection:protectionConfig}));}catch{/* Local preview remains usable without storage. */}},[templates,sendingConfig,protectionConfig]);
  const [launchDraft, setLaunchDraft] = useState<CampaignDraftState>(() => loadSavedDraft(initialMock.reps));
  useEffect(() => { try { localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ ...launchDraft, updatedAt: new Date().toISOString() })); } catch { /* storage optional */ } }, [launchDraft]);
  const updateLaunchDraft = (updater: (prev: CampaignDraftState) => CampaignDraftState) => setLaunchDraft(updater);
  const draftForEditor=useMemo(()=>{const draft=savedCampaigns.find(e=>e.summary.id===(duplicateDraftId??editingDraftId))?.draft;return draft&&duplicateDraftId?{...draft,name:`${draft.name} copy`}:draft;},[savedCampaigns,duplicateDraftId,editingDraftId]);
  const campaignBtnRef = useRef<HTMLButtonElement>(null);
  const filterBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(gridPrefs));
    } catch {
      // Ignore storage errors
    }
  }, [gridPrefs]);

  useEffect(() => {
    if (!inlineNotice) return;
    const t = window.setTimeout(() => setInlineNotice(null), 4000);
    return () => window.clearTimeout(t);
  }, [inlineNotice]);

  const activeCampaign = useMemo(
    () =>
      selectedCampaignId === 'all'
        ? null
        : campaigns.find((c) => c.id === selectedCampaignId) ?? null,
    [campaigns, selectedCampaignId]
  );

  const campaignScopedRecords = useMemo(() => {
    if (selectedCampaignId === 'all') return records;
    return records.filter((r) => r.campaignId === selectedCampaignId);
  }, [records, selectedCampaignId]);

  const tabCounts = useMemo(() => {
    let all = 0;
    let email = 0;
    let messages = 0;
    for (const r of campaignScopedRecords) {
      all += 1;
      if (r.channel === 'email') email += 1;
      else messages += 1;
    }
    return { all, email, messages };
  }, [campaignScopedRecords]);

  const availableSheets = useMemo(
    () => Array.from(new Set(campaignScopedRecords.map((r) => r.sheetName))).sort(),
    [campaignScopedRecords]
  );
  const availableRepNames = useMemo(
    () => Array.from(new Set(campaignScopedRecords.map((r) => r.repName))).sort(),
    [campaignScopedRecords]
  );

  const activeFilterCount = (repFilter !== 'all' ? 1 : 0) + (sheetFilter !== 'all' ? 1 : 0);

  const visibleRecords = useMemo(() => filterCampaignActivity(campaignScopedRecords, {
    view: resultView, platform: msgChannelFilter, status: resultStatus,
    search: resultSearch, rep: repFilter, sheet: sheetFilter,
    sort: resultSort, direction: resultDirection,
  }), [campaignScopedRecords, repFilter, sheetFilter, resultView, msgChannelFilter, resultStatus, resultSearch, resultSort, resultDirection]);
  const totalShownCount = visibleRecords.length;

  const inspectedRecord = useMemo(
    () => (inspectedRecordId ? records.find((r) => r.id === inspectedRecordId) ?? null : null),
    [records, inspectedRecordId]
  );

  const siblingRecords = useMemo(() => {
    if (!inspectedRecord) return [];
    return records.filter(
      (r) =>
        r.campaignId === inspectedRecord.campaignId &&
        r.leadId === inspectedRecord.leadId &&
        r.id !== inspectedRecord.id
    );
  }, [records, inspectedRecord]);

  const toggleSelectGroup = (group: CampaignDeliveryRecord[]) => {
    const groupAll = group.length > 0 && group.every((r) => selectedIds.has(r.id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (groupAll) {
        group.forEach((r) => next.delete(r.id));
      } else {
        group.forEach((r) => next.add(r.id));
      }
      return next;
    });
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleResultSort = (field: SortField) => {
    if (resultSort === field) setResultDirection(d => d === 'asc' ? 'desc' : 'asc');
    else { setResultSort(field); setResultDirection(field === 'time' ? 'desc' : 'asc'); }
  };

  const openModal = (mode: SecondaryModalMode, tab: SettingsSubTab = 'sending') => {
    setSecondaryMode(mode);
    setSettingsTab(tab);
    setSecondaryOpen(true);
  };

  const handleSaveDraftPreview = ({
    draft,
    summary,
  }: {
    draft: CampaignDraftState;
    summary: AudienceEvaluationSummary;
  }) => {
    const newId = editingDraftId ?? `cmp-draft-${crypto.randomUUID()}`;
    const name = draft.name.trim() || `Draft (${new Date().toLocaleDateString()})`;
    const nowTs = Date.now();

    const newSummary: CampaignSummary = {
      id: newId,
      name,
      status: 'draft',
      createdAt: 'Just now',
      channels: { ...draft.channels },
      repIds: [...draft.audience.repIds],
      sheetNames: summary.byRep.map((r) => r.sheetName),
      totalPlanned:
        summary.plannedEmailMessages +
        summary.plannedSmsDeliveries +
        summary.plannedWhatsappDeliveries,
      processedCount: 0,
      nextScheduledLabel: sendingConfig.scheduleMode!=='now' && sendingConfig.scheduledAt ? `${sendingConfig.scheduledAt.replace('T',' ')} ${sendingConfig.timeZone} (draft only)` : undefined,
      isDemo: true,
    };

    const draftRows: CampaignDeliveryRecord[] = [];
    for (const row of summary.rows) {
      if (!row.included) continue;
      const repInfo = summary.byRep.find((b) => b.rep.id === row.lead.repId);
      const senderMailbox = repInfo?.senderEmail || 'Mailbox not connected';
      const deviceSender = repInfo?.rep.defaultDeviceName || 'Device not selected';

      if (row.emailEligible && row.emailGroup?.primaryTo) {
        draftRows.push({
          id: `${newId}-em-${row.lead.id}`,
          campaignId: newId,
          campaignName: name,
          leadId: row.lead.id,
          leadNumber: row.lead.leadNumber,
          company: row.lead.company,
          ownerName: row.lead.ownerFullName,
          repId: row.lead.repId,
          repName: row.lead.repName,
          sheetId: row.lead.sheetId,
          sheetName: row.lead.sheetName,
          channel: 'email',
          primaryRecipient: row.emailGroup.primaryTo,
          emailBcc: row.emailGroup.bcc.length > 0 ? row.emailGroup.bcc : undefined,
          senderIdentity: senderMailbox,
          rawBackendStatus: 'draft_preview',
          status: 'draft',
          templateName: draft.emailTemplateId
            ? templates.find((t) => t.id === draft.emailTemplateId)?.name ?? 'Custom'
            : 'Custom',
          aiMode: protectionConfig.aiEmailPersonalization ? 'AI Personalized (Mock)' : 'Template',
          attempts: 0,
          attemptHistory: [],
          timeLabel: 'Draft',
          sortTimestamp: nowTs,
          isDemo: true,
        });
      }

      if (row.smsEligible && row.lead.smsNumber) {
        draftRows.push({
          id: `${newId}-sms-${row.lead.id}`,
          campaignId: newId,
          campaignName: name,
          leadId: row.lead.id,
          leadNumber: row.lead.leadNumber,
          company: row.lead.company,
          ownerName: row.lead.ownerFullName,
          repId: row.lead.repId,
          repName: row.lead.repName,
          sheetId: row.lead.sheetId,
          sheetName: row.lead.sheetName,
          channel: 'sms',
          primaryRecipient: row.lead.smsNumber,
          senderIdentity: deviceSender,
          rawBackendStatus: 'draft_preview',
          status: 'draft',
          templateName: draft.messageTemplateId
            ? templates.find((t) => t.id === draft.messageTemplateId)?.name ?? 'Custom'
            : 'Custom',
          aiMode: protectionConfig.aiMessagesPersonalization ? 'AI Personalized (Mock)' : 'Template',
          attempts: 0,
          attemptHistory: [],
          timeLabel: 'Draft',
          sortTimestamp: nowTs - 1,
          isDemo: true,
        });
      }

      if (row.whatsappEligible && row.lead.whatsappNumber) {
        draftRows.push({
          id: `${newId}-wa-${row.lead.id}`,
          campaignId: newId,
          campaignName: name,
          leadId: row.lead.id,
          leadNumber: row.lead.leadNumber,
          company: row.lead.company,
          ownerName: row.lead.ownerFullName,
          repId: row.lead.repId,
          repName: row.lead.repName,
          sheetId: row.lead.sheetId,
          sheetName: row.lead.sheetName,
          channel: 'whatsapp',
          primaryRecipient: row.lead.whatsappNumber,
          senderIdentity: 'WhatsApp sender not connected',
          rawBackendStatus: 'draft_preview',
          status: 'draft',
          templateName: draft.messageTemplateId
            ? templates.find((t) => t.id === draft.messageTemplateId)?.name ?? 'Custom'
            : 'Custom',
          aiMode: protectionConfig.aiMessagesPersonalization ? 'AI Personalized (Mock)' : 'Template',
          attempts: 0,
          attemptHistory: [],
          timeLabel: 'Draft',
          sortTimestamp: nowTs - 2,
          isDemo: true,
        });
      }
    }

    const nextHistory = [{ summary: newSummary, rows: draftRows, draft: { ...draft, name }, sending:{...sendingConfig}, protection:{...protectionConfig} }, ...savedCampaigns.filter((entry) => entry.summary.id !== newId)];
    let persisted = true;
    try { localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(nextHistory)); }
    catch { persisted = false; }
    setSavedCampaigns(nextHistory);
    setEditingDraftId(null);
    setSelectedCampaignId(newId);
    changeResultView('all');
    setInlineNotice(`Draft "${name}" (${draftRows.length} planned, not sent).${persisted ? '' : ' Browser storage unavailable; page session only.'}`);
  };

  const colVisible = (key: CampaignColumnKey) => gridPrefs.visibleColumns.includes(key);

  const selectedSavedDraft = savedCampaigns.find((entry) => entry.summary.id === selectedCampaignId);
  const openNewCampaign = () => { setDuplicateDraftId(null); setEditingDraftId(null); setComposerOpen(true); };
  const restoreDraftOptions = () => {if(selectedSavedDraft?.sending)setSendingConfig(selectedSavedDraft.sending);if(selectedSavedDraft?.protection)setProtectionConfig(selectedSavedDraft.protection);};
  const openSavedCampaign = () => { restoreDraftOptions(); setDuplicateDraftId(null); setEditingDraftId(selectedCampaignId); setComposerOpen(true); };

  const processedDisplay =
    activeCampaign && activeCampaign.totalPlanned > 0
      ? `${activeCampaign.processedCount} of ${activeCampaign.totalPlanned}`
      : String(tabCounts.all);

  const resetResultFilters = () => {
    setResultSearch(''); setResultStatus('all'); setMsgChannelFilter('all');
    setRepFilter('all'); setSheetFilter('all');
  };

  const channelGlyph = (channel: CampaignDeliveryRecord['channel']) =>
    channel === 'email' ? <Mail /> : channel === 'sms' ? <MessageSquare /> : <MessageCircle />;
  const channelName = (channel: CampaignDeliveryRecord['channel']) =>
    channel === 'email' ? 'Email' : channel === 'sms' ? 'SMS' : 'WhatsApp';

  type ColumnDef = {
    key: CampaignColumnKey;
    label: string;
    sort?: SortField;
    align?: 'right';
    render: (row: CampaignDeliveryRecord) => React.ReactNode;
  };
  const COLUMNS: ColumnDef[] = [
    { key: 'leadNumber', label: 'Lead', render: (r) => <span className="num muted">{r.leadNumber}</span> },
    { key: 'company', label: 'Company', sort: 'company', render: (r) => <span className="block truncate font-semibold text-[var(--graphite)]" title={r.company}>{r.company}</span> },
    { key: 'campaign', label: 'Campaign', render: (r) => <span className="muted">{r.campaignName}</span> },
    {
      key: 'channel',
      label: 'Channel',
      sort: 'channel',
      render: (r) => (
        <span className="channel-cell" data-channel={r.channel}>
          {channelGlyph(r.channel)}
          {channelName(r.channel)}
        </span>
      ),
    },
    {
      key: 'recipients',
      label: 'Recipient',
      render: (r) => {
        const bcc = r.channel === 'email' ? r.emailBcc?.length ?? 0 : 0;
        return (
          <span className="inline-flex max-w-full items-center gap-1.5">
            <span className="truncate">{r.primaryRecipient}</span>
            {bcc > 0 && <span className="num muted text-[length:calc(12px_+_var(--type-adjust))] shrink-0">{bcc} Bcc</span>}
          </span>
        );
      },
    },
    {
      key: 'repSheet',
      label: 'Rep / Sheet',
      sort: 'repSheet',
      render: (r) => (
        <span className="inline-flex items-baseline gap-1.5">
          <span>{r.repName.split(' ')[0]}</span>
          <span className="num muted text-[length:calc(12px_+_var(--type-adjust))]">{r.sheetName}</span>
        </span>
      ),
    },
    { key: 'sender', label: 'Sender', render: (r) => <span className="muted">{r.senderIdentity}</span> },
    {
      key: 'status',
      label: 'Status',
      sort: 'status',
      render: (r) => (
        <span className="inline-flex items-center gap-2">
          <span className="status" data-tone={getStatusTone(r.status)}>{formatRecordStatusLabel(r.status)}</span>
          {r.channel === 'email' && r.emailTracking && <TrackingIndicator tracking={r.emailTracking} compact />}
        </span>
      ),
    },
    { key: 'templateMode', label: 'Template', render: (r) => <span className="muted">{r.templateName}</span> },
    { key: 'attempts', label: 'Attempts', align: 'right', render: (r) => <span className="num muted">{r.attempts >= 1 ? r.attempts : ''}</span> },
    { key: 'nextScheduled', label: 'Next send', render: (r) => <span className="num muted">{r.nextScheduledTime || ''}</span> },
    { key: 'errorReason', label: 'Reason', render: (r) => <span className="muted">{r.errorReason || r.partialOutcomeNote || ''}</span> },
    { key: 'time', label: 'Time', sort: 'time', align: 'right', render: (r) => <span className="num muted">{r.timeLabel}</span> },
  ];
  const resultColumns = COLUMNS.filter(c => colVisible(c.key));
  // Column geometry is derived from preferences, never from the active result subset.
  const defaultWidths: Record<CampaignColumnKey, number> = { company: 220, channel: 120, recipients: 260, repSheet: 150, sender: 220, status: 150, templateMode: 180, time: 115, leadNumber: 75, campaign: 190, attempts: 90, nextScheduled: 160, errorReason: 250 };
  const resultWidths = resultColumns.map(c => Math.max(64, Math.min(720, Number(gridPrefs.columnWidths?.[c.key]) || defaultWidths[c.key])));
  const resultWidth = 52 + resultWidths.reduce((sum, width) => sum + width, 0);
  const fitVisibleColumns = () => {
    const table = document.querySelector<HTMLTableElement>('.campaign-activity-grid');
    if (!table) return;
    const widths = { ...gridPrefs.columnWidths };
    const context = document.createElement('canvas').getContext('2d');
    if (!context) return;
    resultColumns.forEach((col, index) => {
      const header = table.tHead?.rows[0]?.cells[index + 1];
      if (!header) return;
      const measure = (cell: HTMLElement) => {
        const css = getComputedStyle(cell);
        context.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
        return context.measureText(cell.textContent?.trim() ?? '').width + 38;
      };
      let desired = measure(header) + 15;
      for (const row of Array.from(table.tBodies[0]?.rows ?? []).slice(0, 250)) {
        const cell = row.cells[index + 1]; if (cell) desired = Math.max(desired, measure(cell));
      }
      widths[col.key] = Math.round(Math.min(720, Math.max(90, desired)));
    });
    setGridPrefs(prev => ({ ...prev, columnWidths: widths }));
  };

  const progressPct =
    activeCampaign && activeCampaign.totalPlanned > 0
      ? Math.min(100, Math.round((activeCampaign.processedCount / activeCampaign.totalPlanned) * 100))
      : null;
  const campaignTone =
    activeCampaign?.status === 'completed'
      ? 'success'
      : activeCampaign?.status === 'paused'
        ? 'warning'
        : activeCampaign?.status === 'running'
          ? 'info'
          : 'neutral';
  const contextLine = activeCampaign
    ? [
        `${activeCampaign.repIds.length} ${activeCampaign.repIds.length === 1 ? 'rep' : 'reps'}`,
        `${activeCampaign.sheetNames.length} ${activeCampaign.sheetNames.length === 1 ? 'sheet' : 'sheets'}`,
        activeCampaign.createdAt ? `created ${activeCampaign.createdAt}` : '',
      ]
        .filter(Boolean)
        .join(', ')
    : `${campaigns.length} campaigns, ${availableRepNames.length} reps, ${availableSheets.length} sheets`;

  const channelCount = (channel: 'email' | 'messages', statuses: CampaignRecordStatus[]) =>
    campaignScopedRecords.filter((r) => (channel === 'email' ? r.channel === 'email' : r.channel !== 'email') && statuses.includes(r.status)).length;
  const filterOutcome = (view: 'email' | 'messages', status: typeof resultStatus) => {
    setResultView(view); setMsgChannelFilter('all');
    setResultStatus(resultView === view && resultStatus === status ? 'all' : status);
  };
  const outcome = (view: 'email' | 'messages', id: string, label: string, value: number, tone: ChannelStat['tone'], status: typeof resultStatus): ChannelStat => ({
    id, label, value, tone, active: resultView === view && resultStatus === status,
    onSelect: () => filterOutcome(view, status),
  });
  const emailStats = [
    outcome('email', 'all', 'Total', tabCounts.email, 'neutral', 'all'),
    outcome('email', 'open', 'Opened', channelCount('email', ['open_detected']), 'success', 'open_detected'),
    outcome('email', 'replied', 'Replied', channelCount('email', ['replied']), 'info', 'replied'),
    outcome('email', 'issues', 'Issues', channelCount('email', ['bounced', 'failed', 'suppressed']), 'danger', 'email_issues'),
  ];
  const messageStats = [
    outcome('messages', 'all', 'Total', tabCounts.messages, 'neutral', 'all'),
    outcome('messages', 'delivered', 'Delivered', channelCount('messages', ['delivered']), 'success', 'delivered'),
    outcome('messages', 'replied', 'Replied', channelCount('messages', ['replied']), 'info', 'replied'),
    outcome('messages', 'failed', 'Issues', channelCount('messages', ['failed', 'skipped']), 'danger', 'message_issues'),
  ];
  const launchChannel = (channel: 'email' | 'messages') => {
    const next = { ...launchDraft, channels: { ...launchDraft.channels, [channel]: true } };
    setLaunchDraft(next);
    try { localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(next)); } catch { /* storage optional */ }
    openNewCampaign();
  };
  const sectionProps = {
    draft: launchDraft,
    onDraft: updateLaunchDraft,
    templates,
    presets,
    reps,
    onOpenSettings: (tab: 'sending' | 'protection') => openModal('settings', tab),
    onOpenTemplates: () => openModal('templates'),
  };

  const allVisibleSelected = visibleRecords.length > 0 && visibleRecords.every(r => selectedIds.has(r.id));

  return (
    <div className="workspace-page" role="main" tabIndex={0} aria-label="Campaign workspace">
      {/* 50/50 Split Workspace: Left Email blast, Right Messages (SMS & WhatsApp) */}
      <section className="campaign-split" aria-label="Campaign delivery channels">
        <div className="sheet campaign-pane" data-channel="email" aria-label="Email campaign">
          <CampaignChannelSection channel="email" stats={emailStats} onLaunch={() => launchChannel('email')} {...sectionProps} />
        </div>
        <div className="sheet campaign-pane" data-channel="messages" aria-label="Messages campaign">
          <CampaignChannelSection channel="messages" stats={messageStats} onLaunch={() => launchChannel('messages')} {...sectionProps} />
        </div>
      </section>
      {/* Slim Campaign Command & Outcome Bar */}
      <section className="sheet campaign-deck" aria-label="Campaign overview">
        <header className="campaign-head">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              ref={campaignBtnRef}
              type="button"
              className="campaign-switch"
              aria-expanded={campaignMenuOpen}
              aria-label="Choose campaign"
              disabled={campaigns.length === 0}
              onClick={() => setCampaignMenuOpen((o) => !o)}
            >
              <span className="truncate">{activeCampaign ? activeCampaign.name : campaigns.length > 0 ? 'All campaigns' : 'No campaigns yet'}</span>
              {campaigns.length > 0 && <ChevronDown />}
            </button>
            <div className="campaign-context">
              {activeCampaign && (
                <span className="status" data-tone={campaignTone} data-live={activeCampaign.status === 'running'}>
                  {activeCampaign.status.replace(/^./, (c) => c.toUpperCase())}
                </span>
              )}
              <span className="truncate">{contextLine}</span>
            </div>
          </div>

          <div className="campaign-actions">
            {selectedIds.size > 0 && (
              <div className="selection-bar">
                <span className="num text-[var(--ink-1)]">{selectedIds.size} selected</span>
                <button
                  type="button"
                  className="link"
                  onClick={() =>
                    exportCampaignCsvSafe(
                      records.filter((r) => selectedIds.has(r.id)),
                      'campaign-selected.csv'
                    )
                  }
                >
                  Export
                </button>
                <button type="button" className="link link-muted" onClick={() => setSelectedIds(new Set())}>
                  Clear
                </button>
              </div>
            )}

            <button
              ref={filterBtnRef}
              type="button"
              className="btn btn-ghost btn-sm"
              aria-expanded={filterOpen}
              onClick={() => setFilterOpen((o) => !o)}
            >
              <SlidersHorizontal className="h-4 w-4" />
              Rep & Sheet
              {activeFilterCount > 0 && <span className="count-dot">{activeFilterCount}</span>}
            </button>

            {activeCampaign?.status === 'paused' && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setInlineNotice('Resume requires a connected campaign sending service.')}>
                <Play className="h-4 w-4 text-[var(--emerald-600)]" />
                Resume
              </button>
            )}
            {activeCampaign?.status === 'running' && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setInlineNotice('Pause requires a connected campaign sending service.')}>
                <Pause className="h-4 w-4 text-[var(--amber-600)]" />
                Pause
              </button>
            )}
            {selectedSavedDraft && (
              <Menu
                label="Draft actions"
                width={220}
                trigger={({ ref, open, toggle }) => (
                  <button ref={ref as React.Ref<HTMLButtonElement>} type="button" className="btn btn-ghost btn-sm" aria-expanded={open} onClick={toggle}>
                    Draft
                    <ChevronDown className="h-4 w-4" />
                  </button>
                )}
                items={[
                  { label: 'Edit draft', onSelect: openSavedCampaign },
                  {
                    label: 'Duplicate draft',
                    onSelect: () => {
                      restoreDraftOptions();
                      setEditingDraftId(null);
                      setDuplicateDraftId(selectedCampaignId);
                      setComposerOpen(true);
                    },
                  },
                ]}
              />
            )}
            <Menu
              label="Campaign settings"
              width={280}
              icon={<Settings2 />}
              items={[
                { section: 'Configuration' },
                { label: 'Sending options', hint: 'Routing, timing, limits', onSelect: () => openModal('settings', 'sending') },
                { label: 'Recipient protection', hint: 'Consent, suppression', onSelect: () => openModal('settings', 'protection') },
                { label: 'Templates', onSelect: () => openModal('templates') },
                { label: 'Columns & density', onSelect: () => openModal('settings', 'columns') },
              ]}
            />
            <button type="button" className="btn btn-primary btn-sm" onClick={openNewCampaign}>
              <Plus className="h-4 w-4" />
              New campaign
            </button>
          </div>
        </header>

        {activeCampaign && progressPct !== null && (
          <div className="campaign-activity">
            <div className="progress activity-progress" data-tone={campaignTone}>
              <span style={{ width: `${progressPct}%` }} />
            </div>
            <span className="num activity-count">
              {progressPct}%
            </span>
            {activeCampaign.currentCompany && (
              <span className="truncate">
                Now on <span className="text-[var(--ink-1)]">{activeCampaign.currentCompany}</span>
                {activeCampaign.currentRepName ? ` for ${activeCampaign.currentRepName}` : ''}
              </span>
            )}
            <span className="flex-1" />
            {activeCampaign.currentSender && <span className="truncate max-w-[260px]">{activeCampaign.currentSender}</span>}
            <span className="num shrink-0">{totalShownCount} of {tabCounts.all} shown</span>
            {activeCampaign.nextScheduledLabel && (
              <span className="num">
                {activeCampaign.status === 'scheduled' ? 'Next ' : ''}
                {activeCampaign.nextScheduledLabel}
              </span>
            )}
            {activeCampaign.recoveryCheckpoint && (
              <button
                type="button"
                className="link num"
                onClick={() => openModal('settings', 'sending')}
                title="Recovery checkpoint"
              >
                Checkpoint at lead {activeCampaign.recoveryCheckpoint.lastCompletedLeadNumber}
              </button>
            )}
          </div>
        )}

        {inlineNotice && (
          <div className="inline-notice" role="status">
            <span>{inlineNotice}</span>
            <button type="button" className="link" onClick={() => setInlineNotice(null)}>
              Dismiss
            </button>
          </div>
        )}

        <Popover
          open={campaignMenuOpen && campaigns.length > 0}
          onClose={() => setCampaignMenuOpen(false)}
          anchor={campaignBtnRef}
          align="start"
          className="menu campaign-menu"
          label="Campaigns"
        >
          <button
            type="button"
            className="menu-item"
            aria-checked={selectedCampaignId === 'all'}
            onClick={() => {
              setSelectedCampaignId('all');
              changeResultView('all');
              setCampaignMenuOpen(false);
            }}
          >
            <span className="flex-1">All campaigns</span>
            <span className="hint">{records.length}</span>
          </button>
          <div className="menu-sep" />
          <div className="scroll max-h-[360px]">
            {campaigns.map((cmp) => (
              <button
                key={cmp.id}
                type="button"
                className="menu-item"
                aria-checked={selectedCampaignId === cmp.id}
                onClick={() => {
                  setSelectedCampaignId(cmp.id);
                  changeResultView('all');
                  setCampaignMenuOpen(false);
                }}
              >
                <span className="min-w-0 flex-1 truncate">{cmp.name}</span>
                <span className="hint capitalize">{cmp.status}</span>
              </button>
            ))}
          </div>
        </Popover>

        <Popover
          open={filterOpen}
          onClose={() => setFilterOpen(false)}
          anchor={filterBtnRef}
          align="end"
          className="filter-pop"
          label="Filter rep and sheet"
        >
          <div className="pop-head">
            <span className="pop-title">Scope by rep & sheet</span>
            {activeFilterCount > 0 && (
              <button
                type="button"
                className="link"
                onClick={() => {
                  setRepFilter('all');
                  setSheetFilter('all');
                }}
              >
                Reset
              </button>
            )}
          </div>
          <div className="flex flex-col gap-4">
            <label className="field">
              <span className="field-label">Rep</span>
              <select className="select" value={repFilter} onChange={(e) => setRepFilter(e.target.value)}>
                <option value="all">Any rep</option>
                {availableRepNames.map((rep) => (
                  <option key={rep} value={rep}>
                    {rep}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Sheet</span>
              <select className="select num" value={sheetFilter} onChange={(e) => setSheetFilter(e.target.value)}>
                <option value="all">Any sheet</option>
                {availableSheets.map((sheet) => (
                  <option key={sheet} value={sheet}>
                    {sheet}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </Popover>
      </section>

      <section className="sheet campaign-results" aria-label="Campaign activity">
        <header className="campaign-results-head">
          <div className="campaign-result-heading"><h2 className="sheet-title">Activity</h2><span className="sheet-meta num">{visibleRecords.length} of {tabCounts[resultView]}</span></div>
          <Segmented iconsOnly label="Activity view" value={resultView} onChange={v => changeResultView(v as typeof resultView)} items={[
            { id: 'all', label: 'All', icon: <Layers /> }, { id: 'email', label: 'Email', icon: <Mail /> }, { id: 'messages', label: 'Messages', icon: <MessageSquare /> },
          ]} />
          <span className="flex-1" />
          <label className="search campaign-result-search"><Search /><input value={resultSearch} onChange={e => setResultSearch(e.target.value)} placeholder="Search activity" aria-label="Search campaign activity" />{resultSearch && <button type="button" className="icon-btn icon-btn-sm search-clear" aria-label="Clear search" onClick={() => setResultSearch('')}><X /></button>}</label>
          <Menu label="Activity filters" icon={<SlidersHorizontal />} className="icon-btn icon-btn-sm" items={[
            { section: 'Delivery status' },
            ...(['all','draft','ready','scheduled','queued','sending','sent','delivered','open_detected','replied','failed','bounced','skipped','suppressed','paused','canceled','completed','unknown', ...(resultView === 'email' ? ['email_issues'] : resultView === 'messages' ? ['message_issues'] : [])] as CampaignActivityStatus[]).map(status => ({ label: status === 'all' ? 'All status' : status === 'email_issues' ? 'Email issues' : status === 'message_issues' ? 'Message issues' : formatRecordStatusLabel(status as CampaignRecordStatus), checked: resultStatus === status, onSelect: () => setResultStatus(status) })),
            ...(resultView === 'messages' ? [{ section: 'Message platform' }, ...(['all','sms','whatsapp'] as const).map(platform => ({ label: platform === 'all' ? 'All platforms' : platform === 'sms' ? 'SMS' : 'WhatsApp', checked: msgChannelFilter === platform, onSelect: () => setMsgChannelFilter(platform) }))] : []),
            'separator', { label: 'Fit visible columns', onSelect: fitVisibleColumns }, { label: 'Reset column widths', onSelect: () => setGridPrefs(prev => ({ ...prev, columnWidths: {} })) }, { label: 'Reset filters', onSelect: resetResultFilters },
          ]} />
          <button type="button" className="icon-btn icon-btn-sm" title="Export visible activity" aria-label="Export visible activity CSV" disabled={!visibleRecords.length} onClick={() => exportCampaignCsvSafe(visibleRecords, `${(activeCampaign?.name || 'campaigns').replace(/[^A-Za-z0-9_-]/g, '-')}-${resultView}.csv`)}><Download /></button>
        </header>
        <div ref={gridScroll} className="scroll grid-wrap" tabIndex={0} aria-label="Campaign activity grid">
            <table className="grid campaign-activity-grid" style={{ minWidth: resultWidth }} data-density={gridPrefs.compactDensity ? 'compact' : undefined}>
              <colgroup><col style={{width:52}} />{resultColumns.map((col, index) => <col key={col.key} style={{width:resultWidths[index]}} />)}</colgroup>
              <thead><tr>
                <th className="sticky-col check-col" style={{ left: 0 }}><input type="checkbox" checked={allVisibleSelected} onChange={() => toggleSelectGroup(visibleRecords)} aria-label="Select all visible rows" /></th>
                {resultColumns.map((col, index) => { const sorted = col.sort === resultSort; return <th key={col.key} data-column={col.key} style={{textAlign: col.align}} aria-sort={sorted ? (resultDirection === 'asc' ? 'ascending' : 'descending') : undefined}>
                  {col.sort ? <button type="button" className="th-sort" data-active={sorted || undefined} onClick={() => handleResultSort(col.sort!)}>{col.label}<span className="sort-slot" aria-hidden="true">{sorted && (resultDirection === 'asc' ? <ArrowUp /> : <ArrowDown />)}</span></button> : col.label}
                  <GridResizeHandle label={col.label} width={resultWidths[index]} onResize={width => setGridPrefs(prev => ({ ...prev, columnWidths: { ...prev.columnWidths, [col.key]: Math.round(Math.min(720, width)) } }))} />
                </th>; })}
              </tr></thead>
              <tbody>{!visibleRecords.length && <tr><td colSpan={resultColumns.length + 1}><div className="campaign-empty">{records.length ? 'No matching activity' : 'No deliveries yet'} {records.length ? <button className="link" type="button" onClick={resetResultFilters}>Reset filters</button> : <button className="link" type="button" onClick={openNewCampaign}>New campaign</button>}</div></td></tr>}{visibleRecords.map(row => <tr key={row.id} className="cursor-pointer" data-selected={selectedIds.has(row.id)} data-active={inspectedRecordId === row.id} onClick={() => setInspectedRecordId(row.id)}>
                <td className="sticky-col check-col" style={{left: 0}} onClick={e => e.stopPropagation()}><input type="checkbox" checked={selectedIds.has(row.id)} onChange={() => toggleSelectRow(row.id)} aria-label={`Select ${row.company}`} /></td>
                {resultColumns.map(col => <td key={col.key} data-column={col.key} style={{textAlign: col.align}}>{col.render(row)}</td>)}
              </tr>)}</tbody>
            </table>
        </div>
      </section>

      <CampaignRecordDrawer
        record={inspectedRecord}
        siblingRecords={siblingRecords}
        onSelectRecord={(rec) => setInspectedRecordId(rec.id)}
        onClose={() => setInspectedRecordId(null)}
      />
<CampaignComposerModal
        open={composerOpen}
        initialDraft={draftForEditor}
        reps={reps}
        audienceLeads={audienceLeads}
        templates={templates}
        presets={presets}
        sendingConfig={sendingConfig}
        protectionConfig={protectionConfig}
        onSaveDraftPreview={handleSaveDraftPreview}
        onClose={() => { setComposerOpen(false); setEditingDraftId(null); setDuplicateDraftId(null); setLaunchDraft(loadSavedDraft(reps)); }}
      />
<CampaignSecondaryModal
        open={secondaryOpen}
        mode={secondaryMode}
        initialTab={settingsTab}
        reps={reps}
        activeCampaign={activeCampaign}
        templates={templates}
        sendingConfig={sendingConfig}
        protectionConfig={protectionConfig}
        gridPrefs={gridPrefs}
        onAddTemplate={(tpl) => setTemplates((prev) => [tpl, ...prev])}
        onUpdateSending={setSendingConfig}
        onUpdateProtection={setProtectionConfig}
        onUpdateGridPrefs={setGridPrefs}
        onClose={() => setSecondaryOpen(false)}
      />
</div>
  );
}
