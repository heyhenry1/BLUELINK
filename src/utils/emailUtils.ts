import type { EmailThread, EmailThreadMessage, EmailTrackingInfo } from '../types/crm';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

export function isValidEmail(address: string): boolean {
  return EMAIL_REGEX.test(address.trim());
}

export function parseRecipientList(raw: string): { valid: string[]; invalid: string[] } {
  const parts = raw
    .split(/[,;\n]+/)
    .map((p) => {
      const angle = p.match(/<([^>]+)>/);
      return (angle ? angle[1] : p).trim();
    })
    .filter(Boolean);

  const seen = new Set<string>();
  const valid: string[] = [];
  const invalid: string[] = [];

  for (const addr of parts) {
    const lower = addr.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    if (isValidEmail(addr)) {
      valid.push(addr);
    } else {
      invalid.push(addr);
    }
  }
  return { valid, invalid };
}

/** Resolve typed-but-not-tokenized addresses when sending; invalid text is never silently discarded. */
export function resolveDraftRecipients(draft: Pick<import('../types/crm').EmailDraft, 'to' | 'cc' | 'bcc' | 'pendingRecipients'>) {
  const result = { to: [] as string[], cc: [] as string[], bcc: [] as string[], invalid: [] as string[] };
  for (const field of ['to', 'cc', 'bcc'] as const) {
    const pending = parseRecipientList(draft.pendingRecipients?.[field] ?? '');
    const seen = new Set<string>();
    for (const address of [...draft[field], ...pending.valid]) {
      if (!isValidEmail(address)) { result.invalid.push(address); continue; }
      const key = address.trim().toLowerCase();
      if (!seen.has(key)) { seen.add(key); result[field].push(address.trim()); }
    }
    result.invalid.push(...pending.invalid);
  }
  return result;
}

export function htmlToPlainText(html: string): string {
  if (!html) return '';
  if (typeof document !== 'undefined') {
    const div = document.createElement('div');
    div.innerHTML = sanitizeEmailHtml(html);
    const text = div.innerText || div.textContent || '';
    return text.replace(/\n{3,}/g, '\n\n').trim();
  }
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function plainTextToHtml(text: string): string {
  if (!text) return '';
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return escaped
    .split(/\n{2,}/)
    .map((para) => `<p>${para.replace(/\n/g, '<br />')}</p>`)
    .join('');
}

const ALLOWED_TAGS = new Set([
  'P',
  'BR',
  'DIV',
  'SPAN',
  'STRONG',
  'B',
  'EM',
  'I',
  'U',
  'S',
  'STRIKE',
  'UL',
  'OL',
  'LI',
  'BLOCKQUOTE',
  'A',
  'FONT',
  'H1',
  'H2',
  'H3',
  'HR',
]);

export function sanitizeEmailHtml(dirtyHtml: string, allowRemoteImages = false): string {
  if (!dirtyHtml) return '';
  if (typeof DOMParser === 'undefined') {
    let cleaned = dirtyHtml
      .replace(/<(script|style|iframe|object|embed)[\s\S]*?<\/\1>/gi, '')
      .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/javascript:/gi, '');
    if (!allowRemoteImages) {
      cleaned = cleaned.replace(
        /<img\b[^>]*src\s*=\s*["']https?:\/\/[^"']*["'][^>]*>/gi,
        ''
      );
    }
    return cleaned;
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${dirtyHtml}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';

  const walk = (node: Node) => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as HTMLElement;
        const tag = el.tagName.toUpperCase();

        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'IFRAME' || tag === 'OBJECT' || tag === 'EMBED') {
          el.remove();
          continue;
        }

        if (tag === 'IMG') {
          const src = (el.getAttribute('src') || '').trim();
          const isRemote = /^https?:\/\//i.test(src);
          if (isRemote && !allowRemoteImages) {
            el.remove();
            continue;
          }
          if (!/^data:image\/(png|jpeg|gif|webp);base64,/i.test(src) && !isRemote) {
            el.remove();
            continue;
          }
          Array.from(el.attributes).forEach((attr) => {
            if (!['src', 'alt', 'width', 'height'].includes(attr.name.toLowerCase())) {
              el.removeAttribute(attr.name);
            }
          });
          el.setAttribute('referrerpolicy', 'no-referrer');
          continue;
        }

        if (!ALLOWED_TAGS.has(tag)) {
          const frag = doc.createDocumentFragment();
          while (el.firstChild) frag.appendChild(el.firstChild);
          el.replaceWith(frag);
          walk(node);
          continue;
        }

        // Sanitize attributes
        Array.from(el.attributes).forEach((attr) => {
          const name = attr.name.toLowerCase();
          const val = attr.value.trim();
          if (name.startsWith('on')) {
            el.removeAttribute(attr.name);
            return;
          }
          if (tag === 'A' && name === 'href') {
            if (!/^(https?:|mailto:|tel:)/i.test(val)) {
              el.removeAttribute('href');
            } else {
              el.setAttribute('target', '_blank');
              el.setAttribute('rel', 'noopener noreferrer');
            }
            return;
          }
          if (name === 'style') {
            // Allow only safe inline typography styles
            const safeDecls = val
              .split(';')
              .map((d) => d.trim())
              .filter((d) =>
                /^(color|background-color|text-align|font-family|font-size|font-weight|font-style|text-decoration|margin-left)\s*:/i.test(
                  d
                )
              )
              .filter((d) => !/url\(|expression\(|javascript:/i.test(d));
            if (safeDecls.length > 0) {
              el.setAttribute('style', safeDecls.join('; '));
            } else {
              el.removeAttribute('style');
            }
            return;
          }
          if (tag === 'FONT' && ['color', 'face', 'size'].includes(name)) {
            return;
          }
          if (!['href', 'target', 'rel'].includes(name)) {
            el.removeAttribute(attr.name);
          }
        });

        walk(el);
      }
    }
  };

  walk(root);
  return root.innerHTML;
}

export function getLatestMessage(thread: EmailThread): EmailThreadMessage | undefined {
  return thread.messages[thread.messages.length - 1];
}

export function getThreadTrackingSummary(thread: EmailThread): EmailTrackingInfo | null {
  for (let i = thread.messages.length - 1; i >= 0; i -= 1) {
    const m = thread.messages[i];
    if (m.direction === 'out' && m.tracking) {
      return m.tracking;
    }
  }
  return null;
}

export function threadHasAttachments(thread: EmailThread): boolean {
  return thread.messages.some((m) => (m.attachments?.length ?? 0) > 0);
}

export function threadHasRemoteImages(thread: EmailThread): boolean {
  return thread.messages.some(
    (m) => m.hasRemoteImages || /<img[^>]+src=["']https?:\/\//i.test(m.bodyHtml)
  );
}

// Accurate GSM-7 vs UCS-2 SMS segment calculator
const GSM7_REGEX =
  /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/;

export function computeSmsSegments(text: string): {
  chars: number;
  segments: number;
  perSegment: number;
  encoding: 'GSM-7' | 'Unicode';
} {
  const chars = text.length;
  if (chars === 0) {
    return { chars: 0, segments: 0, perSegment: 160, encoding: 'GSM-7' };
  }
  const isGsm = GSM7_REGEX.test(text);
  if (isGsm) {
    const single = 160;
    const multi = 153;
    const segments = chars <= single ? 1 : Math.ceil(chars / multi);
    return { chars, segments, perSegment: chars <= single ? single : multi, encoding: 'GSM-7' };
  }
  const single = 70;
  const multi = 67;
  const segments = chars <= single ? 1 : Math.ceil(chars / multi);
  return { chars, segments, perSegment: chars <= single ? single : multi, encoding: 'Unicode' };
}

export function formatBytesCompact(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const MAX_ATTACHMENT_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB per file
export const ALLOWED_ATTACHMENT_EXTS = [
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.csv',
  '.txt',
];

export function validateAttachmentFile(file: File): { ok: boolean; error?: string } {
  if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
    return { ok: false, error: `${file.name} exceeds 10 MB limit` };
  }
  const lower = file.name.toLowerCase();
  const allowed = ALLOWED_ATTACHMENT_EXTS.some((ext) => lower.endsWith(ext));
  if (!allowed) {
    return { ok: false, error: `${file.name} file type is not permitted` };
  }
  return { ok: true };
}
