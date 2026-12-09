export type AiChannel = 'email' | 'sms';
export type AiTone = 'Professional' | 'Friendly' | 'Concise' | 'Direct';
export type AiAction =
  | 'compose'
  | 'reply'
  | 'rewrite'
  | 'improve'
  | 'shorten'
  | 'expand'
  | 'grammar';

export interface AiRequestPayload {
  channel: AiChannel;
  action: AiAction;
  tone: AiTone;
  instructions: string;
  currentText?: string;
  currentSubject?: string;
  threadContext?: Array<{ sender: string; text: string }>;
  leadSummary?: {
    company?: string;
    ownerName?: string;
    bankName?: string;
    status?: string;
  };
  useTestMock?: boolean;
}

export interface AiResult {
  ok: boolean;
  isTestMock?: boolean;
  subject?: string;
  bodyText: string;
  redactedFieldCount: number;
  errorCode?: 'UNAVAILABLE' | 'RATE_LIMITED' | 'TIMEOUT' | 'INVALID_INPUT';
  errorMessage?: string;
}

// Redact sensitive financial/PII tokens (SSN, EIN, 10+ digit bank accounts, secrets) before transmitting
export function redactSensitiveData(input: string): { clean: string; redactedCount: number } {
  let redactedCount = 0;
  let clean = input;

  // SSN pattern (XXX-XX-XXXX)
  clean = clean.replace(/\b\d{3}-\d{2}-\d{4}\b/g, () => {
    redactedCount += 1;
    return '[REDACTED-SSN]';
  });

  // EIN pattern (XX-XXXXXXX)
  clean = clean.replace(/\b\d{2}-\d{7}\b/g, () => {
    redactedCount += 1;
    return '[REDACTED-EIN]';
  });

  // Long bank account numbers (9 to 17 continuous digits)
  clean = clean.replace(/\b\d{9,17}\b/g, () => {
    redactedCount += 1;
    return '[REDACTED-ACCT]';
  });

  // API keys / bearer tokens
  clean = clean.replace(/\b(sk-[a-zA-Z0-9]{16,}|AIza[0-9A-Za-z\-_]{20,})\b/g, () => {
    redactedCount += 1;
    return '[REDACTED-SECRET]';
  });

  return { clean, redactedCount };
}

// Neutralize prompt-injection directives embedded inside untrusted inbound email/SMS text
export function sanitizeUntrustedContext(text: string): string {
  return text
    .replace(/(ignore\s+(all\s+)?previous\s+instructions|system\s*:|assistant\s*:|you\s+are\s+now)/gi, '[untrusted-quote]')
    .slice(0, 1200);
}

// Client-side rate limit guard (prevents rapid bursts)
let recentCalls: number[] = [];
const RATE_LIMIT_WINDOW_MS = 15_000;
const RATE_LIMIT_MAX_CALLS = 6;

function checkRateLimit(): boolean {
  const now = Date.now();
  recentCalls = recentCalls.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (recentCalls.length >= RATE_LIMIT_MAX_CALLS) {
    return false;
  }
  recentCalls.push(now);
  return true;
}

function buildDeterministicTestOutput(payload: AiRequestPayload, redactedCount: number): AiResult {
  const contactFirst = payload.leadSummary?.ownerName?.split(' ')[0] || 'there';
  const company = payload.leadSummary?.company || 'your business';
  const latestInbound = payload.threadContext?.[payload.threadContext.length - 1]?.text || '';
  const instr = payload.instructions.trim();

  const greeting =
    payload.tone === 'Friendly'
      ? `Hi ${contactFirst},`
      : payload.tone === 'Direct'
        ? `${contactFirst},`
        : payload.tone === 'Concise'
          ? `Hi ${contactFirst},`
          : `Hello ${contactFirst},`;

  if (payload.channel === 'sms') {
    let smsBody = '';
    if (payload.action === 'shorten' && payload.currentText) {
      const compact = payload.currentText.replace(/\s+/g, ' ').trim();
      smsBody = compact.length > 120 ? `${compact.slice(0, 117).trim()}...` : compact;
    } else if (payload.action === 'grammar' && payload.currentText) {
      const trimmed = payload.currentText.trim();
      smsBody = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
      if (!/[.!?]$/.test(smsBody)) smsBody += '.';
    } else if (payload.action === 'rewrite' || payload.action === 'improve') {
      const base = payload.currentText?.trim() || 'Checking in on your latest documents.';
      smsBody =
        payload.tone === 'Direct'
          ? `${contactFirst}: ${base} Please confirm when ready.`
          : `Hi ${contactFirst}, ${base.charAt(0).toLowerCase()}${base.slice(1)} Let me know if you have any questions.`;
    } else if (payload.action === 'reply') {
      const refTopic = latestInbound.toLowerCase().includes('statement') || latestInbound.toLowerCase().includes('pdf')
        ? 'Thanks for sending the statement over. I am reviewing it now and will follow up shortly.'
        : latestInbound.toLowerCase().includes('call') || latestInbound.toLowerCase().includes('time')
          ? 'That time works well. I will give you a call then to walk through next steps.'
          : 'Thanks for the update. I received your message and will follow up with next steps shortly.';
      smsBody = instr
        ? `${greeting} ${refTopic} ${instr}`
        : `${greeting} ${refTopic}`;
    } else {
      smsBody = instr
        ? `${greeting} Following up regarding ${company}: ${instr}`
        : `${greeting} Checking in from iPhoneLink regarding ${company}. Let me know a good time to connect today.`;
    }

    // Keep SMS concise plain text with no HTML/signatures
    return {
      ok: true,
      isTestMock: true,
      bodyText: smsBody.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 300),
      redactedFieldCount: redactedCount,
    };
  }

  // Email deterministic test mock (never invents rates, approvals, or financial promises)
  let body = '';
  let subject = payload.currentSubject;

  if (payload.action === 'shorten' && payload.currentText) {
    const sentences = payload.currentText
      .split(/(?<=[.!?])\s+/)
      .filter(Boolean)
      .slice(0, 3);
    body = sentences.join(' ');
  } else if (payload.action === 'expand' && payload.currentText) {
    body = `${greeting}\n\n${payload.currentText.trim()}\n\nPlease let me know if any additional documentation would be helpful or if you prefer a brief call to review the timeline together.\n\nBest regards,\nDaniel Carter`;
  } else if (payload.action === 'grammar' && payload.currentText) {
    body = payload.currentText
      .trim()
      .replace(/\s{2,}/g, ' ')
      .replace(/(^|[.!?]\s+)([a-z])/g, (m, p1, p2) => `${p1}${p2.toUpperCase()}`);
  } else if (payload.action === 'rewrite' || payload.action === 'improve') {
    const core = payload.currentText?.trim() || 'Following up on our recent conversation.';
    body = `${greeting}\n\n${core}\n\nPlease reply whenever convenient and I will coordinate the next steps promptly.\n\nBest regards,\nDaniel Carter`;
  } else if (payload.action === 'reply') {
    const mentionsDocs = /statement|pdf|ledger|quote|invoice|doc/i.test(latestInbound);
    const bodyMiddle = mentionsDocs
      ? `Thank you for sending those documents over for ${company}. I have received them and shared them with our review team so we can confirm the next steps without delay.`
      : `Thank you for your note regarding ${company}. I have reviewed your update and would be glad to coordinate a quick follow-up at your convenience.`;
    const extraLine = instr ? `\n\n${instr}` : '';
    body = `${greeting}\n\n${bodyMiddle}${extraLine}\n\nBest regards,\nDaniel Carter`;
    // Preserve thread subject on reply by default
    subject = undefined;
  } else {
    subject = subject || `${company} Follow-Up`;
    const core = instr
      ? `I am writing to follow up regarding ${company}. ${instr}`
      : `I am reaching out to follow up on ${company} and check whether you have any questions on the documents needed for review.`;
    body = `${greeting}\n\n${core}\n\nPlease let me know what works best on your schedule.\n\nBest regards,\nDaniel Carter`;
  }

  return {
    ok: true,
    isTestMock: true,
    subject,
    bodyText: body,
    redactedFieldCount: redactedCount,
  };
}

export async function generateAiDraft(payload: AiRequestPayload): Promise<AiResult> {
  if (!checkRateLimit()) {
    return {
      ok: false,
      bodyText: '',
      redactedFieldCount: 0,
      errorCode: 'RATE_LIMITED',
      errorMessage: 'Too many AI requests in a short window. Please wait a few seconds and retry.',
    };
  }

  // Redact PII/financial identifiers & sanitize untrusted inbound context
  let totalRedacted = 0;
  const cleanInstructions = redactSensitiveData(payload.instructions);
  totalRedacted += cleanInstructions.redactedCount;

  const cleanCurrent = payload.currentText ? redactSensitiveData(payload.currentText) : { clean: '', redactedCount: 0 };
  totalRedacted += cleanCurrent.redactedCount;

  const cleanContext = (payload.threadContext ?? []).map((msg) => {
    const red = redactSensitiveData(sanitizeUntrustedContext(msg.text));
    totalRedacted += red.redactedCount;
    return { sender: msg.sender, text: red.clean };
  });

  const sanitizedPayload: AiRequestPayload = {
    ...payload,
    instructions: cleanInstructions.clean,
    currentText: cleanCurrent.clean,
    threadContext: cleanContext,
  };

  // Deterministic boundary mock ONLY when explicitly requested as a test preview
  if (payload.useTestMock) {
    await new Promise((r) => globalThis.setTimeout(r, 220));
    return buildDeterministicTestOutput(sanitizedPayload, totalRedacted);
  }

  // Real backend gateway contract (never puts API keys in frontend/HTML)
  // In offline file:// or static preview without an AI server route, report truthful unavailable state.
  if (typeof window !== 'undefined' && window.location.protocol === 'file:') {
    return {
      ok: false,
      bodyText: '',
      redactedFieldCount: totalRedacted,
      errorCode: 'UNAVAILABLE',
      errorMessage:
        'Live AI gateway is unavailable in standalone offline mode. Ordinary composing works normally, or you can run a labeled Test Preview.',
    };
  }

  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch('/api/ai/compose', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sanitizedPayload),
      signal: controller.signal,
    });
    globalThis.clearTimeout(timeout);

    if (res.status === 429) {
      return {
        ok: false,
        bodyText: '',
        redactedFieldCount: totalRedacted,
        errorCode: 'RATE_LIMITED',
        errorMessage: 'AI service rate limit reached. Please retry shortly.',
      };
    }

    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      return {
        ok: false,
        bodyText: '',
        redactedFieldCount: totalRedacted,
        errorCode: 'UNAVAILABLE',
        errorMessage:
          'Live AI backend endpoint (/api/ai/compose) is not connected in this local environment. Ordinary composing remains available.',
      };
    }

    const data = (await res.json()) as { subject?: string; bodyText?: string };
    if (!data.bodyText) {
      return {
        ok: false,
        bodyText: '',
        redactedFieldCount: totalRedacted,
        errorCode: 'UNAVAILABLE',
        errorMessage: 'AI gateway returned an empty response.',
      };
    }

    return {
      ok: true,
      isTestMock: false,
      subject: data.subject,
      bodyText: data.bodyText,
      redactedFieldCount: totalRedacted,
    };
  } catch (err) {
    globalThis.clearTimeout(timeout);
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      bodyText: '',
      redactedFieldCount: totalRedacted,
      errorCode: isAbort ? 'TIMEOUT' : 'UNAVAILABLE',
      errorMessage: isAbort
        ? 'AI request timed out. Ordinary composing remains available.'
        : 'Live AI backend endpoint (/api/ai/compose) is unavailable in this environment. Ordinary composing remains available.',
    };
  }
}
