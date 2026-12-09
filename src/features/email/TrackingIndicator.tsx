import React from 'react';
import { AlertCircle, Check, CheckCheck, Clock } from 'lucide-react';
import type { EmailTrackingInfo } from '../../types/crm';

interface TrackingIndicatorProps {
  tracking?: EmailTrackingInfo | null;
  compact?: boolean;
}

export function TrackingIndicator({ tracking, compact = false }: TrackingIndicatorProps) {
  if (!tracking) return null;

  // Failed send: never show a sent checkmark
  if (tracking.sendState === 'failed') {
    const title = tracking.errorDetail
      ? `Send failed: ${tracking.errorDetail}`
      : 'Send failed';
    return (
      <span
        title={title}
        aria-label={title}
        className="inline-flex shrink-0 items-center text-[var(--bad)]"
      >
        <AlertCircle className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
      </span>
    );
  }

  // Queued send: never show a sent checkmark
  if (tracking.sendState === 'queued') {
    return (
      <span
        title="Queued for mail transport"
        aria-label="Queued for mail transport"
        className="inline-flex shrink-0 items-center text-[var(--muted)]"
      >
        <Clock className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
      </span>
    );
  }

  // Tracking disabled: show single muted grey check only (transport accepted, tracking off)
  if (!tracking.enabled) {
    return (
      <span
        title="Sent (tracking off)"
        aria-label="Sent, tracking off"
        className="inline-flex shrink-0 items-center text-[var(--dim)]"
      >
        <Check className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
      </span>
    );
  }

  // Valid tracking open event recorded
  if (tracking.openCount > 0) {
    const isProxyOnly = Boolean(tracking.suspectedAutomatedOnly);
    const openLabel = isProxyOnly
      ? `Suspected automated scan, ${tracking.lastOpenedAt ?? 'Recorded'} (${tracking.openCount})`
      : `Open detected, Latest: ${tracking.lastOpenedAt ?? 'Recorded'}, ${tracking.openCount} ${
          tracking.openCount === 1 ? 'event' : 'events'
        }`;

    return (
      <span
        title={openLabel}
        aria-label={openLabel}
        className={`inline-flex shrink-0 items-center ${
          isProxyOnly ? 'text-[var(--muted)]' : 'text-[var(--ok)]'
        }`}
      >
        <CheckCheck className={compact ? 'h-3.5 w-3.5' : 'h-[14px] w-[14px]'} />
      </span>
    );
  }

  // Sent and transport-accepted, no open detected yet
  return (
    <span
      title="Sent (accepted by transport, no open detected yet)"
      aria-label="Sent, no open detected yet"
      className="inline-flex shrink-0 items-center text-[var(--muted)]"
    >
      <Check className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
    </span>
  );
}
