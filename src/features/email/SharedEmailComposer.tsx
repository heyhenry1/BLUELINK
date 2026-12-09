import { saveDraftFile } from '../../services/draftAttachments';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlignCenter, AlignLeft, AlignRight, Bold, ChevronDown, CornerUpLeft, ExternalLink, FileText, Highlighter, IndentDecrease, IndentIncrease, Italic, Link2, List, ListOrdered, Maximize2, Minimize2, Minus, MoreHorizontal, Paperclip, Printer, Quote, Redo2, RemoveFormatting, Smile, Sparkles, Strikethrough, Trash2, Type, Underline, Undo2, X } from 'lucide-react';
import { VariablePicker } from '../../components/VariablePicker';
import { EMAIL_TEMPLATES, useCrm } from '../../app/store';
import type { AttachmentItem, EmailDraft } from '../../types/crm';
import { formatBytesCompact, htmlToPlainText, isValidEmail, parseRecipientList, plainTextToHtml, sanitizeEmailHtml, validateAttachmentFile } from '../../utils/emailUtils';
import { getOwnerFullName } from '../../utils/formatters';
import { AiComposePopover } from './AiComposePopover';
import { GmailForwardIcon, GmailReplyAllIcon, GmailReplyIcon, MailsuiteDoubleCheckIcon } from './GmailIcons';
import { Menu, Popover } from '../../ui';
import type { MenuEntry } from '../../ui';

const QUICK_EMOJIS = ['\u{1F44D}', '\u2705', '\u{1F4C4}', '\u{1F4DE}', '\u{1F64F}', '\u{1F44B}', '\u{1F4C5}', '\u{1F91D}'];
const TEXT_COLORS = ['#000000','#444444','#666666','#999999','#CCCCCC','#FFFFFF','#980000','#FF0000','#FF9900','#FFFF00','#00FF00','#00FFFF','#4A86E8','#0000FF','#9900FF','#FF00FF','#B42318','#B45309','#188038','#0B57D0','#134F5C','#674EA7','#783F04','#741B47'];
const HIGHLIGHT_COLORS = ['transparent','#FFFFFF','#F4CCCC','#FCE5CD','#FFF2CC','#D9EAD3','#D0E0E3','#CFE2F3','#D9D2E9','#EAD1DC','#EA9999','#F9CB9C','#FFE599','#B6D7A8','#A2C4C9','#9FC5E8'];

interface RecipientFieldProps {
  label: string;
  values: string[];
  onChange: (next: string[]) => void;
  suggestions: Array<{ name: string; company: string; email: string }>;
  placeholder?: string;
  rightSlot?: React.ReactNode;
  inputValue: string;
  setInputValue: (value: string) => void;
}

function RecipientTokenField({ label, values, onChange, suggestions, placeholder, rightSlot, inputValue, setInputValue }: RecipientFieldProps) {
  const [focused, setFocused] = useState(false);
  const [invalidHint, setInvalidHint] = useState<string | null>(null);

  const filteredSuggestions = useMemo(() => {
    const q = inputValue.trim().toLowerCase();
    if (!q) return [];
    const existing = new Set(values.map(v => v.toLowerCase()));
    return suggestions.filter(s => !existing.has(s.email.toLowerCase()) && (s.email.toLowerCase().includes(q) || s.name.toLowerCase().includes(q) || s.company.toLowerCase().includes(q))).slice(0, 5);
  }, [inputValue, suggestions, values]);

  const commitText = (raw: string) => {
    if (!raw.trim()) return;
    const { valid, invalid } = parseRecipientList(raw);
    const existing = new Set(values.map(v => v.toLowerCase()));
    const toAdd = valid.filter(addr => !existing.has(addr.toLowerCase()));
    if (toAdd.length > 0) onChange([...values, ...toAdd]);
    if (invalid.length > 0) { setInvalidHint(`Check this address: ${invalid[0]}`); setInputValue(invalid.join(', ')); }
    else { setInvalidHint(null); setInputValue(''); }
  };

  return (
    <div className="cmp-field">
      <span className="cmp-label">{label}</span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-1">
        {values.map(addr => (
          <span key={addr} className="recipient" data-invalid={!isValidEmail(addr)}>
            <span className="truncate">{addr}</span>
            <button type="button" onClick={() => onChange(values.filter(v => v !== addr))} aria-label={`Remove ${addr}`}><X /></button>
          </span>
        ))}
        <input type="text" value={inputValue}
          onChange={e => { setInputValue(e.target.value); if (invalidHint) setInvalidHint(null); }}
          onFocus={() => setFocused(true)}
          onBlur={() => { setFocused(false); if (inputValue.trim()) commitText(inputValue); }}
          onPaste={e => { const pasted = e.clipboardData.getData('text'); if (pasted && /[,;\n]/.test(pasted)) { e.preventDefault(); commitText(pasted); } }}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ',' || e.key === ';') { e.preventDefault(); commitText(inputValue); }
            else if (e.key === 'Backspace' && !inputValue && values.length > 0) onChange(values.slice(0, -1));
          }}
          placeholder={values.length === 0 ? placeholder : ''} aria-label={`${label} recipients`} className="cmp-input min-w-0 flex-1" />
      </div>
      {rightSlot && <div className="shrink-0">{rightSlot}</div>}
      {invalidHint && <div className="cmp-hint">{invalidHint}</div>}
      {focused && filteredSuggestions.length > 0 && (
        <div className="suggest float" role="listbox">
          {filteredSuggestions.map(s => (
            <button key={s.email} type="button" role="option" className="menu-item" onMouseDown={e => { e.preventDefault(); onChange([...values, s.email]); setInputValue(''); setInvalidHint(null); }}>
              <span className="truncate font-medium">{s.name}</span>
              <span className="ml-auto truncate text-[var(--ink-3)]">{s.email}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface SharedEmailComposerProps {
  draft: EmailDraft;
  variant: 'inline' | 'floating' | 'expanded' | 'pane';
  compactInline?: boolean;
  focusSignal?: number;
}

export function SharedEmailComposer({
  draft,
  variant,
  compactInline = false,
  focusSignal = 0,
}: SharedEmailComposerProps) {
  const {
    settings,
    mailboxes,
    leads,
    emailThreads,
    updateDraft,
    setDraftWindowState,
    saveAndCloseDraft,
    discardDraft,
    sendDraft,
    showToast,
    localSaveFailed,
  } = useCrm();

  const [formatBarOpen, setFormatBarOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [emojiMenuOpen, setEmojiMenuOpen] = useState(false);
  const [linkPromptOpen, setLinkPromptOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('https://');
  const [colorPickerOpen, setColorPickerOpen] = useState<'text' | 'bg' | null>(null);
  const [sendAllConfirmed, setSendAllConfirmed] = useState(!draft.sendAllConfirmationRequired);
  const [isDragOver, setIsDragOver] = useState(false);
  const [undoSnapshot, setUndoSnapshot] = useState<{ html: string; text: string; subject: string } | null>(
    null
  );

  const composerRootRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const plainRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const lastDraftIdRef = useRef<string | null>(null);

  const thread = useMemo(
    () => (draft.threadId ? emailThreads.find((t) => t.id === draft.threadId) ?? null : null),
    [emailThreads, draft.threadId]
  );

  const draftLead = useMemo(
    () => (draft.leadId ? leads.find((l) => l.id === draft.leadId) ?? null : null),
    [leads, draft.leadId]
  );

  const currentMailbox = useMemo(
    () => mailboxes.find((m) => m.id === draft.mailboxId) ?? mailboxes[0] ?? null,
    [mailboxes, draft.mailboxId]
  );

  const authorizedMailboxes = useMemo(
    () => mailboxes.filter((m) => m.connectionState !== 'error' || m.id === draft.mailboxId),
    [mailboxes, draft.mailboxId]
  );

  const contactSuggestions = useMemo(() => {
    const list: Array<{ name: string; company: string; email: string }> = [];
    leads.forEach((l) => {
      const owner = getOwnerFullName(l.ownerFirstName, l.ownerLastName);
      l.emails.forEach((email) => {
        list.push({ name: owner, company: l.company, email });
      });
    });
    return list;
  }, [leads]);

  useEffect(() => {
    if (draft.plainTextMode) lastDraftIdRef.current = null;
    if (!draft.plainTextMode && editorRef.current) {
      const syncKey = `${draft.id}-${variant}-${draft.mode}-${draft.replyToMessageId ?? ''}`;
      if (lastDraftIdRef.current !== syncKey) {
        editorRef.current.innerHTML = draft.bodyHtml || plainTextToHtml(draft.bodyText);
        lastDraftIdRef.current = syncKey;
      }
    }
  }, [draft.id, draft.mode, draft.replyToMessageId, draft.plainTextMode, draft.bodyHtml, draft.bodyText, variant]);

  useEffect(() => {
    if (variant !== 'inline' && focusSignal === 0) return;
    const id = window.requestAnimationFrame(() => {
      if (draft.to.length === 0 && composerRootRef.current) {
        const toInput = composerRootRef.current.querySelector<HTMLInputElement>(
          '.cmp-field input.cmp-input'
        );
        if (toInput) {
          toInput.focus();
          return;
        }
      }
      if (draft.plainTextMode) {
        plainRef.current?.focus();
      } else if (editorRef.current) {
        editorRef.current.focus();
        const sel = window.getSelection();
        if (sel) {
          const range = document.createRange();
          range.setStart(editorRef.current, 0);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
          savedRangeRef.current = range.cloneRange();
        }
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, [focusSignal, draft.id, draft.mode, draft.plainTextMode, variant]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && (aiOpen || linkPromptOpen)) { setAiOpen(false); setLinkPromptOpen(false); }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [aiOpen, linkPromptOpen]);

  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreSelection = () => {
    const sel = window.getSelection();
    if (sel && savedRangeRef.current) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
  };

  const syncFromEditor = (immediate = false) => {
    if (!editorRef.current) return;
    const html = sanitizeEmailHtml(editorRef.current.innerHTML);
    const text = htmlToPlainText(html);
    updateDraft(draft.id, { bodyHtml: html, bodyText: text, lastSendError: undefined }, immediate);
  };

  const runExecCommand = (cmd: string, value?: string) => {
    if (draft.plainTextMode || !editorRef.current) return;
    editorRef.current.focus();
    restoreSelection();
    document.execCommand(cmd, false, value);
    saveSelection();
    syncFromEditor(false);
  };

  const handleInsertLink = (e: React.FormEvent) => {
    e.preventDefault();
    const url = linkUrl.trim();
    if (!/^(https?:|mailto:)/i.test(url)) {
      showToast('Enter a valid https:// or mailto: URL');
      return;
    }
    if (draft.plainTextMode) {
      const nextText = `${draft.bodyText}${draft.bodyText ? ' ' : ''}${url}`;
      updateDraft(draft.id, { bodyText: nextText, bodyHtml: plainTextToHtml(nextText) });
    } else {
      runExecCommand('createLink', url);
    }
    setLinkPromptOpen(false);
    setLinkUrl('https://');
  };

  const handleInsertTextOrHtml = (html: string, plain: string) => {
    if (draft.plainTextMode) {
      const next = `${draft.bodyText}${draft.bodyText ? '\n' : ''}${plain}`;
      updateDraft(draft.id, { bodyText: next, bodyHtml: plainTextToHtml(next) }, true);
      return;
    }
    if (editorRef.current) {
      editorRef.current.focus();
      restoreSelection();
      document.execCommand('insertHTML', false, html);
      syncFromEditor(true);
    }
  };

  const handleFilesSelected = (files:FileList|null) => {
    if(!files?.length)return;
    Array.from(files).forEach(file=>{
      const id=`att-${crypto.randomUUID()}`;const check=validateAttachmentFile(file);
      const attachment:AttachmentItem={id,name:file.name,size:formatBytesCompact(file.size),sizeBytes:file.size,mimeType:file.type,kind:file.type.startsWith('image/')?'image':file.name.toLowerCase().endsWith('.pdf')?'pdf':'doc',uploadState:check.ok?'uploading':'error',errorMessage:check.error};
      updateDraft(draft.id,d=>({attachments:[...d.attachments,attachment]}),true);
      if(!check.ok)return;
      saveDraftFile(id,file).then(()=>updateDraft(draft.id,d=>({attachments:d.attachments.map(a=>a.id===id?{...a,uploadState:'ready'}:a)}),true)).catch(()=>updateDraft(draft.id,d=>({attachments:d.attachments.map(a=>a.id===id?{...a,uploadState:'error',errorMessage:'Local file save failed. Attach again.'}:a)}),true));
    });
  };

  const handleAcceptAi = (res: { bodyText: string; subject?: string; mode: 'insert' | 'replace' }) => {
    setUndoSnapshot({ html: draft.bodyHtml, text: draft.bodyText, subject: draft.subject });
    const nextText =
      res.mode === 'replace'
        ? res.bodyText
        : `${draft.bodyText ? `${draft.bodyText}\n\n` : ''}${res.bodyText}`;
    const nextHtml = plainTextToHtml(nextText);

    if (!draft.plainTextMode && editorRef.current) {
      editorRef.current.innerHTML = nextHtml;
    }

    updateDraft(
      draft.id,
      {
        bodyText: nextText,
        bodyHtml: nextHtml,
        subject: res.subject && draft.mode === 'new' ? res.subject : draft.subject,
      },
      true
    );
    setAiOpen(false);
    showToast('AI text inserted', {
      undoLabel: 'Undo',
      undoAction: () => {
        if (!draft.plainTextMode && editorRef.current) {
          editorRef.current.innerHTML = draft.bodyHtml;
        }
        updateDraft(
          draft.id,
          { bodyHtml: draft.bodyHtml, bodyText: draft.bodyText, subject: draft.subject },
          true
        );
      },
    });
  };

  const handleUndoAi = () => {
    if (!undoSnapshot) return;
    if (!draft.plainTextMode && editorRef.current) {
      editorRef.current.innerHTML = undoSnapshot.html;
    }
    updateDraft(
      draft.id,
      {
        bodyHtml: undoSnapshot.html,
        bodyText: undoSnapshot.text,
        subject: undoSnapshot.subject,
      },
      true
    );
    setUndoSnapshot(null);
  };

  const handleSwitchReplyMode = (nextMode: 'reply' | 'replyAll' | 'forward') => {
    if (!thread) return;
    const target = thread.messages.find(message => message.id === draft.replyToMessageId) ?? thread.messages[thread.messages.length - 1];
    const baseSubject = thread.subject.replace(/^(Re:|Fwd:)\s*/i, '');
    let nextTo = draft.to;
    let nextCc = draft.cc;

    if (target) {
      if (nextMode === 'reply') {
        nextTo = target.direction === 'in' ? [target.fromAddress] : [...target.to];
        nextCc = [];
      } else if (nextMode === 'replyAll') {
        const all = target.direction === 'in' ? [target.fromAddress, ...target.to] : [...target.to];
        nextTo = Array.from(
          new Set(all.filter((a) => a.toLowerCase() !== draft.fromAddress.toLowerCase()))
        );
        nextCc = Array.from(
          new Set(
            (target.cc ?? []).filter(
              (a) =>
                a.toLowerCase() !== draft.fromAddress.toLowerCase() &&
                !nextTo.some((t) => t.toLowerCase() === a.toLowerCase())
            )
          )
        );
      } else if (nextMode === 'forward') {
        nextTo = [];
        nextCc = [];
      }
    }

    updateDraft(
      draft.id,
      {
        mode: nextMode,
        to: nextTo,
        cc: nextCc,
        showCcBcc: nextCc.length > 0 || draft.bcc.length > 0,
        subject: nextMode === 'forward' ? `Fwd: ${baseSubject}` : `Re: ${baseSubject}`,
        showSubjectOverride: nextMode === 'forward',
      },
      true
    );
  };

  const handleSend = () => {
    if (draft.sendAllConfirmationRequired && !sendAllConfirmed) {
      showToast('Confirm Send All recipients before sending');
      return;
    }
    const res = sendDraft(draft.id);
    if (!res.ok && res.error) {
      showToast(res.error);
    }
  };

  const titleText =
    draft.mode === 'new'
      ? draft.subject.trim() || 'New message'
      : `${draft.mode === 'forward' ? 'Forward' : draft.mode === 'replyAll' ? 'Reply all' : 'Reply'}: ${draft.subject}`;

  const saveIndicator =
    localSaveFailed && draft.materialized ? 'Not saved · storage unavailable' : draft.saveStatus === 'saving'
      ? 'Saving'
      : draft.saveStatus === 'saved_local' && draft.materialized
        ? 'Draft saved'
        : draft.saveStatus === 'error'
          ? 'Could not save'
          : null;

  const isInline = variant === 'inline';
  const isPane = variant === 'pane';
  const narrowReply = isInline && compactInline;

  const colorBtnRef = useRef<HTMLButtonElement>(null);
  const hiliteBtnRef = useRef<HTMLButtonElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);
  const aiWrapRef = useRef<HTMLDivElement>(null);
  const keep = (e: React.MouseEvent) => e.preventDefault();
  const Tool = ({ cmd, value, label, children }: { cmd: string; value?: string; label: string; children: React.ReactNode }) => (
    <button type="button" className="tool" onMouseDown={keep} onClick={() => runExecCommand(cmd, value)} title={label} aria-label={label}>{children}</button>
  );

  const applyTemplate = (tpl: (typeof EMAIL_TEMPLATES)[number]) => {
    if (!draft.plainTextMode && editorRef.current) editorRef.current.innerHTML = sanitizeEmailHtml(tpl.bodyHtml);
    updateDraft(draft.id, { subject: draft.subject || tpl.subject, bodyHtml: sanitizeEmailHtml(tpl.bodyHtml), bodyText: tpl.bodyText }, true);
  };
  const togglePlain = () => {
    const nextPlain = !draft.plainTextMode;
    updateDraft(draft.id, { plainTextMode: nextPlain, bodyText: nextPlain ? htmlToPlainText(draft.bodyHtml) : draft.bodyText, bodyHtml: !nextPlain ? plainTextToHtml(draft.bodyText) : draft.bodyHtml }, true);
    if (nextPlain) setFormatBarOpen(false);
  };

  const moreItems: MenuEntry[] = [
    ...(narrowReply ? [
      { label: 'Insert link', icon: <Link2 />, onSelect: () => { saveSelection(); setLinkPromptOpen(true); } },
      { label: 'Insert emoji', icon: <Smile />, onSelect: () => { setAiOpen(false); setEmojiMenuOpen(true); } },
      { label: 'Email open tracking', checked: draft.trackingEnabled, onSelect: () => updateDraft(draft.id, { trackingEnabled: !draft.trackingEnabled }, true) },
      'separator' as const,
    ] : []),
    ...(currentMailbox && currentMailbox.signatures.length > 0 ? [{ label: `Insert signature, ${currentMailbox.signatures[0].name}`, onSelect: () => { const sig = currentMailbox.signatures[0]; handleInsertTextOrHtml(`<p><br /></p>${sig.html}`, `\n\n${sig.text}`); } }] : []),
    { label: 'Plain text mode', checked: draft.plainTextMode, onSelect: togglePlain },
    { label: 'Schedule send', hint: 'Needs mail server', disabled: true, onSelect: () => showToast('Scheduled send is unavailable without a live mail server backend') },
    { label: 'Print', icon: <Printer />, onSelect: () => window.print() },
  ];

  const ModeIcon = draft.mode === 'forward' ? GmailForwardIcon : draft.mode === 'replyAll' ? GmailReplyAllIcon : GmailReplyIcon;
  const modeLabel = draft.mode === 'forward' ? 'Forward' : draft.mode === 'replyAll' ? 'Reply all' : 'Reply';

  return (
    <div
      ref={composerRootRef}
      onDragOver={e => { e.preventDefault(); setIsDragOver(true); }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={e => { e.preventDefault(); setIsDragOver(false); handleFilesSelected(e.dataTransfer.files); }}
      className="composer" data-variant={variant} data-compact={compactInline} data-drag={isDragOver}
    >
      {!isInline && !isPane ? (
        <div className="cmp-window-bar">
          <div className="flex min-w-0 flex-1 items-baseline gap-3">
            <span className="truncate font-medium">{titleText}</span>
            {saveIndicator && <span className="shrink-0 text-[length:calc(12px_+_var(--type-adjust))] text-[var(--muted)]">{saveIndicator}</span>}
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            {draft.threadId && <button type="button" className="icon-btn icon-btn-sm" onClick={() => setDraftWindowState(draft.id, 'inline')} title="Return to conversation" aria-label="Return to conversation"><CornerUpLeft /></button>}
            <button type="button" className="icon-btn icon-btn-sm" onClick={() => setDraftWindowState(draft.id, 'minimized')} title="Minimize" aria-label="Minimize composer"><Minus /></button>
            <button type="button" className="icon-btn icon-btn-sm" onClick={() => setDraftWindowState(draft.id, variant === 'expanded' ? 'floating' : 'expanded')} title={variant === 'expanded' ? 'Exit full view' : 'Expand composer'} aria-label={variant === 'expanded' ? 'Exit full view' : 'Expand composer'}>{variant === 'expanded' ? <Minimize2 /> : <Maximize2 />}</button>
            <button type="button" className="icon-btn icon-btn-sm" onClick={() => saveAndCloseDraft(draft.id)} title="Save and close" aria-label="Save and close draft"><X /></button>
          </div>
        </div>
      ) : isInline ? (
        <div className="cmp-inline-bar">
          <Menu label="Reply mode" align="start" width={220}
            trigger={({ ref, open, toggle }) => (
              <button ref={ref} type="button" className="scope-trigger" aria-haspopup="menu" aria-expanded={open} onClick={toggle} title="Switch reply mode">
                <ModeIcon className="h-4 w-4" />
                <span>{modeLabel}</span>
                <ChevronDown />
              </button>
            )}
            items={[
              { label: 'Reply', icon: <GmailReplyIcon />, checked: draft.mode === 'reply', onSelect: () => handleSwitchReplyMode('reply') },
              { label: 'Reply all', icon: <GmailReplyAllIcon />, checked: draft.mode === 'replyAll', onSelect: () => handleSwitchReplyMode('replyAll') },
              { label: 'Forward', icon: <GmailForwardIcon />, checked: draft.mode === 'forward', onSelect: () => handleSwitchReplyMode('forward') },
              'separator',
              { label: draft.showSubjectOverride ? 'Hide subject' : 'Edit subject', onSelect: () => updateDraft(draft.id, { showSubjectOverride: !draft.showSubjectOverride }, true) },
            ]} />
          <span className="min-w-0 flex-1 truncate text-[length:calc(12.5px_+_var(--type-adjust))] text-[var(--muted)]">from {draft.fromAddress}</span>
          {saveIndicator && <span className="text-[length:calc(12px_+_var(--type-adjust))] text-[var(--muted)]">{saveIndicator}</span>}
          <button type="button" className="icon-btn icon-btn-sm" onClick={() => setDraftWindowState(draft.id, 'floating')} title="Pop out reply" aria-label="Pop out reply into floating composer"><ExternalLink /></button>
        </div>
      ) : null}

      <div className="cmp-fields">
        {!isInline && !isPane && (
          <div className="cmp-field">
            <span className="cmp-label">From</span>
            <select value={draft.mailboxId} aria-label="From account" className="cmp-input min-w-0 flex-1 cursor-pointer"
              onChange={e => { const mb = mailboxes.find(m => m.id === e.target.value); if (!mb) return; updateDraft(draft.id, { mailboxId: mb.id, fromAddress: mb.email, trackingEnabled: mb.defaultTrackingEnabled }, true); }}>
              {authorizedMailboxes.length === 0 ? <option value={draft.mailboxId}>{draft.fromAddress}</option> : authorizedMailboxes.map(mb => (
                <option key={mb.id} value={mb.id}>{mb.displayName} &lt;{mb.email}&gt;{mb.connectionState === 'error' ? ', disconnected' : ''}</option>
              ))}
            </select>
          </div>
        )}
        <RecipientTokenField label="To" inputValue={draft.pendingRecipients?.to ?? ''} setInputValue={value => updateDraft(draft.id, d => ({ pendingRecipients: { ...d.pendingRecipients, to: value } }), true)} values={draft.to} onChange={next => updateDraft(draft.id, { to: next, lastSendError: undefined })} suggestions={contactSuggestions} placeholder="Recipients"
          rightSlot={!draft.showCcBcc ? <button type="button" className="cc-toggle" onClick={() => updateDraft(draft.id, { showCcBcc: true }, true)}>Cc Bcc</button> : null} />
        {draft.showCcBcc && (
          <>
            <RecipientTokenField label="Cc" inputValue={draft.pendingRecipients?.cc ?? ''} setInputValue={value => updateDraft(draft.id, d => ({ pendingRecipients: { ...d.pendingRecipients, cc: value } }), true)} values={draft.cc} onChange={next => updateDraft(draft.id, { cc: next })} suggestions={contactSuggestions} placeholder="Carbon copy" />
            <RecipientTokenField label="Bcc" inputValue={draft.pendingRecipients?.bcc ?? ''} setInputValue={value => updateDraft(draft.id, d => ({ pendingRecipients: { ...d.pendingRecipients, bcc: value } }), true)} values={draft.bcc} onChange={next => updateDraft(draft.id, { bcc: next })} suggestions={contactSuggestions} placeholder="Blind copy, hidden from recipients" />
          </>
        )}
        {(!isInline || draft.mode === 'new' || draft.showSubjectOverride) && (
          <div className="cmp-field">
            <input type="text" value={draft.subject} onChange={e => updateDraft(draft.id, { subject: e.target.value })} aria-label="Email subject" placeholder="Subject" className="cmp-input cmp-subject min-w-0 flex-1" />
          </div>
        )}
        {draft.sendAllConfirmationRequired && (
          <label className="cmp-confirm"><input type="checkbox" checked={sendAllConfirmed} onChange={e => setSendAllConfirmed(e.target.checked)} /><span>Confirm sending to all {draft.to.length} lead email addresses</span></label>
        )}
        {draft.lastSendError && <div className="cmp-error" role="alert">{draft.lastSendError}</div>}
      </div>

      <div className="cmp-body scroll">
        {draft.plainTextMode ? (
          <textarea ref={plainRef} value={draft.bodyText} onChange={e => updateDraft(draft.id, { bodyText: e.target.value, bodyHtml: plainTextToHtml(e.target.value) })}
            rows={isInline ? 6 : 12} placeholder="Write your message in plain text" aria-label="Email body plain text" className="cmp-plain" />
        ) : (
          <div ref={editorRef} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="Email message body" data-placeholder="Write your message"
            onInput={() => syncFromEditor(false)}
            onBlur={() => { saveSelection(); syncFromEditor(true); }}
            onMouseUp={saveSelection} onKeyUp={saveSelection}
            onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'enter') { e.preventDefault(); handleSend(); } }}
            onPaste={e => { const plain = e.clipboardData.getData('text/plain'); const html = /^\s*<(?:!doctype|html|body|div|p|table|span|h[1-6]|strong|b|ul|ol|a|img|br)\b/i.test(plain) ? plain : e.clipboardData.getData('text/html'); if (html) { e.preventDefault(); document.execCommand('insertHTML', false, sanitizeEmailHtml(html)); syncFromEditor(false); } }}
            className="email-prose cmp-editor" />
        )}
        {draft.quotedHtml && (
          <div className="mt-3">
            <button type="button" className="quote-toggle" onClick={() => updateDraft(draft.id, { showQuoted: !draft.showQuoted }, true)} title={draft.showQuoted ? 'Hide quoted text' : 'Show quoted text'} aria-label={draft.showQuoted ? 'Hide quoted text' : 'Show quoted text'} aria-expanded={draft.showQuoted}>
              <span /><span /><span />
            </button>
            {draft.showQuoted && <div className="email-prose cmp-quoted" dangerouslySetInnerHTML={{ __html: sanitizeEmailHtml(draft.quotedHtml) }} />}
          </div>
        )}
        {draft.attachments.length > 0 && (
          <div className="cmp-files">
            {draft.attachments.map(att => (
              <div key={att.id} className="file-card" data-error={att.uploadState === 'error'} title={att.errorMessage || `${att.name}, ${att.size}`}>
                <span className="file-glyph"><Paperclip /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-[var(--ink-1)]">{att.name}</span>
                  <span className="num block text-[length:calc(11.5px_+_var(--type-adjust))] text-[var(--ink-3)]">{att.uploadState === 'error' ? att.errorMessage : att.size}</span>
                </span>
                <button type="button" className="icon-btn icon-btn-sm" aria-label={`Remove ${att.name}`} onClick={() => updateDraft(draft.id, { attachments: draft.attachments.filter(a => a.id !== att.id) }, true)}><X /></button>
              </div>
            ))}
          </div>
        )}
        {isDragOver && <div className="drop-veil"><Paperclip />Drop files to attach</div>}
      </div>

      {linkPromptOpen && (
        <form onSubmit={handleInsertLink} className="cmp-link">
          <Link2 />
          <input type="url" value={linkUrl} onChange={e => setLinkUrl(e.target.value)} placeholder="https://example.com" className="input flex-1" autoFocus aria-label="Link address" />
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLinkPromptOpen(false)}>Cancel</button>
          <button type="submit" className="btn btn-primary btn-sm">Apply</button>
        </form>
      )}

      {formatBarOpen && !draft.plainTextMode && (
        <div role="toolbar" aria-label="Formatting options" className="cmp-toolbar">
          <Tool cmd="undo" label="Undo"><Undo2 /></Tool>
          <Tool cmd="redo" label="Redo"><Redo2 /></Tool>
          <span className="tool-sep" />
          <select aria-label="Font size" defaultValue="3" onChange={e => runExecCommand('fontSize', e.target.value)} className="tool-select">
            <option value="1">10px</option><option value="2">13px</option><option value="3">16px</option><option value="4">18px</option><option value="5">24px</option><option value="6">32px</option><option value="7">48px</option>
          </select>
          <span className="tool-sep" />
          <Tool cmd="bold" label="Bold, Ctrl+B"><Bold /></Tool>
          <Tool cmd="italic" label="Italic, Ctrl+I"><Italic /></Tool>
          <Tool cmd="underline" label="Underline, Ctrl+U"><Underline /></Tool>
          <button ref={colorBtnRef} type="button" className="tool" onMouseDown={keep} onClick={() => setColorPickerOpen(c => c === 'text' ? null : 'text')} title="Text color" aria-label="Text color" aria-expanded={colorPickerOpen === 'text'}><Type /></button>
          <button ref={hiliteBtnRef} type="button" className="tool" onMouseDown={keep} onClick={() => setColorPickerOpen(c => c === 'bg' ? null : 'bg')} title="Highlight" aria-label="Background highlight" aria-expanded={colorPickerOpen === 'bg'}><Highlighter /></button>
          <span className="tool-sep" />
          <Tool cmd="insertUnorderedList" label="Bulleted list"><List /></Tool>
          <Tool cmd="insertOrderedList" label="Numbered list"><ListOrdered /></Tool>
          <button type="button" className="tool" onMouseDown={keep} onClick={() => { saveSelection(); setLinkPromptOpen(v => !v); }} title="Insert link" aria-label="Insert link"><Link2 /></button>
          <Menu label="More formatting" icon={<MoreHorizontal />} className="tool" align="start" width={230} items={[
            { label: 'Strikethrough', icon: <Strikethrough />, onSelect: () => runExecCommand('strikeThrough') },
            { label: 'Quote', icon: <Quote />, onSelect: () => runExecCommand('formatBlock', 'blockquote') },
            'separator',
            { label: 'Align left', icon: <AlignLeft />, onSelect: () => runExecCommand('justifyLeft') },
            { label: 'Align center', icon: <AlignCenter />, onSelect: () => runExecCommand('justifyCenter') },
            { label: 'Align right', icon: <AlignRight />, onSelect: () => runExecCommand('justifyRight') },
            'separator',
            { label: 'Increase indent', icon: <IndentIncrease />, onSelect: () => runExecCommand('indent') },
            { label: 'Decrease indent', icon: <IndentDecrease />, onSelect: () => runExecCommand('outdent') },
            'separator',
            { label: 'Clear formatting', icon: <RemoveFormatting />, onSelect: () => runExecCommand('removeFormat') },
          ]} />
          <Popover open={colorPickerOpen === 'text'} onClose={() => setColorPickerOpen(null)} anchor={colorBtnRef} side="top" className="swatches" label="Text color">
            {TEXT_COLORS.map(hex => <button key={hex} type="button" onMouseDown={keep} onClick={() => { runExecCommand('foreColor', hex); setColorPickerOpen(null); }} style={{ background: hex }} aria-label={`Text color ${hex}`} />)}
          </Popover>
          <Popover open={colorPickerOpen === 'bg'} onClose={() => setColorPickerOpen(null)} anchor={hiliteBtnRef} side="top" className="swatches" label="Highlight color">
            {HIGHLIGHT_COLORS.map(hex => <button key={hex} type="button" onMouseDown={keep} data-none={hex === 'transparent'} onClick={() => { runExecCommand('hiliteColor', hex); setColorPickerOpen(null); }} style={hex === 'transparent' ? undefined : { background: hex }} aria-label={hex === 'transparent' ? 'No highlight' : `Highlight ${hex}`} />)}
          </Popover>
        </div>
      )}

      {/* Complete, Unclipped Gmail Footer Toolbar */}
      <div ref={footerRef} className="cmp-footer">
        <button type="button" onClick={handleSend} className="cmp-send-btn">Send</button>
        <button type="button" className="cmp-tool-btn" aria-pressed={formatBarOpen && !draft.plainTextMode} title="Formatting options" aria-label="Formatting options"
          onClick={() => { if (draft.plainTextMode) { showToast('Switch off plain text mode to use rich formatting'); return; } setFormatBarOpen(v => !v); }}><Type /></button>
        <input ref={fileInputRef} type="file" multiple onChange={e => { handleFilesSelected(e.target.files); e.target.value = ''; }} className="hidden" />
        <button type="button" className="cmp-tool-btn" onClick={() => fileInputRef.current?.click()} title="Attach files" aria-label="Attach files"><Paperclip /></button>
        <VariablePicker onBeforeOpen={saveSelection} onInsert={token=>{if(draft.plainTextMode){const el=plainRef.current;const a=el?.selectionStart??draft.bodyText.length;const b=el?.selectionEnd??a;updateDraft(draft.id,{bodyText:draft.bodyText.slice(0,a)+token+draft.bodyText.slice(b)},true);}else{editorRef.current?.focus();restoreSelection();document.execCommand('insertText',false,token);syncFromEditor(true);}}}/>
        {!narrowReply && <button type="button" className="cmp-tool-btn" onClick={() => { saveSelection(); setLinkPromptOpen(v => !v); }} title="Insert link" aria-label="Insert link"><Link2 /></button>}
        {!narrowReply && <button type="button" className="cmp-tool-btn" aria-pressed={emojiMenuOpen} onClick={() => { setAiOpen(false); setEmojiMenuOpen(v => !v); }} title="Insert emoji" aria-label="Insert emoji"><Smile /></button>}
        {settings.aiAssistantEnabled && <div ref={aiWrapRef} className="relative">
          <button type="button" className="cmp-tool-btn" aria-pressed={aiOpen} onClick={() => { setEmojiMenuOpen(false); setAiOpen(v => !v); }} title="AI compose and reply" aria-label="AI compose and reply"><Sparkles /></button>
          {aiOpen && (
            <AiComposePopover channel="email" hasThreadContext={Boolean(thread)} hasExistingText={draft.bodyText.trim().length > 0} currentText={draft.bodyText} currentSubject={draft.subject}
              threadContext={thread?.messages.slice(-4).map(m => ({ sender: m.fromName, text: m.bodyText }))}
              leadSummary={draftLead ? { company: draftLead.company, ownerName: getOwnerFullName(draftLead.ownerFirstName, draftLead.ownerLastName), bankName: draftLead.bankName, status: draftLead.status } : undefined}
              onAccept={handleAcceptAi} onClose={() => setAiOpen(false)} align="left" />
          )}
        </div>}
        <Menu label="Templates" icon={<FileText />} className="cmp-tool-btn" width={250} items={[...EMAIL_TEMPLATES,...settings.customEmailTemplates].map(tpl => ({ label: tpl.label, onSelect: () => applyTemplate(tpl) }))} />
        {!narrowReply && <button
          type="button"
          className="cmp-tool-btn"
          data-tracked={draft.trackingEnabled || undefined}
          title={draft.trackingEnabled ? 'Email tracking on (click to turn off)' : 'Email tracking off (click to turn on)'}
          aria-label="Toggle email open tracking"
          aria-pressed={draft.trackingEnabled}
          onClick={() => updateDraft(draft.id, { trackingEnabled: !draft.trackingEnabled }, true)}
        >
          <MailsuiteDoubleCheckIcon />
        </button>}
        {undoSnapshot && <button type="button" className="link ml-1" onClick={handleUndoAi}>Undo AI</button>}
        <span className="flex-1" />
        <Menu label="More compose options" width={250} className="cmp-tool-btn" items={moreItems} />
        <button type="button" className="cmp-tool-btn" data-danger="true" onClick={() => discardDraft(draft.id)} title="Discard draft" aria-label="Discard draft"><Trash2 /></button>
        <Popover open={emojiMenuOpen} onClose={() => setEmojiMenuOpen(false)} anchor={footerRef} side="top" align="start" className="emoji-pop" label="Emoji">
          {QUICK_EMOJIS.map(em => <button key={em} type="button" onClick={() => { handleInsertTextOrHtml(em, em); setEmojiMenuOpen(false); }}>{em}</button>)}
        </Popover>
      </div>
    </div>
  );
}
