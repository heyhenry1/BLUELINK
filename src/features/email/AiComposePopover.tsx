import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, RefreshCw, Sparkles } from 'lucide-react';
import { Segmented } from '../../ui';
import {
  generateAiDraft,
  type AiAction,
  type AiChannel,
  type AiResult,
  type AiTone,
} from '../../services/aiService';
import { computeSmsSegments } from '../../utils/emailUtils';

const TONES: AiTone[] = ['Professional', 'Friendly', 'Concise', 'Direct'];

interface AiComposePopoverProps {
  channel: AiChannel;
  hasThreadContext: boolean;
  hasExistingText: boolean;
  currentText?: string;
  currentSubject?: string;
  threadContext?: Array<{ sender: string; text: string }>;
  leadSummary?: {
    company?: string;
    ownerName?: string;
    bankName?: string;
    status?: string;
  };
  onAccept: (result: { bodyText: string; subject?: string; mode: 'insert' | 'replace' }) => void;
  onClose: () => void;
  align?: 'left' | 'right';
}

export function AiComposePopover({
  channel,
  hasThreadContext,
  hasExistingText,
  currentText,
  currentSubject,
  threadContext,
  leadSummary,
  onAccept,
  onClose,
  align = 'left',
}: AiComposePopoverProps) {
  const defaultAction: AiAction = hasThreadContext
    ? 'reply'
    : hasExistingText
      ? 'improve'
      : 'compose';

  const [action, setAction] = useState<AiAction>(defaultAction);
  const [tone, setTone] = useState<AiTone>('Professional');
  const [instructions, setInstructions] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AiResult | null>(null);
  const [editableText, setEditableText] = useState('');
  const [editableSubject, setEditableSubject] = useState('');

  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const t = e.target as Element;
      if (t.closest?.('[aria-label^="AI "]') || t.closest?.('[data-popover-layer]')) return;
      if (popoverRef.current && !popoverRef.current.contains(t)) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  const actions: Array<{ id: AiAction; label: string }> = [
    ...(hasThreadContext ? [{ id: 'reply' as const, label: 'Reply' }] : []),
    { id: 'compose', label: 'Compose' },
    ...(hasExistingText
      ? [
          { id: 'improve' as const, label: 'Improve' },
          { id: 'rewrite' as const, label: 'Rewrite' },
          { id: 'shorten' as const, label: 'Shorten' },
          ...(channel === 'email' ? [{ id: 'expand' as const, label: 'Expand' }] : []),
          { id: 'grammar' as const, label: 'Grammar' },
        ]
      : []),
  ];

  const runGenerate = async (useTestMock = false) => {
    setLoading(true);
    const res = await generateAiDraft({
      channel,
      action,
      tone,
      instructions,
      currentText,
      currentSubject,
      threadContext,
      leadSummary,
      useTestMock,
    });
    setResult(res);
    if (res.ok) {
      setEditableText(res.bodyText);
      setEditableSubject(res.subject ?? '');
    }
    setLoading(false);
  };

  const smsStats = channel === 'sms' ? computeSmsSegments(editableText) : null;

  return (
    <div ref={popoverRef} role="dialog" aria-label={channel === 'email' ? 'AI email assistant' : 'AI message assistant'} className="ai-pop float" data-align={align}>
      <div className="ai-head">
        <span className="ai-mark"><Sparkles /></span>
        <div className="min-w-0 flex-1">
          <div className="font-medium text-[var(--ink-1)]">{channel === 'email' ? 'Write with AI' : 'Message with AI'}</div>
          <div className="text-ui-small text-[var(--ink-3)]">Review every suggestion before it is used.</div>
        </div>
      </div>

      <div className="ai-actions" role="tablist" aria-label="AI action">
        {actions.map(item => (
          <button key={item.id} type="button" role="tab" aria-selected={action === item.id} onClick={() => setAction(item.id)}>{item.label}</button>
        ))}
      </div>

      <div className="ai-tone">
        <Segmented label="Tone" value={tone} onChange={id => setTone(id as AiTone)} items={TONES.map(t => ({ id: t, label: t }))} />
      </div>

      <textarea value={instructions} onChange={e => setInstructions(e.target.value)} rows={3} className="textarea"
        placeholder={action === 'reply' ? 'Optional guidance for this reply' : 'Describe what you want to say'} aria-label="Instructions for AI" />

      <div className="mt-3 flex items-center gap-2">
        <button type="button" className="btn btn-primary" disabled={loading} onClick={() => runGenerate(false)}><Sparkles className="h-4 w-4" />{loading ? 'Generating' : 'Generate'}</button>
        <button type="button" className="btn btn-ghost" disabled={loading} onClick={() => runGenerate(true)} title="Runs a clearly labeled local test preview without live AI">Test preview</button>
        <span className="flex-1" />
        <button type="button" className="link" onClick={onClose}>Cancel</button>
      </div>

      {result && !result.ok && (
        <div className="ai-error" role="alert">
          <AlertTriangle />
          <div className="min-w-0">
            <div className="font-medium">AI service unavailable</div>
            <p className="mt-0.5 text-[var(--ink-2)]">{result.errorMessage}</p>
            {result.errorCode === 'UNAVAILABLE' && <button type="button" className="link mt-1.5" onClick={() => runGenerate(true)}>Run a local test preview instead, not live AI</button>}
          </div>
        </div>
      )}

      {result && result.ok && (
        <div className="ai-result">
          <div className="mb-2 flex items-baseline justify-between gap-3 text-ui-small">
            <span className="font-medium text-[var(--ink-1)]">{result.isTestMock ? 'Local test preview, not live AI' : 'Suggestion'}</span>
            {result.redactedFieldCount > 0 && <span className="text-[var(--ink-3)]">{result.redactedFieldCount} sensitive {result.redactedFieldCount === 1 ? 'item' : 'items'} redacted</span>}
          </div>
          {channel === 'email' && editableSubject && (
            <input type="text" value={editableSubject} onChange={e => setEditableSubject(e.target.value)} aria-label="Suggested email subject" className="input mb-2 w-full font-medium" />
          )}
          <textarea value={editableText} onChange={e => setEditableText(e.target.value)} rows={channel === 'sms' ? 4 : 7} aria-label="Editable AI suggestion" className="textarea" />
          {smsStats && <div className="num mt-1.5 text-right text-ui-small text-[var(--ink-3)]">{smsStats.chars} characters, {smsStats.segments} {smsStats.segments === 1 ? 'segment' : 'segments'}, {smsStats.encoding}</div>}
          <div className="mt-3 flex items-center gap-2">
            <button type="button" className="btn btn-primary" onClick={() => onAccept({ bodyText: editableText, subject: editableSubject || undefined, mode: 'replace' })}><Check className="h-4 w-4" />{hasExistingText ? 'Replace text' : 'Insert'}</button>
            {hasExistingText && <button type="button" className="btn btn-ghost" onClick={() => onAccept({ bodyText: editableText, subject: editableSubject || undefined, mode: 'insert' })}>Append</button>}
            <span className="flex-1" />
            <button type="button" className="icon-btn" onClick={() => runGenerate(Boolean(result.isTestMock))} title="Regenerate" aria-label="Regenerate"><RefreshCw /></button>
          </div>
        </div>
      )}
    </div>
  );
}
