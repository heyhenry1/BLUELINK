import React, { useRef, useState } from 'react';
import { Braces, ChevronDown, ChevronUp, Mail, MessageSquare, Settings2, Users } from 'lucide-react';
import { VariablePicker } from '../../components/VariablePicker';
import { Menu, Segmented } from '../../ui';
import type { MenuEntry } from '../../ui';
import type { AudiencePreset, CampaignDraftState, CampaignRep, CampaignTemplate } from '../../types/campaign';
import { computeSmsSegments } from '../../utils/emailUtils';

export interface ChannelStat {
  id: string;
  label: string;
  value: number;
  tone: 'neutral' | 'success' | 'info' | 'warning' | 'danger';
  active: boolean;
  onSelect: () => void;
}

interface Props {
  channel: 'email' | 'messages';
  draft: CampaignDraftState;
  onDraft: (updater: (prev: CampaignDraftState) => CampaignDraftState) => void;
  templates: CampaignTemplate[];
  presets: AudiencePreset[];
  reps: CampaignRep[];
  stats: ChannelStat[];
  onLaunch: () => void;
  onOpenSettings: (tab: 'sending' | 'protection') => void;
  onOpenTemplates: () => void;
}

/** Channel header, per-channel stats and the inline composer for one Campaign section. */
export function CampaignChannelSection({ channel, draft, onDraft, templates, presets, reps, stats, onLaunch, onOpenSettings, onOpenTemplates }: Props) {
  const isEmail = channel === 'email';
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const [collapsed, setCollapsed] = useState(false);

  const channelTemplates = templates.filter((t) => t.status !== 'archived' && (isEmail ? t.channels.includes('email') : t.channels.some((c) => c === 'sms' || c === 'whatsapp')));
  const templateId = isEmail ? draft.emailTemplateId : draft.messageTemplateId;
  const activeTemplate = templates.find((t) => t.id === templateId);
  const enabled = isEmail ? draft.channels.email : draft.channels.messages;

  const body = isEmail ? draft.emailBody : draft.messageBody;
  const setBody = (value: string) => onDraft(prev => isEmail ? {...prev, emailBody:value} : {...prev, messageBody:value, whatsappBody:value, useSeparateWhatsappVariant:false});

  const applyTemplate = (id: string) => {
    const tpl = templates.find((t) => t.id === id);
    onDraft((prev) =>
      isEmail
        ? { ...prev, emailTemplateId: id, emailSubject: tpl?.subject ?? prev.emailSubject, emailBody: tpl?.emailBody ?? prev.emailBody }
        : { ...prev, messageTemplateId: id, messageBody: tpl?.messageBody ?? prev.messageBody, whatsappBody: tpl?.messageBody ?? prev.messageBody, useSeparateWhatsappVariant: false }
    );
  };

  const insertToken = (token: string) => {
    const el = bodyRef.current;
    const start = el?.selectionStart ?? body.length;
    const end = el?.selectionEnd ?? body.length;
    setBody(body.slice(0, start) + token + body.slice(end));
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const authorized = reps.filter((r) => r.authorized);
  const selectedReps = authorized.filter((r) => draft.audience.repIds.includes(r.id));
  const audienceLabel = selectedReps.length === 0 ? 'No reps' : selectedReps.length === 1 ? selectedReps[0].firstName : `${selectedReps.length} reps`;
  const toggleRep = (id: string) =>
    onDraft((prev) => {
      const has = prev.audience.repIds.includes(id);
      const next = has ? prev.audience.repIds.filter((r) => r !== id) : [...prev.audience.repIds, id];
      return { ...prev, audience: { ...prev.audience, repIds: next } };
    });

  const audienceItems: MenuEntry[] = [
    { section: 'Reps' },
    ...authorized.map((r) => ({ label: r.fullName, checked: draft.audience.repIds.includes(r.id), keepOpen: true, onSelect: () => toggleRep(r.id) })),
    ...(presets.length > 0
      ? ([
          'separator',
          { section: 'Audience presets' },
          ...presets.map((p) => ({ label: p.name, onSelect: () => onDraft((prev) => ({ ...prev, audience: { ...prev.audience, ...p.criteria } })) })),
        ] as MenuEntry[])
      : []),
  ];

  const sms = !isEmail ? computeSmsSegments(body) : null;
  const words = isEmail ? body.trim().split(/\s+/).filter(Boolean).length : 0;

  return (
    <>
      <header className="cs-head">
        <span className="cs-title">
          <span className="pane-glyph">{isEmail ? <Mail /> : <MessageSquare />}</span>
          <span>{isEmail ? 'Email' : 'Messages'}</span>
        </span>
        <button type="button" className="icon-btn icon-btn-sm" aria-expanded={!collapsed} aria-label={collapsed ? "Expand composer" : "Collapse composer"} title={collapsed ? "Expand composer" : "Collapse composer"} onClick={() => setCollapsed(v => !v)}>{collapsed ? <ChevronDown /> : <ChevronUp />}</button>
        <span className="flex-1" />
        <Menu
          label="Audience"
          width={260}
          items={audienceItems}
          trigger={({ ref, open, toggle }) => (
            <button ref={ref as React.Ref<HTMLButtonElement>} type="button" className="cs-pick" aria-expanded={open} onClick={toggle}>
              <Users />
              <span>{audienceLabel}</span>
              <ChevronDown />
            </button>
          )}
        />
        <Menu
          label={isEmail ? 'Email campaign options' : 'Message campaign options'}
          width={260}
          icon={<Settings2 />}
          items={[
            { label: 'Include in campaign', checked: enabled, onSelect: () => onDraft(prev => ({...prev, channels:{...prev.channels,[channel]:!enabled}})) },
            { label: 'Sending options', hint: 'Timing, limits', onSelect: () => onOpenSettings('sending') },
            { label: 'Recipient protection', hint: 'Consent', onSelect: () => onOpenSettings('protection') },
            { label: 'Manage templates', onSelect: onOpenTemplates },
          ]}
        />
      </header>
      <div className="campaign-composer-content" hidden={collapsed}>

      <div className="cs-stats" role="group" aria-label={isEmail ? 'Email outcomes' : 'Message outcomes'}>
        {stats.map((s) => (
          <button key={s.id} type="button" className="cs-stat" data-tone={s.tone} aria-pressed={s.active} onClick={s.onSelect}>
            <span className="cs-stat-value num">{s.value}</span>
            <span className="cs-stat-label">{s.label}</span>
          </button>
        ))}
      </div>

      <div className="cs-compose" data-off={!enabled}>
        <div className="cs-compose-row">
          <Menu
            label="Template"
            width={300}
            align="start"
            items={[
              { section: 'Templates' },
              ...channelTemplates.map((t) => ({ label: t.name, hint: t.status === 'draft' ? 'Draft' : undefined, checked: t.id === templateId, onSelect: () => applyTemplate(t.id) })),
              ...(channelTemplates.length === 0 ? [{ label: 'No templates yet', disabled: true }] : []),
              'separator',
              { label: 'Manage templates', onSelect: onOpenTemplates },
            ]}
            trigger={({ ref, open, toggle }) => (
              <button ref={ref as React.Ref<HTMLButtonElement>} type="button" className="cs-template" aria-expanded={open} onClick={toggle}>
                <span className="cs-template-k">Template</span>
                <span className="truncate">{activeTemplate?.name ?? 'Custom'}</span>
                <ChevronDown />
              </button>
            )}
          />
          <span className="flex-1" />
          <VariablePicker onInsert={insertToken} />
        </div>
        {isEmail && (
          <input
            className="cs-subject"
            value={draft.emailSubject}
            onChange={(e) => onDraft((prev) => ({ ...prev, emailSubject: e.target.value }))}
            placeholder="Subject"
            aria-label="Email subject"
          />
        )}
        <textarea
          ref={bodyRef}
          className="cs-body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={isEmail ? 'Email body' : 'Message body'}
          aria-label={isEmail ? 'Email body' : 'Message body'}
        />
        <div className="cs-foot">
          <span className="cs-meta num">
            {isEmail ? `${words} words` : `${sms?.chars ?? 0} chars · ${sms?.segments ?? 0} ${sms?.segments === 1 ? 'segment' : 'segments'}`}
          </span>
          <span className="flex-1" />
          <button type="button" className="btn btn-primary btn-sm" onClick={onLaunch}>
            Review & launch
          </button>
        </div>
      </div>
      </div>
    </>
  );
}
