import { storageKey, ownsStorageKey } from '../services/storage';
import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Keyboard,
  Mail,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Upload,
  Volume2,
} from 'lucide-react';
import { EMAIL_TEMPLATES, useCrm } from '../app/store';
import { plainTextToHtml } from '../utils/emailUtils';
import { playDtmf } from '../services/dtmf';
import { AdvancedWorkspaceSettings } from './AdvancedWorkspaceSettings';
import { playAlertTone } from '../services/alertSounds';
import { CustomVariables } from './VariablePicker';
import { Modal } from './Modal';
import { Segmented } from '../ui';

const PANELS_KEY = storageKey('leads-panels');
const DEFAULT_PANEL_WIDTHS: [number, number] = [380, 400];
const BACKUP_KIND = 'studiophone-r32-clean-backup';

interface CrmBackupPayload {
  kind: typeof BACKUP_KIND;
  format: 1;
  savedAt: number;
  local: Record<string, string>;
}

const SHORTCUT_GROUPS: Array<{
  title: string;
  items: Array<{ keys: string[]; label: string }>;
}> = [
  {
    title: 'Anywhere',
    items: [
      { keys: ['Ctrl', '+'], label: 'Increase display scale' },
      { keys: ['Ctrl', '-'], label: 'Decrease display scale' },
      { keys: ['Ctrl', '0'], label: 'Reset scale to 100%' },
      { keys: ['Esc'], label: 'Close open dialog or popover' },
    ],
  },
  {
    title: 'Leads workspace',
    items: [
      { keys: ['ArrowUp', 'ArrowDown'], label: 'Previous or next lead' },
      { keys: ['/'], label: 'Focus leads search' },
      { keys: ['Enter'], label: 'Send typed message' },
      { keys: ['Shift', 'Enter'], label: 'Insert line break in message' },
      { keys: ['ArrowLeft', 'ArrowRight'], label: 'Resize panel when divider focused' },
    ],
  },
  {
    title: 'Dialer & Calls',
    items: [
      { keys: ['0-9', '*', '#'], label: 'Dial digits when input active' },
      { keys: ['Enter'], label: 'Start or end active call' },
    ],
  },
  {
    title: 'Email workspace',
    items: [
      { keys: ['Ctrl', 'Enter'], label: 'Send open email draft' },
      { keys: ['Ctrl', 'K'], label: 'Insert link while composing' },
      { keys: ['Esc'], label: 'Dismiss floating panels' },
    ],
  },
];

function readStoredPanelWidths(): [number, number] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(PANELS_KEY) ?? 'null');
    if (
      Array.isArray(parsed) &&
      parsed.length === 2 &&
      Number.isFinite(parsed[0]) &&
      Number.isFinite(parsed[1])
    ) {
      return [parsed[0], parsed[1]];
    }
  } catch {
    // ignore storage read issues
  }
  return DEFAULT_PANEL_WIDTHS;
}

function isValidBackup(raw: unknown): raw is CrmBackupPayload {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  if (obj.kind !== BACKUP_KIND || obj.format !== 1 || typeof obj.savedAt !== 'number') return false;
  if (!obj.local || typeof obj.local !== 'object' || Array.isArray(obj.local)) return false;
  return Object.entries(obj.local as Record<string, unknown>).every(
    ([k, v]) => ownsStorageKey(k) && typeof v === 'string'
  );
}

export function SettingsAndSessionModals() {
  const {
    activeModal,
    setActiveModal,
    settings,
    updateSettings,
    resetLocalSession,
    mailboxes,
    updateMailboxSettings,
    reconnectMailboxLocal,
    showToast,
  } = useCrm();

  const [editingMailboxId, setEditingMailboxId] = useState<string | null>(null);
  const [settingsSection, setSettingsSection] = useState<'display' | 'layout' | 'alerts' | 'data'>('display');
  const [panelWidths, setPanelWidths] = useState<[number, number]>(readStoredPanelWidths);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [pendingBackup, setPendingBackup] = useState<CrmBackupPayload | null>(null);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (activeModal === 'settings') {
      setPanelWidths(readStoredPanelWidths());
      setPendingBackup(null);
    }
  }, [activeModal]);

  const handlePanelSlider = (index: 0 | 1, width: number) => {
    const next:[number,number]=index===0?[width,panelWidths[1]]:[panelWidths[0],width];
    setPanelWidths(next);try{localStorage.setItem(PANELS_KEY,JSON.stringify(next));}catch{/* optional storage */}
    window.dispatchEvent(new CustomEvent('crm:panels-set', { detail: { index, width } }));
  };

  const handleResetPanels = () => {
    setPanelWidths(DEFAULT_PANEL_WIDTHS);
    try {
      window.localStorage.setItem(PANELS_KEY, JSON.stringify(DEFAULT_PANEL_WIDTHS));
    } catch {
      // ignore
    }
    window.dispatchEvent(new CustomEvent('crm:panels-reset'));
    showToast('Panel widths reset to 380px / 400px defaults');
  };

  const handleDownloadBackup = () => {
    try {
      const local: Record<string, string> = {};
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (key && ownsStorageKey(key)) {
          const val = window.localStorage.getItem(key);
          if (val !== null) local[key] = val;
        }
      }
      const payload: CrmBackupPayload = {
        kind: BACKUP_KIND,
        format: 1,
        savedAt: Date.now(),
        local,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      link.href = url;
      link.download = `crm-backup-${stamp}.json`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
      showToast(`Backup downloaded (${link.download})`);
    } catch {
      showToast('Could not create backup file');
    }
  };

  const handlePickRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!isValidBackup(parsed)) {
        showToast('Invalid CRM backup file. Nothing was changed.');
        return;
      }
      setPendingBackup(parsed);
    } catch {
      showToast('Could not read JSON backup file.');
    }
  };

  const applyPendingBackup = () => {
    if (!pendingBackup) return;
    try {
      const existingKeys: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && ownsStorageKey(k)) existingKeys.push(k);
      }
      existingKeys.forEach((k) => window.localStorage.removeItem(k));
      Object.entries(pendingBackup.local).forEach(([k, v]) => {
        window.localStorage.setItem(k, v);
      });
      setPendingBackup(null);
      window.location.reload();
    } catch {
      showToast('Restore failed because browser storage could not be updated.');
    }
  };

  const closeSettings = () => {
    setPendingBackup(null);
    setActiveModal(null);
  };

  return (
    <>
      <Modal
        open={activeModal === 'settings'}
        title="Workspace settings"
        subtitle="View scale, panel widths, alerts, shortcuts and backup"
        widthClass="max-w-[880px]"
        onClose={closeSettings}
        footer={
          <button type="button" className="btn btn-primary" onClick={closeSettings}>
            Done
          </button>
        }
      >
        <div className="split-modal">
          <nav className="split-nav" aria-label="Settings sections">
            <div className="section-label px-2 pb-1">Preferences</div>
            {(
              [
                ['display', 'Display & Spacing'],
                ['layout', 'Panel Layout'],
                ['alerts', 'Alerts & Audio'],
                ['data', 'Shortcuts & Data'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className="split-nav-item"
                aria-current={settingsSection === id ? 'page' : undefined}
                onClick={() => setSettingsSection(id)}
              >
                <span className="flex-1 truncate">{label}</span>
              </button>
            ))}
          </nav>

          <div className="scroll min-w-0 pr-1">
            <div className="settings-list">
              {settingsSection === 'display' && (
                <>
                  {/* View & Text Scale */}
                  <div className="setting-row">
                    <div>
                      <strong>Row density</strong>
                      <span>Spacing in grids and lead lists</span>
                    </div>
                    <Segmented
                      label="Row density"
                      value={settings.displayScale}
                      onChange={(v) => updateSettings({ displayScale: v as typeof settings.displayScale })}
                      items={[
                        { id: 'compact', label: 'Compact' },
                        { id: 'normal', label: 'Normal' },
                        { id: 'comfortable', label: 'Comfortable' },
                      ]}
                    />
                  </div>

                  <div className="setting-row"><div><strong>Font size</strong><span>0.5px per step (12px min)</span></div><div className="flex items-center gap-2"><button className="icon-btn" aria-label="Smaller text" onClick={()=>updateSettings({fontOffset: Math.max(-1.5,settings.fontOffset-.5),textSize:'standard'})}><Minus /></button><span className="num">{13.5+settings.fontOffset}px</span><button className="icon-btn" aria-label="Larger text" onClick={()=>updateSettings({fontOffset: Math.min(4.5,settings.fontOffset+.5),textSize:'standard'})}><Plus /></button></div></div>
                  <details className="settings-detail" open><summary>Appearance colors and spacing</summary>
                    {([['topbarColor','Topbar','#FFFFFF'],['accentColor','Accent','#2563EB'],['backgroundColor','Background','#F6F8FB'],['panelColor','Panels','#FFFFFF'],['dividerColor','Dividers','#E2E8F0']] as const).map(([key,label,initial])=><ColorSetting key={key} label={label} value={settings[key]} onChange={value=>updateSettings({[key]:value})} onReset={()=>updateSettings({[key]:initial})} />)}
                    <div className="setting-row"><div><strong>Panel gap</strong><span>{settings.panelGap}px</span></div><input aria-label="Panel gap" type="range" min={0} max={16} value={settings.panelGap} onChange={e=>updateSettings({panelGap:Number(e.target.value)})}/></div>
                    <div className="setting-row"><div><strong>Panel radius</strong><span>{settings.cornerRadius}px</span></div><input aria-label="Panel radius" type="range" min={0} max={20} value={settings.cornerRadius} onChange={e=>updateSettings({cornerRadius:Number(e.target.value)})}/></div>
                    <button className="link" onClick={()=>updateSettings({topbarColor:'#FFFFFF',accentColor:'#2563EB',backgroundColor:'#F6F8FB',panelColor:'#FFFFFF',dividerColor:'#E2E8F0',fontOffset:0,fontWeightOffset:0,leadRowHeight:84,commRowHeight:84,emailRowHeight:54,campaignRowHeight:42,buttonRadius:8,animationSpeed:100,panelGap:8,cornerRadius:12})}>Restore appearance defaults</button>
                  </details>

                  <div className="setting-row setting-row-stack">
                    <div className="flex w-full items-center justify-between gap-3">
                      <div>
                        <label htmlFor="workspace-zoom">
                          <strong>Display scale</strong>
                        </label>
                        <span>Keyboard shortcuts: Ctrl + / Ctrl - / Ctrl 0</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          className="icon-btn icon-btn-sm"
                          aria-label="Decrease scale"
                          onClick={() =>
                            updateSettings({
                              viewportScale: Math.max(75, (Number(settings.viewportScale) || 100) - 5),
                            })
                          }
                        >
                          <Minus />
                        </button>
                        <span className="num min-w-[44px] text-center font-medium text-[var(--ink-1)]">
                          {settings.viewportScale}%
                        </span>
                        <button
                          type="button"
                          className="icon-btn icon-btn-sm"
                          aria-label="Increase scale"
                          onClick={() =>
                            updateSettings({
                              viewportScale: Math.min(150, (Number(settings.viewportScale) || 100) + 5),
                            })
                          }
                        >
                          <Plus />
                        </button>
                      </div>
                    </div>
                    <input
                      id="workspace-zoom"
                      type="range"
                      className="range"
                      min={75}
                      max={150}
                      step={5}
                      value={settings.viewportScale}
                      onChange={(event) => updateSettings({ viewportScale: Number(event.target.value) })}
                    />
                    <div className="flex w-full justify-between text-ui-small muted num">
                      <span>75%</span>
                      {settings.viewportScale !== 100 && (
                        <button
                          type="button"
                          className="link"
                          onClick={() => updateSettings({ viewportScale: 100 })}
                        >
                          Reset to 100%
                        </button>
                      )}
                      <span>150%</span>
                    </div>
                  </div>
                </>
              )}

              {settingsSection === 'layout' && (
                <>
                  {/* Leads Panel Widths */}
                  <div className="setting-row setting-row-stack">
                    <div className="flex w-full items-center justify-between gap-3">
                      <div>
                        <strong>Leads workspace panel widths</strong>
                        <span>Default width is 380px for Leads and 400px for Communications</span>
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={handleResetPanels}
                      >
                        <RotateCcw />
                        Reset widths
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
                      <label className="flex flex-col gap-1.5">
                        <span className="flex items-center justify-between text-ui-small">
                          <span className="text-[var(--ink-2)]">Leads panel</span>
                          <span className="num font-medium text-[var(--ink-1)]">{panelWidths[0]} px</span>
                        </span>
                        <input
                          type="range"
                          className="range"
                          min={280}
                          max={620}
                          step={4}
                          value={panelWidths[0]}
                          onChange={(e) => handlePanelSlider(0, Number(e.target.value))}
                        />
                      </label>
                      <label className="flex flex-col gap-1.5">
                        <span className="flex items-center justify-between text-ui-small">
                          <span className="text-[var(--ink-2)]">Communications panel</span>
                          <span className="num font-medium text-[var(--ink-1)]">{panelWidths[1]} px</span>
                        </span>
                        <input
                          type="range"
                          className="range"
                          min={320}
                          max={640}
                          step={4}
                          value={panelWidths[1]}
                          onChange={(e) => handlePanelSlider(1, Number(e.target.value))}
                        />
                      </label>
                    </div>
                  </div>

                  <div className="setting-row">
                    <div><strong>AI assistant</strong><span>Off by default. Live AI service required; no automatic canned replies.</span></div>
                    <Segmented label="AI assistant" value={settings.aiAssistantEnabled ? 'on' : 'off'} onChange={(v) => updateSettings({ aiAssistantEnabled: v === 'on' })} items={[{ id: 'off', label: 'Off' }, { id: 'on', label: 'On' }]} />
                  </div>

                  <AdvancedWorkspaceSettings panelWidths={panelWidths} onLoadWidths={widths=>{setPanelWidths(widths);try{localStorage.setItem(PANELS_KEY,JSON.stringify(widths));}catch{/* storage unavailable */}window.dispatchEvent(new CustomEvent('crm:panels-load',{detail:widths}));}} />
                  <details className="settings-detail"><summary>Custom variables</summary><CustomVariables /></details>
                </>
              )}

              {settingsSection === 'alerts' && (
                <>
                  <div className="setting-row"><div><strong>Dialpad tones</strong><span>Local DTMF audio only</span></div><label><input type="checkbox" checked={settings.dtmfEnabled} onChange={e=>updateSettings({dtmfEnabled:e.target.checked})}/> Enabled</label><button className="link" onClick={()=>playDtmf('5',settings.soundVolume)}>Preview</button></div>

                  {/* Privacy & Audio Alerts */}
                  <label className="setting-row">
                    <div>
                      <strong>Block remote images by default</strong>
                      <span>Load external email images only when you choose to</span>
                    </div>
                    <input
                      type="checkbox"
                      className="switch"
                      checked={settings.blockRemoteImagesByDefault}
                      onChange={(e) => updateSettings({ blockRemoteImagesByDefault: e.target.checked })}
                    />
                  </label>

                  <label className="setting-row">
                    <div>
                      <strong>Tracked email open alerts</strong>
                      <span>Show recipient opens in the notification bell</span>
                    </div>
                    <input
                      type="checkbox"
                      className="switch"
                      checked={settings.notifications.trackedOpenAlerts}
                      onChange={(e) =>
                        updateSettings({
                          notifications: { ...settings.notifications, trackedOpenAlerts: e.target.checked },
                        })
                      }
                    />
                  </label>

                  <div className="setting-row setting-row-stack">
                    <label className="flex w-full cursor-pointer items-center justify-between gap-4">
                      <div>
                        <strong>Notification alert sounds</strong>
                        <span>Play a subtle tone for incoming messages and calls</span>
                      </div>
                      <input
                        type="checkbox"
                        className="switch"
                        checked={settings.notifications.soundAlerts}
                        onChange={(e) => {
                          const nextOn = e.target.checked;
                          updateSettings({
                            notifications: { ...settings.notifications, soundAlerts: nextOn },
                          });
                          if (nextOn) playAlertTone('email', settings.soundVolume ?? 65);
                        }}
                      />
                    </label>
                    <div className="flex items-center gap-3 pt-1">
                      <Volume2 className="h-4 w-4 shrink-0 text-[var(--ink-3)]" />
                      <input
                        type="range"
                        className="range"
                        min={0}
                        max={100}
                        step={5}
                        aria-label="Alert volume"
                        value={settings.soundVolume ?? 65}
                        onChange={(e) => updateSettings({ soundVolume: Number(e.target.value) })}
                        onMouseUp={() => playAlertTone('email', settings.soundVolume ?? 65)}
                      />
                      <span className="num min-w-[40px] text-right text-ui-small text-[var(--ink-2)]">
                        {settings.soundVolume ?? 65}%
                      </span>
                    </div>
                  </div>
                </>
              )}

              {settingsSection === 'data' && (
                <>
                  {/* Keyboard Shortcuts */}
                  <div className="setting-row setting-row-stack">
                    <div className="flex w-full items-center justify-between gap-3">
                      <div>
                        <strong>Keyboard shortcuts</strong>
                        <span>Quick navigation and composer commands</span>
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        aria-expanded={showShortcuts}
                        onClick={() => setShowShortcuts((v) => !v)}
                      >
                        <Keyboard />
                        {showShortcuts ? 'Hide shortcuts' : 'Show shortcuts'}
                      </button>
                    </div>
                    {showShortcuts && (
                      <div className="mt-1 grid grid-cols-1 gap-4 rounded-[9px] bg-[var(--sheet-quiet)] p-3.5 sm:grid-cols-2">
                        {SHORTCUT_GROUPS.map((group) => (
                          <div key={group.title}>
                            <div className="mb-2 text-[length:calc(12px_+_var(--type-adjust))] font-medium uppercase tracking-wider text-[var(--ink-3)]">
                              {group.title}
                            </div>
                            <dl className="flex flex-col gap-2">
                              {group.items.map((item) => (
                                <div
                                  key={item.label}
                                  className="flex items-center justify-between gap-2 text-[length:calc(12.5px_+_var(--type-adjust))]"
                                >
                                  <dd className="text-[var(--ink-2)]">{item.label}</dd>
                                  <dt className="flex shrink-0 items-center gap-1">
                                    {item.keys.map((k, idx) => (
                                      <React.Fragment key={k}>
                                        {idx > 0 && <span className="text-[var(--ink-4)]">+</span>}
                                        <kbd className="kbd">{k}</kbd>
                                      </React.Fragment>
                                    ))}
                                  </dt>
                                </div>
                              ))}
                            </dl>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Backup & Restore */}
                  <div className="setting-row setting-row-stack">
                    <div className="flex w-full flex-wrap items-center justify-between gap-3">
                      <div>
                        <strong>Backup and restore</strong>
                        <span>Export or restore local leads, emails, drafts and preferences</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          ref={restoreInputRef}
                          type="file"
                          accept="application/json,.json"
                          className="hidden"
                          onChange={handlePickRestoreFile}
                        />
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={handleDownloadBackup}
                        >
                          <Download />
                          Download backup
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => restoreInputRef.current?.click()}
                        >
                          <Upload />
                          Restore backup
                        </button>
                      </div>
                    </div>
                    {pendingBackup && (
                      <div className="confirm-bar mx-0 mt-2">
                        <span className="min-w-0 flex-1 text-[length:calc(13px_+_var(--type-adjust))]">
                          Replace browser workspace with backup saved{' '}
                          {new Date(pendingBackup.savedAt).toLocaleString()}?
                        </span>
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setPendingBackup(null)}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={applyPendingBackup}
                          >
                            Replace & reload
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </Modal>

      <Modal
        open={activeModal === 'mailboxSettings'}
        title="Email accounts"
        subtitle="Connected mailboxes, open tracking, signatures and rules"
        widthClass="max-w-[680px]"
        onClose={() => {
          setEditingMailboxId(null);
          setActiveModal(null);
        }}
        footer={
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setEditingMailboxId(null);
              setActiveModal(null);
            }}
          >
            Done
          </button>
        }
      >
        <section className="email-compose-settings">
          <h3>Compose defaults</h3>
          <label className="check-row"><input type="checkbox" checked={settings.autoEmailSignature} onChange={e=>updateSettings({autoEmailSignature:e.target.checked})}/>Insert account signature automatically</label>
          <label className="field"><span className="field-label">Default template</span><select className="select" value={settings.defaultEmailTemplateId} onChange={e=>updateSettings({defaultEmailTemplateId:e.target.value})}><option value="">Blank email</option>{[...EMAIL_TEMPLATES,...settings.customEmailTemplates].map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
          <details><summary>Manage custom templates</summary>{settings.customEmailTemplates.map(t=><div key={t.id} className="field"><input className="input" aria-label="Template name" value={t.label} onChange={e=>updateSettings({customEmailTemplates:settings.customEmailTemplates.map(x=>x.id===t.id?{...x,label:e.target.value}:x)})}/><input className="input" aria-label="Template subject" value={t.subject} onChange={e=>updateSettings({customEmailTemplates:settings.customEmailTemplates.map(x=>x.id===t.id?{...x,subject:e.target.value}:x)})}/><textarea className="input" aria-label="Template body" value={t.bodyText} onChange={e=>updateSettings({customEmailTemplates:settings.customEmailTemplates.map(x=>x.id===t.id?{...x,bodyText:e.target.value,bodyHtml:plainTextToHtml(e.target.value)}:x)})}/><button className="link" onClick={()=>updateSettings({customEmailTemplates:settings.customEmailTemplates.filter(x=>x.id!==t.id),defaultEmailTemplateId:settings.defaultEmailTemplateId===t.id?'':settings.defaultEmailTemplateId})}>Remove template</button></div>)}<button className="btn btn-secondary" onClick={()=>updateSettings({customEmailTemplates:[...settings.customEmailTemplates,{id:crypto.randomUUID(),label:'New template',subject:'',bodyText:'',bodyHtml:''}]})}>Add template</button></details>
        </section>
        {mailboxes.length === 0 ? (
          <div className="empty">
            <span className="empty-mark">
              <Mail />
            </span>
            <strong>No email accounts configured</strong>
            <span>Connect a Gmail, Outlook or IMAP mailbox once live backend sync is enabled.</span>
          </div>
        ) : (
          <div className="mailbox-list">
            {mailboxes.map((mb) => {
              const isDisconnected = mb.connectionState === 'error';
              const isExpanded = editingMailboxId === mb.id;
              const activeSig =
                mb.signatures.find((s) => s.id === mb.defaultSignatureId) ?? mb.signatures[0];
              return (
                <section key={mb.id} className="mailbox-item" data-open={isExpanded || undefined}>
                  <header className="mailbox-head">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-3">
                        <strong className="truncate">{mb.displayName}</strong>
                        <span className="muted text-ui-small">{mb.roleLabel}</span>
                      </div>
                      <div className="truncate muted text-ui-small">{mb.email}</div>
                    </div>
                    {isDisconnected ? (
                      <span className="inline-flex items-center gap-3">
                        <span className="status" data-tone="danger">
                          Needs attention
                        </span>
                        <button
                          type="button"
                          className="link inline-flex items-center gap-1"
                          onClick={() => reconnectMailboxLocal(mb.id)}
                        >
                          <RefreshCw className="h-4 w-4" />
                          Retry
                        </button>
                      </span>
                    ) : (
                      <span
                        className="status"
                        data-tone="success"
                        data-live={mb.connectionState === 'syncing'}
                      >
                        {mb.connectionState === 'syncing' ? 'Syncing' : 'Connected'}
                      </span>
                    )}
                  </header>

                  {mb.connectionError && isDisconnected && (
                    <div className="callout" data-tone="danger">
                      <AlertTriangle />
                      <div>{mb.connectionError}</div>
                    </div>
                  )}

                  <div className="mailbox-controls">
                    <label className="check-row">
                      <input
                        type="checkbox"
                        checked={mb.defaultTrackingEnabled}
                        onChange={(e) => {
                          updateMailboxSettings(mb.id, {
                            defaultTrackingEnabled: e.target.checked,
                          });
                          showToast(
                            `Default open tracking ${e.target.checked ? 'enabled' : 'disabled'} for ${mb.displayName}`
                          );
                        }}
                      />
                      <span>Track opens by default</span>
                    </label>
                    <button
                      type="button"
                      className="link"
                      aria-expanded={isExpanded}
                      onClick={() => setEditingMailboxId(isExpanded ? null : mb.id)}
                    >
                      {isExpanded ? 'Hide signature and rules' : 'Signature and rules'}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="mailbox-detail">
                      {activeSig && (
                        <label className="field">
                          <span className="flex items-center justify-between gap-4">
                            <span className="field-label">Default signature</span>
                            {mb.signatures.length > 1 && (
                              <select
                                className="select select-sm"
                                aria-label="Default signature"
                                value={activeSig.id}
                                onChange={(e) =>
                                  updateMailboxSettings(mb.id, {
                                    defaultSignatureId: e.target.value,
                                  })
                                }
                              >
                                {mb.signatures.map((sig) => (
                                  <option key={sig.id} value={sig.id}>
                                    {sig.name}
                                  </option>
                                ))}
                              </select>
                            )}
                          </span>
                          <textarea
                            className="textarea"
                            rows={4}
                            value={activeSig.text}
                            placeholder="Account email signature"
                            onChange={(e) => {
                              const nextText = e.target.value;
                              const nextSigs = mb.signatures.map((sig) =>
                                sig.id === activeSig.id
                                  ? { ...sig, text: nextText, html: plainTextToHtml(nextText) }
                                  : sig
                              );
                              updateMailboxSettings(mb.id, { signatures: nextSigs });
                            }}
                          />
                        </label>
                      )}
                      {mb.rules.length > 0 && (
                        <div>
                          <div className="section-label">Mailbox rules</div>
                          <div className="list-rows">
                            {mb.rules.map((rule) => (
                              <label key={rule.id} className="list-row cursor-pointer">
                                <div className="min-w-0 flex-1">
                                  <div className="strong truncate">{rule.name}</div>
                                  <div className="muted truncate text-ui-small">
                                    When {rule.condition}, {rule.action}
                                  </div>
                                </div>
                                <input
                                  type="checkbox"
                                  className="switch"
                                  checked={rule.enabled}
                                  onChange={(e) => {
                                    const nextRules = mb.rules.map((r) =>
                                      r.id === rule.id ? { ...r, enabled: e.target.checked } : r
                                    );
                                    updateMailboxSettings(mb.id, { rules: nextRules });
                                  }}
                                />
                              </label>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </Modal>

      <Modal
        open={activeModal === 'logoutConfirm'}
        title="Log out of local workspace"
        subtitle="Reset local edits and drafts back to the initial workspace state"
        widthClass="max-w-[460px]"
        onClose={() => setActiveModal(null)}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setActiveModal(null)}>
              Cancel
            </button>
            <button type="button" className="btn btn-danger" onClick={resetLocalSession}>
              Reset and log out
            </button>
          </>
        }
      >
        <p className="text-ui-body muted leading-relaxed">
          This clears locally saved changes, email drafts and notes in this browser.
        </p>
      </Modal>
    </>
  );
}

function ColorSetting({label,value,onChange,onReset}:{label:string;value:string;onChange:(v:string)=>void;onReset:()=>void}) {
 const [hex,setHex]=useState(value); useEffect(()=>setHex(value),[value]);
 return <div className="setting-row"><strong>{label}</strong><div className="color-setting"><input type="color" aria-label={`${label} color`} value={value} onChange={e=>onChange(e.target.value)} /><input aria-label={`${label} HEX`} className="input" value={hex} maxLength={7} onChange={e=>{setHex(e.target.value);if(/^#[0-9a-f]{6}$/i.test(e.target.value))onChange(e.target.value)}} onBlur={()=>setHex(value)} /><button className="link" onClick={onReset}>Reset</button></div></div>;
}
