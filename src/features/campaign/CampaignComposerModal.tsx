import { storageKey } from '../../services/storage';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, Eye, EyeOff, Mail, MessageSquare, SlidersHorizontal, Sparkles } from 'lucide-react';
import { Menu, Popover, Tabs } from '../../ui';
import type {
  AudiencePreset,
  CampaignAudienceLead,
  CampaignDraftState,
  CampaignProtectionConfig,
  CampaignRep,
  CampaignSendingConfig,
  CampaignTemplate,
  PipelineStatus,
} from '../../types/campaign';
import {
  evaluateCampaignAudience,
  renderTemplatePreview,
  runAdvisoryContentCheck,
} from '../../services/campaignHelpers';
import { computeSmsSegments } from '../../utils/emailUtils';
import { useCrm } from '../../app/store';
import { VariablePicker } from '../../components/VariablePicker';
import { Modal } from '../../components/Modal';
import { AiComposePopover } from '../email/AiComposePopover';

export const DRAFT_STORAGE_KEY = storageKey('campaign-draft');

const PIPELINE_STATUS_OPTIONS: PipelineStatus[] = [
  'Clear',
  'Attempted',
  'Engaging',
  'Contract',
  'Ignore',
  'Do Not Engage',
];

function createInitialDraft(reps: CampaignRep[]): CampaignDraftState {
  const authorizedReps = reps.filter((r) => r.authorized);
  return {
    name: '',
    channels: {
      email: true,
      messages: true,
    },
    audience: {
      repIds: authorizedReps.length > 0 ? [authorizedReps[0].id] : [],
      sheetOverrides: {},
      runMode: 'resume',
      leadNumMin: '',
      leadNumMax: '',
      pipelineStatuses: [],
      attemptedFilter: 'all',
      favoritesOnly: false,
      bankQualifiedOnly: false,
      replyState: 'all',
      priorCampaignFilter: 'all',
      hasFollowUpOnly: false,
      approvalMin: '',
      approvalMax: '',
      revenueMin: '',
      revenueMax: '',
      requireValidEmail: false,
      requireValidPhone: false,
    },
    emailTemplateId: '',
    emailSubject: 'Updated funding options for {{company}}',
    emailBody:
      'Hi {{owner_first_name}},\n\nI reviewed the recent statements for {{company}} and put together an updated working capital option based on {{avg_monthly_deposits}} average monthly deposits.\n\nReply here or let me know a good time to walk through the numbers.\n\nBest,\n{{rep_name}}',
    messageTemplateId: '',
    messageBody:
      'Hi {{owner_first_name}}, this is {{rep_name}} following up on {{company}}. Reply YES if you want to review your updated offer today. Reply STOP to opt out.',
    useSeparateWhatsappVariant: false,
    whatsappBody: '',
    updatedAt: new Date().toISOString(),
  };
}

export function loadSavedDraft(reps: CampaignRep[]): CampaignDraftState {
  const fallback = createInitialDraft(reps);
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<CampaignDraftState>;
    const validRepIds = new Set(reps.filter((r) => r.authorized).map((r) => r.id));
    const filteredReps = (parsed.audience?.repIds ?? fallback.audience.repIds).filter((id) =>
      validRepIds.has(id)
    );
    return {
      ...fallback,
      ...parsed,
      channels: {
        email: parsed.channels?.email ?? fallback.channels.email,
        messages: parsed.channels?.messages ?? fallback.channels.messages,
      },
      audience: {
        ...fallback.audience,
        ...(parsed.audience ?? {}),
        repIds: filteredReps.length > 0 ? filteredReps : fallback.audience.repIds,
      },
    };
  } catch {
    return fallback;
  }
}

interface CampaignComposerModalProps {
  open: boolean;
  initialDraft?: CampaignDraftState;
  reps: CampaignRep[];
  audienceLeads: CampaignAudienceLead[];
  templates: CampaignTemplate[];
  presets: AudiencePreset[];
  sendingConfig: CampaignSendingConfig;
  protectionConfig: CampaignProtectionConfig;
  onSaveDraftPreview: (payload: {
    draft: CampaignDraftState;
    summary: ReturnType<typeof evaluateCampaignAudience>;
  }) => void;
  onClose: () => void;
}

export function CampaignComposerModal({
  open,
  initialDraft,
  reps,
  audienceLeads,
  templates,
  presets,
  sendingConfig,
  protectionConfig,
  onSaveDraftPreview,
  onClose,
}: CampaignComposerModalProps) {
  const {settings}=useCrm();
  const [step, setStep] = useState<1 | 2>(1);
  const [draft, setDraft] = useState<CampaignDraftState>(() => loadSavedDraft(reps));
  const [editorTab, setEditorTab] = useState<'email' | 'messages'>('email');
  const [showFilters, setShowFilters] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [aiPopoverChannel, setAiPopoverChannel] = useState<'email' | 'sms' | null>(null);
  useEffect(() => { if (!settings.aiAssistantEnabled) setAiPopoverChannel(null); }, [settings.aiAssistantEnabled]);
  const [previewLeadId, setPreviewLeadId] = useState<string>('');
  const [dirty, setDirty] = useState(false);

  const templateBodyRef = useRef<HTMLTextAreaElement>(null);
  const filtersBtnRef = useRef<HTMLButtonElement>(null);
  const authorizedReps = useMemo(() => reps.filter((r) => r.authorized), [reps]);

  useEffect(() => {
    if (open) {
      setDraft(initialDraft ?? loadSavedDraft(reps));
      setStep(1);
      setAiPopoverChannel(null);
      setShowPreview(false);
      setShowFilters(false);
      setDirty(false);
    }
  }, [open, initialDraft, reps]);

  // Keep active editorTab synced with enabled channels
  useEffect(() => {
    if (editorTab === 'email' && !draft.channels.email && draft.channels.messages) {
      setEditorTab('messages');
    } else if (editorTab === 'messages' && !draft.channels.messages && draft.channels.email) {
      setEditorTab('email');
    }
  }, [draft.channels.email, draft.channels.messages, editorTab]);

  useEffect(() => {
    if (!open || initialDraft) return;
    try {
      window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // Ignore storage errors
    }
  }, [draft, open, initialDraft]);

  const evaluation = useMemo(
    () =>
      evaluateCampaignAudience({
        leads: audienceLeads,
        reps,
        criteria: draft.audience,
        channels: draft.channels,
        sending: sendingConfig,
        protection: protectionConfig,
      }),
    [audienceLeads, reps, draft.audience, draft.channels, sendingConfig, protectionConfig]
  );

  const eligibleLeads = useMemo(
    () => evaluation.rows.filter((r) => r.included).map((r) => r.lead),
    [evaluation.rows]
  );

  const activePreviewLead = useMemo(() => {
    if (eligibleLeads.length === 0) return audienceLeads[0] ?? null;
    return eligibleLeads.find((l) => l.id === previewLeadId) ?? eligibleLeads[0];
  }, [eligibleLeads, audienceLeads, previewLeadId]);

  const previewVariables = useMemo(()=>({...settings.customVariables,rep_email:reps.find(r=>r.id===activePreviewLead?.repId)?.defaultMailboxEmail??''}),[settings.customVariables,reps,activePreviewLead?.repId]);
  const emailSubjectPreview = useMemo(
    () => renderTemplatePreview(draft.emailSubject, activePreviewLead, previewVariables),
    [draft.emailSubject, activePreviewLead, previewVariables]
  );
  const emailBodyPreview = useMemo(
    () => renderTemplatePreview(draft.emailBody, activePreviewLead, previewVariables),
    [draft.emailBody, activePreviewLead, previewVariables]
  );
  const messageBodyPreview = useMemo(
    () => renderTemplatePreview(draft.messageBody, activePreviewLead, previewVariables),
    [draft.messageBody, activePreviewLead, previewVariables]
  );
  const whatsappBodyPreview = useMemo(
    () =>
      renderTemplatePreview(
        draft.messageBody,
        activePreviewLead, previewVariables
      ),
    [draft.useSeparateWhatsappVariant, draft.whatsappBody, draft.messageBody, activePreviewLead, previewVariables]
  );

  const smsStats = useMemo(
    () => computeSmsSegments(messageBodyPreview.rendered || draft.messageBody),
    [messageBodyPreview.rendered, draft.messageBody]
  );

  const contentWarnings = useMemo(() => {
    const parts: string[] = [];
    if (draft.channels.email) parts.push(draft.emailSubject, draft.emailBody);
    if (draft.channels.messages) {
      parts.push(draft.messageBody);
      
    }
    return runAdvisoryContentCheck(parts.join('\n'));
  }, [draft]);

  const emailTemplates = useMemo(
    () => templates.filter((t) => t.channels.includes('email') && t.status !== 'archived'),
    [templates]
  );
  const messageTemplates = useMemo(
    () =>
      templates.filter(
        (t) =>
          (t.channels.includes('sms') || t.channels.includes('whatsapp')) &&
          t.status !== 'archived'
      ),
    [templates]
  );

  const updateDraft = (updater: (prev: CampaignDraftState) => CampaignDraftState) => {
    setDirty(true);
    setDraft((prev) => ({ ...updater(prev), updatedAt: new Date().toISOString() }));
  };

  const toggleRep = (repId: string) => {
    updateDraft((prev) => {
      const exists = prev.audience.repIds.includes(repId);
      return {
        ...prev,
        audience: {
          ...prev.audience,
          repIds: exists
            ? prev.audience.repIds.filter((id) => id !== repId)
            : [...prev.audience.repIds, repId],
        },
      };
    });
  };

  const applyEmailTemplate = (templateId: string) => {
    const tpl = templates.find((t) => t.id === templateId);
    updateDraft((prev) => ({
      ...prev,
      emailTemplateId: templateId,
      emailSubject: tpl?.subject ?? prev.emailSubject,
      emailBody: tpl?.emailBody ?? prev.emailBody,
    }));
  };

  const applyMessageTemplate = (templateId: string) => {
    const tpl = templates.find((t) => t.id === templateId);
    updateDraft((prev) => ({
      ...prev,
      messageTemplateId: templateId,
      messageBody: tpl?.messageBody ?? prev.messageBody,
      whatsappBody: tpl?.whatsappBody ?? prev.whatsappBody,
      useSeparateWhatsappVariant: false,
    }));
  };

  const insertVariable = (token: string) => {
    const key = editorTab === 'email' ? 'emailBody' : 'messageBody';
    const el = templateBodyRef.current;
    const value = draft[key];
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? start;
    updateDraft(p => ({...p, [key]: value.slice(0,start)+token+value.slice(end)}));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(start+token.length,start+token.length); });
  };

  const hasValidChannel = draft.channels.email || draft.channels.messages;
  const contentReady =
    (!draft.channels.email ||
      (draft.emailSubject.trim().length > 0 && draft.emailBody.trim().length > 0)) &&
    (!draft.channels.messages || draft.messageBody.trim().length > 0);
  const canContinue = hasValidChannel && draft.audience.repIds.length > 0 && contentReady;

  const handleSave = () => {
    if (!canContinue) return;
    onSaveDraftPreview({ draft, summary: evaluation });
    setDirty(false);
    onClose();
  };

  const aud = (patch: Partial<CampaignDraftState['audience']>) =>
    updateDraft((p) => ({ ...p, audience: { ...p.audience, ...patch } }));

  const a = draft.audience;
  const audienceFilterCount =
    (a.leadNumMin ? 1 : 0) + (a.leadNumMax ? 1 : 0) + (a.approvalMin ? 1 : 0) + (a.revenueMin ? 1 : 0) +
    (a.attemptedFilter !== 'all' ? 1 : 0) + (a.replyState !== 'all' ? 1 : 0) + (a.priorCampaignFilter !== 'all' ? 1 : 0) +
    a.pipelineStatuses.length + (a.favoritesOnly ? 1 : 0) + (a.bankQualifiedOnly ? 1 : 0) + (a.hasFollowUpOnly ? 1 : 0);

  const plannedParts = [
    `${evaluation.uniqueEligibleLeads} leads`,
    evaluation.plannedEmailMessages >= 1 ? `${evaluation.plannedEmailMessages} email` : '',
    evaluation.plannedSmsDeliveries >= 1 ? `${evaluation.plannedSmsDeliveries} SMS` : '',
    evaluation.plannedWhatsappDeliveries >= 1 ? `${evaluation.plannedWhatsappDeliveries} WhatsApp` : '',
  ].filter(Boolean);

  const leadSummary = activePreviewLead
    ? { company: activePreviewLead.company, ownerName: activePreviewLead.ownerFullName, status: activePreviewLead.pipelineStatus }
    : undefined;

  const aiChannelForTab = editorTab === 'email' ? 'email' : 'sms';
  const tplValue = editorTab === 'email' ? draft.emailTemplateId : draft.messageTemplateId;
  const tplOptions = editorTab === 'email' ? emailTemplates : messageTemplates;

  return (
    <Modal
      open={open}
      title={initialDraft ? 'Edit campaign draft' : 'New campaign'}
      subtitle={`${plannedParts.join(', ')} planned. Saved as a preview draft, nothing is sent.`}
      widthClass="max-w-[1080px]"
      hasUnsavedChanges={dirty}
      onClose={onClose}
      footer={
        <div className="flex w-full items-center gap-4">
          <Menu
            label="Draft options"
            align="start"
            width={220}
            items={[
              { label: 'Reset to blank draft', danger: true, onSelect: () => { setDraft(createInitialDraft(reps)); setDirty(false); } },
            ]}
          />
          <span className="flex-1" />
          {step === 2 ? (
            <button type="button" className="btn btn-ghost" onClick={() => setStep(1)}>Back to setup</button>
          ) : (
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          )}
          {step === 1 ? (
            <button type="button" className="btn btn-primary" disabled={!canContinue} onClick={() => setStep(2)}>Review plan</button>
          ) : (
            <button type="button" className="btn btn-primary" disabled={!canContinue} onClick={handleSave}>Save draft preview</button>
          )}
        </div>
      }
    >
      <ol className="steps" aria-label="Campaign steps">
        {[
          { num: 1 as const, label: 'Setup and message' },
          { num: 2 as const, label: 'Preflight review' },
        ].map((item) => (
          <li key={item.num}>
            <button
              type="button"
              className="steps-item"
              aria-current={step === item.num ? 'step' : undefined}
              data-done={item.num < step || undefined}
              disabled={item.num === 2 && !canContinue}
              onClick={() => setStep(item.num)}
            >
              <span className="step-n num">{item.num < step ? <Check className="h-3.5 w-3.5" /> : item.num}</span>
              {item.label}
            </button>
          </li>
        ))}
      </ol>

      {step === 1 && (
        <div className="composer-layout">
          {/* Setup column */}
          <div className="composer-setup">
            <label className="field">
              <span className="field-label">Campaign name</span>
              <input className="input input-lg" value={draft.name} onChange={(e) => updateDraft((p) => ({ ...p, name: e.target.value }))} placeholder="Spring renewal outreach" autoFocus />
            </label>

            <div className="field">
              <span className="field-label">Channels</span>
              <div className="channel-picks">
                {([
                  { key: 'email' as const, label: 'Email', sub: 'Rep mailbox, private Bcc', Icon: Mail },
                  { key: 'messages' as const, label: 'Messages', sub: 'SMS and WhatsApp', Icon: MessageSquare },
                ]).map(({ key, label, sub, Icon }) => (
                  <label key={key} className="channel-pick" data-on={draft.channels[key] || undefined}>
                    <input type="checkbox" checked={draft.channels[key]} onChange={(e) => updateDraft((p) => ({ ...p, channels: { ...p.channels, [key]: e.target.checked } }))} />
                    <Icon />
                    <span><strong>{label}</strong><small>{sub}</small></span>
                  </label>
                ))}
              </div>
            </div>

            <label className="field">
              <span className="field-label">Run mode</span>
              <select className="select" value={a.runMode} onChange={(e) => aud({ runMode: e.target.value as 'resume' | 'new' | 'retry_failures' })}>
                <option value="resume">Resume from last position</option>
                <option value="new">Start new</option>
                <option value="retry_failures">Retry failures</option>
              </select>
            </label>

            <div className="field">
              <div className="flex items-center justify-between">
                <span className="field-label">Reps and lead sheets</span>
                <button ref={filtersBtnRef} type="button" className="link inline-flex items-center gap-1.5" aria-expanded={showFilters} onClick={() => setShowFilters((v) => !v)}>
                  <SlidersHorizontal className="h-4 w-4" />Audience filters
                  {audienceFilterCount > 0 && <span className="count-dot">{audienceFilterCount}</span>}
                </button>
              </div>
              {authorizedReps.length === 0 ? (
                <div className="empty-inline">No rep lead sheets loaded.</div>
              ) : (
                <div className="rep-sheets">
                  {authorizedReps.map((rep) => {
                    const selected = a.repIds.includes(rep.id);
                    const activeSheetId = a.sheetOverrides[rep.id] || rep.newestSheetId;
                    const resumeNum = rep.resumePositions.email?.lastLeadNumber ?? rep.resumePositions.messages?.lastLeadNumber;
                    return (
                      <div key={rep.id} className="rep-sheet" data-selected={selected || undefined}>
                        <label className="check-row min-w-0 flex-1">
                          <input type="checkbox" checked={selected} onChange={() => toggleRep(rep.id)} />
                          <span className="truncate">{rep.fullName}</span>
                          {resumeNum && <span className="num muted text-ui-small">from {resumeNum}</span>}
                        </label>
                        {selected && (
                          <select className="select select-sm num" aria-label={`Lead sheet for ${rep.fullName}`} value={activeSheetId} onChange={(e) => aud({ sheetOverrides: { ...a.sheetOverrides, [rep.id]: e.target.value } })}>
                            {rep.availableSheets.map((s) => <option key={s.id} value={s.id}>{s.name}, {s.leadCount}</option>)}
                          </select>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <Popover open={showFilters} onClose={() => setShowFilters(false)} anchor={filtersBtnRef} align="end" className="filter-pop filter-pop-wide" label="Audience filters">
              <div className="pop-head">
                <span className="pop-title">Audience filters</span>
                {presets.length > 0 && (
                  <Menu
                    label="Apply preset"
                    width={240}
                    trigger={({ ref, open: o, toggle }) => (
                      <button ref={ref as React.Ref<HTMLButtonElement>} type="button" className="link inline-flex items-center gap-1" aria-expanded={o} onClick={toggle}>
                        Presets<ChevronDown className="h-4 w-4" />
                      </button>
                    )}
                    items={presets.map((preset) => ({ label: preset.name, onSelect: () => aud({ ...preset.criteria }) }))}
                  />
                )}
              </div>
              <div className="pop-section">
                <div className="pop-grid">
                  <div className="field">
                    <span className="field-label">Lead number</span>
                    <div className="range-pair">
                      <input className="input num" type="number" aria-label="Lead number from" value={a.leadNumMin} onChange={(e) => aud({ leadNumMin: e.target.value })} placeholder="From" />
                      <span className="range-to">to</span>
                      <input className="input num" type="number" aria-label="Lead number to" value={a.leadNumMax} onChange={(e) => aud({ leadNumMax: e.target.value })} placeholder="To" />
                    </div>
                  </div>
                  <div className="form-grid">
                    <label className="field"><span className="field-label">Approval at least</span><input className="input num" type="number" value={a.approvalMin} onChange={(e) => aud({ approvalMin: e.target.value })} placeholder="$" /></label>
                    <label className="field"><span className="field-label">Revenue at least</span><input className="input num" type="number" value={a.revenueMin} onChange={(e) => aud({ revenueMin: e.target.value })} placeholder="$" /></label>
                  </div>
                </div>
              </div>
              <div className="pop-section form-grid form-grid-3">
                <label className="field">
                  <span className="field-label">Attempted</span>
                  <select className="select" value={a.attemptedFilter} onChange={(e) => aud({ attemptedFilter: e.target.value as 'all' | 'attempted' | 'not_attempted' })}>
                    <option value="all">Any</option><option value="not_attempted">Not attempted</option><option value="attempted">Attempted</option>
                  </select>
                </label>
                <label className="field">
                  <span className="field-label">Replies</span>
                  <select className="select" value={a.replyState} onChange={(e) => aud({ replyState: e.target.value as 'all' | 'replied' | 'no_reply' })}>
                    <option value="all">Any</option><option value="no_reply">No reply</option><option value="replied">Replied</option>
                  </select>
                </label>
                <label className="field">
                  <span className="field-label">Prior campaigns</span>
                  <select className="select" value={a.priorCampaignFilter} onChange={(e) => aud({ priorCampaignFilter: e.target.value as 'all' | 'exclude_prior' | 'only_prior' })}>
                    <option value="all">Any</option><option value="exclude_prior">Exclude prior</option><option value="only_prior">Prior only</option>
                  </select>
                </label>
              </div>
              <div className="pop-section">
                <div className="section-label">Pipeline status</div>
                <div className="check-grid">
                  {PIPELINE_STATUS_OPTIONS.map((st) => {
                    const checked = a.pipelineStatuses.includes(st);
                    return (
                      <label key={st} className="check-row">
                        <input type="checkbox" checked={checked} onChange={() => aud({ pipelineStatuses: checked ? a.pipelineStatuses.filter((x) => x !== st) : [...a.pipelineStatuses, st] })} />
                        <span>{st}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="pop-section check-grid">
                <label className="check-row"><input type="checkbox" checked={a.favoritesOnly} onChange={(e) => aud({ favoritesOnly: e.target.checked })} /><span>Favorites only</span></label>
                <label className="check-row"><input type="checkbox" checked={a.bankQualifiedOnly} onChange={(e) => aud({ bankQualifiedOnly: e.target.checked })} /><span>Bank qualified</span></label>
                <label className="check-row"><input type="checkbox" checked={a.hasFollowUpOnly} onChange={(e) => aud({ hasFollowUpOnly: e.target.checked })} /><span>Has follow-up</span></label>
              </div>
            </Popover>
          </div>

          {/* Message column */}
          <div className="composer-message">
            {!hasValidChannel ? (
              <div className="empty h-full"><strong>Choose a channel</strong><span>Turn on Email or Messages to write the outreach.</span></div>
            ) : (
              <>
                <div className="message-bar">
                  <Tabs
                    label="Message channel"
                    value={editorTab}
                    onChange={(id) => { setEditorTab(id as 'email' | 'messages'); setAiPopoverChannel(null); }}
                    items={[
                      ...(draft.channels.email ? [{ id: 'email', label: 'Email' }] : []),
                      ...(draft.channels.messages ? [{ id: 'messages', label: 'SMS and WhatsApp' }] : []),
                    ]}
                  />
                  <span className="flex-1" />
                  <select className="select select-sm" aria-label="Template" value={tplValue} onChange={(e) => (editorTab === 'email' ? applyEmailTemplate(e.target.value) : applyMessageTemplate(e.target.value))}>
                    <option value="">No template</option>
                    {tplOptions.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                  <VariablePicker onInsert={insertVariable} />
                  {settings.aiAssistantEnabled && <div className="relative">
                    <button type="button" className="icon-btn" aria-pressed={aiPopoverChannel === aiChannelForTab} aria-label="AI assist" title="AI assist" onClick={() => setAiPopoverChannel((c) => (c === aiChannelForTab ? null : aiChannelForTab))}>
                      <Sparkles />
                    </button>
                    {aiPopoverChannel === 'email' && editorTab === 'email' && (
                      <AiComposePopover
                        channel="email"
                        hasThreadContext={false}
                        hasExistingText={draft.emailBody.trim().length > 0}
                        currentText={draft.emailBody}
                        currentSubject={draft.emailSubject}
                        leadSummary={leadSummary}
                        align="right"
                        onAccept={({ bodyText, subject, mode }) => {
                          updateDraft((p) => ({ ...p, emailSubject: subject ?? p.emailSubject, emailBody: mode === 'replace' ? bodyText : `${p.emailBody}\n\n${bodyText}`.trim() }));
                          setAiPopoverChannel(null);
                        }}
                        onClose={() => setAiPopoverChannel(null)}
                      />
                    )}
                    {aiPopoverChannel === 'sms' && editorTab === 'messages' && (
                      <AiComposePopover
                        channel="sms"
                        hasThreadContext={false}
                        hasExistingText={draft.messageBody.trim().length > 0}
                        currentText={draft.messageBody}
                        leadSummary={leadSummary}
                        align="right"
                        onAccept={({ bodyText, mode }) => {
                          updateDraft((p) => ({ ...p, messageBody: mode === 'replace' ? bodyText : `${p.messageBody}\n${bodyText}`.trim() }));
                          setAiPopoverChannel(null);
                        }}
                        onClose={() => setAiPopoverChannel(null)}
                      />
                    )}
                  </div>}
                  {activePreviewLead && (
                    <button type="button" className="icon-btn" aria-pressed={showPreview} aria-label={showPreview ? 'Hide preview' : 'Preview with a lead'} title={showPreview ? 'Hide preview' : 'Preview with a lead'} onClick={() => setShowPreview((v) => !v)}>
                      {showPreview ? <EyeOff /> : <Eye />}
                    </button>
                  )}
                </div>

                {showPreview && activePreviewLead ? (
                  <div className="message-preview">
                    <label className="field">
                      <span className="field-label">Previewing as</span>
                      <select className="select" value={activePreviewLead.id} onChange={(e) => setPreviewLeadId(e.target.value)}>
                        {(eligibleLeads.length > 0 ? eligibleLeads : audienceLeads).map((l) => <option key={l.id} value={l.id}>{l.leadNumber}, {l.company}</option>)}
                      </select>
                    </label>
                    {editorTab === 'email' ? (
                      <article className="letter">
                        <div className="letter-subject">{emailSubjectPreview.rendered}</div>
                        <div className="letter-body">{emailBodyPreview.rendered}</div>
                      </article>
                    ) : (
                      <div className="bubbles">
                        <div className="bubble" data-channel="sms"><span className="bubble-tag">SMS</span>{messageBodyPreview.rendered}</div>

                      </div>
                    )}
                  </div>
                ) : editorTab === 'email' && draft.channels.email ? (
                  <div className="message-editor">
                    <input className="message-subject" value={draft.emailSubject} onChange={(e) => updateDraft((p) => ({ ...p, emailSubject: e.target.value }))} placeholder="Subject" aria-label="Email subject" />
                    <textarea ref={templateBodyRef} className="message-body" value={draft.emailBody} onChange={(e) => updateDraft((p) => ({ ...p, emailBody: e.target.value }))} placeholder="Write the email" aria-label="Email body" />
                  </div>
                ) : (
                  <div className="message-editor">
                    <textarea ref={templateBodyRef} className="message-body" value={draft.messageBody} onChange={(e) => updateDraft((p) => ({ ...p, messageBody: e.target.value, useSeparateWhatsappVariant: false, whatsappBody:e.target.value }))} placeholder="Write the SMS and WhatsApp message" aria-label="Message body" />
                    <div className="message-foot">
                      <span className="num muted text-ui-small">{smsStats.chars} characters, {smsStats.segments} {smsStats.segments === 1 ? 'segment' : 'segments'}, {smsStats.encoding}</span>
                    </div>
                  </div>
                )}

                {contentWarnings.length > 0 && (
                  <div className="callout" data-tone="warning">
                    <AlertTriangle />
                    <ul>{contentWarnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="preflight">
          <div className="figure-row figure-row-5">
            {[
              { label: 'Leads', value: evaluation.uniqueEligibleLeads },
              { label: 'Emails', value: evaluation.plannedEmailMessages },
              { label: 'SMS', value: evaluation.plannedSmsDeliveries },
              { label: 'WhatsApp', value: evaluation.plannedWhatsappDeliveries },
              { label: 'Excluded', value: evaluation.excludedLeads, tone: evaluation.excludedLeads > 0 ? 'warning' : undefined },
            ].map((f) => (
              <div key={f.label} className="figure" data-tone={f.tone}>
                <span className="figure-label">{f.label}</span>
                <span className="figure-value display-num">{f.value}</span>
              </div>
            ))}
          </div>

          <section>
            <div className="section-label">By rep</div>
            <div className="ledger-wrap">
              <table className="ledger">
                <thead>
                  <tr><th>Rep</th><th>Sheet</th><th>Sender</th><th className="text-right">Leads</th><th className="text-right">Email</th><th className="text-right">SMS</th><th className="text-right">WhatsApp</th></tr>
                </thead>
                <tbody>
                  {evaluation.byRep.map((item) => (
                    <tr key={item.rep.id}>
                      <td className="strong">{item.rep.fullName}</td>
                      <td className="num">{item.sheetName}</td>
                      <td className="muted">{item.senderEmail}</td>
                      <td className="num text-right">{item.eligibleLeads}</td>
                      <td className="num text-right">{item.emailMessages}</td>
                      <td className="num text-right">{item.smsCount}</td>
                      <td className="num text-right">{item.whatsappCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {draft.channels.email && (
            <section>
              <div className="section-label flex items-center gap-3">
                Email privacy, one To with private Bcc and no Cc
                {evaluation.primaryReviewNeededCount >= 1 && (
                  <span className="status" data-tone="warning">{evaluation.primaryReviewNeededCount} missing primary email</span>
                )}
              </div>
              <div className="ledger-wrap">
                <table className="ledger">
                  <thead>
                    <tr>
                      <th>Company</th>
                      <th>Primary To</th>
                      <th className="text-right">Bcc</th>
                      <th className="text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {evaluation.rows.filter((r) => r.emailGroup).slice(0, 10).map((r) => {
                      const g = r.emailGroup!;
                      return (
                        <tr key={r.lead.id}>
                          <td className="strong">{r.lead.company}</td>
                          <td>{g.primaryTo || <span className="text-[var(--crimson-600)]">Missing primary</span>}</td>
                          <td className="num muted text-right">{g.bcc.length >= 1 ? `${g.bcc.length} Bcc` : ''}</td>
                          <td className="text-right">
                            {r.emailEligible ? (
                              <span className="status" data-tone="success">Ready</span>
                            ) : (
                              <span className="muted">{r.emailBlockedReason || r.exclusionReasons[0]}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {evaluation.exclusionBreakdown.length > 0 && (
            <section>
              <div className="section-label">Exclusions</div>
              <div className="exclusion-list">
                {evaluation.exclusionBreakdown.map((ex) => (
                  <span key={ex.reason}><span className="num strong">{ex.count}</span> {ex.reason}</span>
                ))}
              </div>
            </section>
          )}

          <p className="quiet-note">Preview only. Live sending and tracking require backend integration.</p>
        </div>
      )}
    </Modal>
  );
}
