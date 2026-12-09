import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import type {
  CampaignColumnKey,
  CampaignGridPrefs,
  CampaignProtectionConfig,
  CampaignRep,
  CampaignSendingConfig,
  CampaignSummary,
  CampaignTemplate,
  MessageDeviceRouting,
} from '../../types/campaign';
import { Modal } from '../../components/Modal';
import { Segmented } from '../../ui';

export type SecondaryModalMode = 'settings' | 'templates';
export type SettingsSubTab = 'sending' | 'protection' | 'columns';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const COLUMN_LABELS: Array<{ key: CampaignColumnKey; label: string; required?: boolean }> = [
  { key: 'company', label: 'Company', required: true },
  { key: 'channel', label: 'Channel', required: true },
  { key: 'recipients', label: 'Recipient', required: true },
  { key: 'repSheet', label: 'Rep and sheet' },
  { key: 'status', label: 'Status', required: true },
  { key: 'time', label: 'Time' },
  { key: 'sender', label: 'Sender' },
  { key: 'templateMode', label: 'Template' },
  { key: 'leadNumber', label: 'Lead number' },
  { key: 'campaign', label: 'Campaign' },
  { key: 'attempts', label: 'Attempts' },
  { key: 'nextScheduled', label: 'Next send' },
  { key: 'errorReason', label: 'Reason' },
];

interface CampaignSecondaryModalProps {
  open: boolean;
  mode: SecondaryModalMode;
  initialTab?: SettingsSubTab;
  reps: CampaignRep[];
  activeCampaign: CampaignSummary | null;
  templates: CampaignTemplate[];
  sendingConfig: CampaignSendingConfig;
  protectionConfig: CampaignProtectionConfig;
  gridPrefs: CampaignGridPrefs;
  onAddTemplate: (tpl: CampaignTemplate) => void;
  onUpdateSending: (next: CampaignSendingConfig) => void;
  onUpdateProtection: (next: CampaignProtectionConfig) => void;
  onUpdateGridPrefs: (next: CampaignGridPrefs) => void;
  onClose: () => void;
}

export function CampaignSecondaryModal({
  open,
  mode,
  initialTab = 'sending',
  reps,
  activeCampaign,
  templates,
  sendingConfig,
  protectionConfig,
  gridPrefs,
  onAddTemplate,
  onUpdateSending,
  onUpdateProtection,
  onUpdateGridPrefs,
  onClose,
}: CampaignSecondaryModalProps) {
  type Section = SettingsSubTab | 'templates';
  const [settingsTab, setSettingsTab] = useState<Section>(mode === 'templates' ? 'templates' : initialTab);
  const [tplChannelTab, setTplChannelTab] = useState<'email' | 'messages'>('email');
  const [newTplOpen, setNewTplOpen] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplSubject, setTplSubject] = useState('');
  const [tplBody, setTplBody] = useState('');
  const [selectedRepOverrideId, setSelectedRepOverrideId] = useState<string>(reps[0]?.id ?? '');

  useEffect(() => {
    if (open) {
      setSettingsTab(mode === 'templates' ? 'templates' : initialTab);
      setNewTplOpen(false);
    }
  }, [open, initialTab, mode]);

  const filteredTemplates = templates.filter((t) =>
    tplChannelTab === 'email'
      ? t.channels.includes('email')
      : t.channels.includes('sms') || t.channels.includes('whatsapp')
  );

  const handleCreateTemplate = () => {
    if (!tplName.trim() || !tplBody.trim()) return;
    onAddTemplate({
      id: `tpl-local-${Date.now()}`,
      name: tplName.trim(),
      status: 'draft',
      channels: tplChannelTab === 'email' ? ['email'] : ['sms', 'whatsapp'],
      whatsappApproved: false,
      subject: tplChannelTab === 'email' ? tplSubject.trim() || 'Follow-up' : undefined,
      emailBody: tplChannelTab === 'email' ? tplBody.trim() : undefined,
      messageBody: tplChannelTab === 'messages' ? tplBody.trim() : undefined,
      updatedAt: 'Local draft',
      author: 'Local',
    });
    setTplName('');
    setTplSubject('');
    setTplBody('');
    setNewTplOpen(false);
  };

  const toggleWeekday = (day: string) => {
    const exists = sendingConfig.allowedWeekdays.includes(day);
    onUpdateSending({
      ...sendingConfig,
      allowedWeekdays: exists
        ? sendingConfig.allowedWeekdays.filter((d) => d !== day)
        : [...sendingConfig.allowedWeekdays, day],
    });
  };

  const toggleColumn = (key: CampaignColumnKey) => {
    const exists = gridPrefs.visibleColumns.includes(key);
    onUpdateGridPrefs({
      ...gridPrefs,
      visibleColumns: exists
        ? gridPrefs.visibleColumns.filter((c) => c !== key)
        : [...gridPrefs.visibleColumns, key],
    });
  };

  const activeRepOverride = selectedRepOverrideId
    ? sendingConfig.repOverrides[selectedRepOverrideId] ?? {}
    : {};

  const updateRepOverride = (patch: Partial<typeof activeRepOverride>) => {
    if (!selectedRepOverrideId) return;
    onUpdateSending({
      ...sendingConfig,
      repOverrides: {
        ...sendingConfig.repOverrides,
        [selectedRepOverrideId]: {
          ...activeRepOverride,
          ...patch,
        },
      },
    });
  };

  const set = (patch: Partial<CampaignSendingConfig>) => onUpdateSending({ ...sendingConfig, ...patch });
  const num = (label: string, value: number, key: keyof CampaignSendingConfig, suffix?: string) => (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="input-affix">
        <input className="input num" type="number" min={0} value={value} onChange={(e) => set({ [key]: Number(e.target.value) || 0 } as Partial<CampaignSendingConfig>)} />
        {suffix && <span className="affix">{suffix}</span>}
      </span>
    </label>
  );

  const NAV: Array<{ id: Section; label: string; hint: string }> = [
    { id: 'sending', label: 'Sending and routing', hint: 'Mailboxes, devices, limits, window' },
    { id: 'protection', label: 'Recipient protection', hint: 'Consent, suppression, AI' },
    { id: 'templates', label: 'Templates', hint: `${templates.length} saved` },
    { id: 'columns', label: 'Results columns', hint: `${gridPrefs.visibleColumns.length} shown` },
  ];

  const PROTECTION_TOGGLES: Array<{ key: keyof CampaignProtectionConfig; label: string; hint?: string }> = [
    { key: 'enforceConsentAndOptOut', label: 'Enforce SMS and WhatsApp consent' },
    { key: 'excludeIgnoreAndDne', label: 'Exclude Ignore and Do Not Engage leads' },
    { key: 'enforceDncSuppression', label: 'Enforce DNC suppression' },
    { key: 'dedupePriorSuccessfulSends', label: 'Skip leads already reached' },
    { key: 'enableOpenTracking', label: 'Track email opens' },
    { key: 'requireOptOutFooter', label: 'Include opt-out wording' },
    { key: 'warmupDailyRamp', label: 'Warm-up daily ramp', hint: 'Requires backend' },
    { key: 'pauseOnProviderError', label: 'Pause on provider error' },
  ];

  return (
    <Modal
      open={open}
      title="Campaign settings"
      subtitle="Applies to new drafts and previews. Nothing is sent from this window."
      widthClass="max-w-[980px]"
      onClose={onClose}
      footer={<button type="button" className="btn btn-primary" onClick={onClose}>Done</button>}
    >
      <div className="split-modal">
        <nav className="split-nav" aria-label="Campaign setting sections">
          {NAV.map((n) => (
            <button key={n.id} type="button" className="split-nav-item split-nav-rich" aria-current={settingsTab === n.id ? 'page' : undefined} onClick={() => setSettingsTab(n.id)}>
              <span className="flex-1 truncate">{n.label}</span>
              <span className="split-nav-hint">{n.hint}</span>
            </button>
          ))}
        </nav>

        <div className="split-pane scroll">
          {settingsTab === 'sending' && (
            <>
              <div className="pane-head"><h3 className="pane-title">Sending and routing</h3></div>

              <div className="pane-section">
                <div className="section-label">Channels and identity</div>
                <div className="check-grid">
                  <label className="check-row"><input type="checkbox" checked={sendingConfig.smsSubchannelEnabled} onChange={(e) => set({ smsSubchannelEnabled: e.target.checked })} /><span>SMS active</span></label>
                  <label className="check-row"><input type="checkbox" checked={sendingConfig.whatsappSubchannelEnabled} onChange={(e) => set({ whatsappSubchannelEnabled: e.target.checked })} /><span>WhatsApp active</span></label>
                  <label className="check-row"><input type="checkbox" checked={sendingConfig.useAssignedRepMailbox} onChange={(e) => set({ useAssignedRepMailbox: e.target.checked })} /><span>Send from assigned rep mailbox</span></label>
                </div>
                <div className="form-grid form-grid-3">
                  <label className="field">
                    <span className="field-label">Device routing</span>
                    <select className="select" value={sendingConfig.deviceRouting} onChange={(e) => set({ deviceRouting: e.target.value as MessageDeviceRouting })}>
                      <option value="least_used">Least used</option>
                      <option value="round_robin">Round robin</option>
                      <option value="primary_fallback">Primary with fallback</option>
                      <option value="fixed_phone">Fixed phone</option>
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">Fixed device</span>
                    <input className="input" value={sendingConfig.fixedDeviceName} onChange={(e) => set({ fixedDeviceName: e.target.value })} placeholder="Optional" />
                  </label>
                  <label className="field">
                    <span className="field-label">Reply-to</span>
                    <input className="input" type="email" value={sendingConfig.replyToOverride} onChange={(e) => set({ replyToOverride: e.target.value })} placeholder="Optional" />
                  </label>
                </div>
              </div>

              <div className="pane-section">
                <div className="section-label">Limits and pacing</div>
                <div className="form-grid form-grid-4">
                  {num('Daily per rep', sendingConfig.dailyPerRepLimit, 'dailyPerRepLimit')}
                  {num('Daily per mailbox', sendingConfig.dailyPerMailboxLimit, 'dailyPerMailboxLimit')}
                  {num('Hourly cap', sendingConfig.hourlyCap, 'hourlyCap')}
                  <div className="field">
                    <span className="field-label">Pacing, seconds</span>
                    <div className="range-pair">
                      <input className="input num" type="number" aria-label="Minimum pacing seconds" value={sendingConfig.pacingMinSec} onChange={(e) => set({ pacingMinSec: Number(e.target.value) || 0 })} />
                      <span className="range-to">to</span>
                      <input className="input num" type="number" aria-label="Maximum pacing seconds" value={sendingConfig.pacingMaxSec} onChange={(e) => set({ pacingMaxSec: Number(e.target.value) || 0 })} />
                    </div>
                  </div>
                </div>
              </div>

              <div className="pane-section">
                <div className="section-label">Send window</div>
                <div className="weekday-row" role="group" aria-label="Allowed weekdays">
                  {WEEKDAYS.map((day) => (
                    <button key={day} type="button" className="weekday" aria-pressed={sendingConfig.allowedWeekdays.includes(day)} onClick={() => toggleWeekday(day)}>
                      {day}
                    </button>
                  ))}
                </div>
                <div className="form-grid form-grid-3">
                  <label className="field"><span className="field-label">From</span><input className="input num" type="time" value={sendingConfig.windowStart} onChange={(e) => set({ windowStart: e.target.value })} /></label>
                  <label className="field"><span className="field-label">Until</span><input className="input num" type="time" value={sendingConfig.windowEnd} onChange={(e) => set({ windowEnd: e.target.value })} /></label>
                  <label className="field">
                    <span className="field-label">Time zone</span>
                    <select className="select" value={sendingConfig.timeZone} onChange={(e) => set({ timeZone: e.target.value })}>
                      <option value="America/New_York">Eastern (ET)</option>
                      <option value="America/Chicago">Central (CT)</option>
                      <option value="America/Denver">Mountain (MT)</option>
                      <option value="America/Los_Angeles">Pacific (PT)</option>
                    </select>
                  </label>
                </div>
                <div className="form-grid form-grid-3">
                  <label className="field">
                    <span className="field-label">Draft schedule</span>
                    <select className="select" value={sendingConfig.scheduleMode} onChange={(e) => set({ scheduleMode: e.target.value as CampaignSendingConfig['scheduleMode'] })}>
                      <option value="now">When launched</option>
                      <option value="scheduled">Choose date and time</option>
                    </select>
                  </label>
                  {sendingConfig.scheduleMode !== 'now' && (
                    <label className="field col-span-2">
                      <span className="field-label">Date and time</span>
                      <input className="input num" type="datetime-local" value={sendingConfig.scheduledAt} onChange={(e) => set({ scheduledAt: e.target.value })} />
                    </label>
                  )}
                </div>
                <p className="section-hint">Saved for review in the selected time zone. Nothing is scheduled or sent offline.</p>
              </div>

              {reps.length > 0 && (
                <div className="pane-section">
                  <div className="section-label">Per-rep override</div>
                  <div className="form-grid form-grid-4">
                    <label className="field">
                      <span className="field-label">Rep</span>
                      <select className="select" value={selectedRepOverrideId} onChange={(e) => setSelectedRepOverrideId(e.target.value)}>
                        {reps.map((r) => <option key={r.id} value={r.id}>{r.fullName}</option>)}
                      </select>
                    </label>
                    <label className="field">
                      <span className="field-label">Mailbox</span>
                      <input className="input" type="email" value={activeRepOverride.mailboxEmail ?? ''} onChange={(e) => updateRepOverride({ mailboxEmail: e.target.value })} placeholder="Use default" />
                    </label>
                    <label className="field">
                      <span className="field-label">Daily email cap</span>
                      <input className="input num" type="number" value={activeRepOverride.dailyEmailLimit ?? ''} onChange={(e) => updateRepOverride({ dailyEmailLimit: e.target.value ? Number(e.target.value) : undefined })} placeholder="Default" />
                    </label>
                    <label className="field">
                      <span className="field-label">Daily message cap</span>
                      <input className="input num" type="number" value={activeRepOverride.dailyMessageLimit ?? ''} onChange={(e) => updateRepOverride({ dailyMessageLimit: e.target.value ? Number(e.target.value) : undefined })} placeholder="Default" />
                    </label>
                  </div>
                </div>
              )}

              {activeCampaign?.recoveryCheckpoint && (
                <div className="callout" data-tone="info">
                  <div>
                    <strong className="num">Checkpoint at lead {activeCampaign.recoveryCheckpoint.lastCompletedLeadNumber}</strong>
                    <div className="num">
                      {activeCampaign.recoveryCheckpoint.remainingQueueCount} remaining, {activeCampaign.recoveryCheckpoint.retryableFailuresCount} retryable. Live recovery requires backend.
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {settingsTab === 'protection' && (
            <>
              <div className="pane-head"><h3 className="pane-title">Recipient protection</h3></div>
              <div className="pane-section">
                <div className="check-grid">
                  {PROTECTION_TOGGLES.map((item) => (
                    <label key={item.key} className="check-row">
                      <input type="checkbox" checked={Boolean(protectionConfig[item.key])} onChange={(e) => onUpdateProtection({ ...protectionConfig, [item.key]: e.target.checked })} />
                      <span>{item.label}{item.hint && <span className="muted text-ui-small">, {item.hint.toLowerCase()}</span>}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="pane-section">
                <div className="section-label">Automatic pause thresholds</div>
                <div className="form-grid form-grid-3">
                  <label className="field">
                    <span className="field-label">Bounce rate</span>
                    <span className="input-affix"><input className="input num" type="number" step="0.5" value={protectionConfig.maxBouncePct} onChange={(e) => onUpdateProtection({ ...protectionConfig, maxBouncePct: Number(e.target.value) || 0 })} /><span className="affix">%</span></span>
                  </label>
                  <label className="field">
                    <span className="field-label">Complaint rate</span>
                    <span className="input-affix"><input className="input num" type="number" step="0.1" value={protectionConfig.maxComplaintPct} onChange={(e) => onUpdateProtection({ ...protectionConfig, maxComplaintPct: Number(e.target.value) || 0 })} /><span className="affix">%</span></span>
                  </label>
                </div>
              </div>
              <div className="pane-section">
                <div className="section-label">AI personalization</div>
                <div className="check-grid">
                  <label className="check-row"><input type="checkbox" checked={protectionConfig.aiEmailPersonalization} onChange={(e) => onUpdateProtection({ ...protectionConfig, aiEmailPersonalization: e.target.checked })} /><span>Personalize emails</span></label>
                  <label className="check-row"><input type="checkbox" checked={protectionConfig.aiMessagesPersonalization} onChange={(e) => onUpdateProtection({ ...protectionConfig, aiMessagesPersonalization: e.target.checked })} /><span>Personalize messages</span></label>
                </div>
                <div className="form-grid form-grid-3">
                  <label className="field">
                    <span className="field-label">Provider</span>
                    <select className="select" value={protectionConfig.aiProvider} onChange={(e) => onUpdateProtection({ ...protectionConfig, aiProvider: e.target.value as 'none' | 'gemini' | 'groq' })}>
                      <option value="none">None</option>
                      <option value="gemini">Gemini, server side</option>
                      <option value="groq">Groq, server side</option>
                    </select>
                  </label>
                </div>
                <p className="section-hint">Providers run on the server only. No API keys are stored in the browser.</p>
              </div>
            </>
          )}

          {settingsTab === 'templates' && (
            <>
              <div className="pane-head">
                <h3 className="pane-title">Templates</h3>
                <Segmented
                  label="Template channel"
                  value={tplChannelTab}
                  onChange={(id) => { setTplChannelTab(id as 'email' | 'messages'); setNewTplOpen(false); }}
                  items={[{ id: 'email', label: 'Email' }, { id: 'messages', label: 'Messages' }]}
                />
                <span className="flex-1" />
                {!newTplOpen && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setNewTplOpen(true)}>
                    <Plus className="h-4 w-4" />New template
                  </button>
                )}
              </div>

              {newTplOpen && (
                <div className="template-editor">
                  <label className="field">
                    <span className="field-label">Name</span>
                    <input className="input" value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="Template name" autoFocus />
                  </label>
                  {tplChannelTab === 'email' && (
                    <label className="field">
                      <span className="field-label">Subject</span>
                      <input className="input" value={tplSubject} onChange={(e) => setTplSubject(e.target.value)} placeholder="Follow-up" />
                    </label>
                  )}
                  <label className="field">
                    <span className="field-label">{tplChannelTab === 'email' ? 'Email body' : 'Message body'}</span>
                    <textarea className="textarea" rows={12} value={tplBody} onChange={(e) => setTplBody(e.target.value)} />
                  </label>
                  <div className="flex items-center justify-end gap-4">
                    <button type="button" className="link link-muted" onClick={() => setNewTplOpen(false)}>Cancel</button>
                    <button type="button" className="btn btn-primary btn-sm" disabled={!tplName.trim() || !tplBody.trim()} onClick={handleCreateTemplate}>Save draft template</button>
                  </div>
                </div>
              )}

              {filteredTemplates.length === 0 ? (
                <div className="empty-inline">No {tplChannelTab === 'email' ? 'email' : 'message'} templates saved yet.</div>
              ) : (
                <div className="template-list">
                  {filteredTemplates.map((tpl) => (
                    <article key={tpl.id} className="template-item">
                      <header>
                        <strong className="truncate">{tpl.name}</strong>
                        <span className="status" data-tone={tpl.status === 'approved' ? 'success' : 'neutral'}>
                          {String(tpl.status).replace(/^./, (c) => c.toUpperCase())}
                          {tpl.whatsappApproved ? ', WhatsApp approved' : ''}
                        </span>
                      </header>
                      {tplChannelTab === 'email' && tpl.subject && <div className="template-subject">{tpl.subject}</div>}
                      <p>{tplChannelTab === 'email' ? tpl.emailBody : tpl.messageBody || tpl.whatsappBody}</p>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}

          {settingsTab === 'columns' && (
            <>
              <div className="pane-head"><h3 className="pane-title">Results columns</h3></div>
              <div className="pane-section">
                <label className="check-row"><input type="checkbox" checked={gridPrefs.compactDensity} onChange={(e) => onUpdateGridPrefs({ ...gridPrefs, compactDensity: e.target.checked })} /><span>Compact rows</span></label>
              </div>
              <div className="pane-section">
                <div className="section-label">Always shown</div>
                <div className="fixed-cols">{COLUMN_LABELS.filter((c) => c.required).map((c) => c.label).join(', ')}</div>
              </div>
              <div className="pane-section">
                <div className="section-label">Optional</div>
                <div className="check-grid">
                  {COLUMN_LABELS.filter((c) => !c.required).map((col) => (
                    <label key={col.key} className="check-row">
                      <input type="checkbox" checked={gridPrefs.visibleColumns.includes(col.key)} onChange={() => toggleColumn(col.key)} />
                      <span>{col.label}</span>
                    </label>
                  ))}
                </div>
                {gridPrefs.columnWidths && Object.keys(gridPrefs.columnWidths).length > 0 && (
                  <button type="button" className="link mt-4" onClick={() => onUpdateGridPrefs({ ...gridPrefs, columnWidths: {} })}>Reset column widths</button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
