import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Clock, Eye, EyeOff, Mail, MessageCircle, MessageSquare, X } from 'lucide-react';
import type { CampaignDeliveryRecord, CampaignRecordStatus } from '../../types/campaign';
import { TrackingIndicator } from '../email/TrackingIndicator';

interface CampaignRecordDrawerProps {
  record: CampaignDeliveryRecord | null;
  siblingRecords: CampaignDeliveryRecord[];
  onSelectRecord: (record: CampaignDeliveryRecord) => void;
  onClose: () => void;
}

export function formatRecordStatusLabel(status: CampaignRecordStatus): string {
  switch (status) {
    case 'open_detected':
      return 'Opened';
    case 'draft':
      return 'Draft';
    case 'ready':
      return 'Ready';
    case 'scheduled':
      return 'Scheduled';
    case 'queued':
      return 'Queued';
    case 'sending':
      return 'Sending';
    case 'sent':
      return 'Sent';
    case 'delivered':
      return 'Delivered';
    case 'replied':
      return 'Replied';
    case 'failed':
      return 'Failed';
    case 'bounced':
      return 'Bounced';
    case 'skipped':
      return 'Skipped';
    case 'suppressed':
      return 'Suppressed';
    case 'paused':
      return 'Paused';
    case 'canceled':
      return 'Canceled';
    case 'completed':
      return 'Completed';
    default:
      return 'Unknown';
  }
}

export type StatusTone = 'success' | 'info' | 'warning' | 'danger' | 'neutral';

export function getStatusTone(status: CampaignRecordStatus): StatusTone {
  switch (status) {
    case 'open_detected':
    case 'delivered':
    case 'replied':
    case 'completed':
      return 'success';
    case 'sent':
    case 'sending':
      return 'info';
    case 'queued':
    case 'scheduled':
    case 'ready':
    case 'paused':
      return 'warning';
    case 'failed':
    case 'bounced':
    case 'suppressed':
      return 'danger';
    default:
      return 'neutral';
  }
}

const channelLabelOf = (c: CampaignDeliveryRecord['channel']) => (c === 'email' ? 'Email' : c === 'sms' ? 'SMS' : 'WhatsApp');
const ChannelIcon = ({ channel }: { channel: CampaignDeliveryRecord['channel'] }) =>
  channel === 'email' ? <Mail /> : channel === 'sms' ? <MessageSquare /> : <MessageCircle />;

export function CampaignRecordDrawer({ record, siblingRecords, onSelectRecord, onClose }: CampaignRecordDrawerProps) {
  const [bccRevealed, setBccRevealed] = useState(false);

  useEffect(() => {
    setBccRevealed(false);
  }, [record?.id]);

  useEffect(() => {
    if (!record) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [record, onClose]);

  if (!record) return null;
  const bccList = record.emailBcc ?? [];
  const hasBcc = record.channel === 'email' && bccList.length >= 1;
  const opens = record.channel === 'email' && record.emailTracking && record.emailTracking.openCount >= 1 ? record.emailTracking : null;

  return createPortal(
    <>
      <div className="drawer-layer" onMouseDown={onClose} />
      <aside className="drawer record-drawer" role="dialog" aria-modal="true" aria-label={`Details for ${record.company}`}>
        <header className="drawer-head">
          <div className="min-w-0 flex-1">
            <div className="drawer-kicker num">
              Lead {record.leadNumber}, {record.repName}, {record.sheetName}
            </div>
            <h2 className="drawer-title">{record.company}</h2>
            <div className="drawer-sub">{record.ownerName}</div>
          </div>
          <button type="button" className="drawer-close-btn" aria-label="Close record details" title="Close" onClick={onClose}>
            <X />
          </button>
        </header>

        <div className="scroll drawer-body">
          <div className="record-hero">
            <span className="channel-cell" data-channel={record.channel}>
              <ChannelIcon channel={record.channel} />
              {channelLabelOf(record.channel)}
            </span>
            <span className="inline-flex items-center gap-3">
              <span className="status" data-tone={getStatusTone(record.status)} data-live={record.status === 'sending'}>
                {formatRecordStatusLabel(record.status)}
              </span>
              {record.channel === 'email' && record.emailTracking && <TrackingIndicator tracking={record.emailTracking} />}
            </span>
          </div>

          {(record.errorReason || record.partialOutcomeNote) && (
            <div className="flex flex-col gap-2">
              {record.errorReason && (
                <div className="callout" data-tone="danger">
                  <AlertCircle />
                  <div>{record.errorReason}</div>
                </div>
              )}
              {record.partialOutcomeNote && (
                <div className="callout" data-tone="warning">
                  <div>{record.partialOutcomeNote}</div>
                </div>
              )}
            </div>
          )}

          <dl className="facts">
            <dt>{record.channel === 'email' ? 'To' : 'Phone'}</dt>
            <dd className="break-all">{record.primaryRecipient}</dd>
            {hasBcc && (
              <>
                <dt>Bcc</dt>
                <dd>
                  <span className="inline-flex items-center gap-3">
                    <span className="muted">{bccList.length} hidden {bccList.length === 1 ? 'address' : 'addresses'}</span>
                    <button type="button" className="link inline-flex items-center gap-1.5" onClick={() => setBccRevealed((v) => !v)}>
                      {bccRevealed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      {bccRevealed ? 'Hide' : 'Reveal'}
                    </button>
                  </span>
                  {bccRevealed && (
                    <ul className="bcc-list num">
                      {bccList.map((addr) => <li key={addr}>{addr}</li>)}
                    </ul>
                  )}
                </dd>
              </>
            )}
            <dt>Sender</dt>
            <dd>{record.senderIdentity}</dd>
            <dt>Template</dt>
            <dd>{record.templateName}</dd>
            <dt>Campaign</dt>
            <dd>{record.campaignName}</dd>
            <dt>Recorded</dt>
            <dd className="num">{record.timeLabel}</dd>
            {record.nextScheduledTime && (
              <>
                <dt>Next send</dt>
                <dd className="num inline-flex items-center gap-2"><Clock className="h-4 w-4 text-[var(--amber-600)]" />{record.nextScheduledTime}</dd>
              </>
            )}
            {opens && (
              <>
                <dt>Opens</dt>
                <dd className="text-[var(--emerald-600)]">
                  {opens.openCount} detected{opens.lastOpenedAt ? `, last ${opens.lastOpenedAt}` : ''}
                </dd>
              </>
            )}
            {record.channel === 'whatsapp' && record.whatsappReadAt && (
              <>
                <dt>Read</dt>
                <dd>{record.whatsappReadAt}</dd>
              </>
            )}
            <dt>Backend status</dt>
            <dd className="num muted">{record.rawBackendStatus}</dd>
          </dl>

          {siblingRecords.length >= 1 && (
            <section>
              <div className="section-label">Other channels for this lead</div>
              <div className="list-rows">
                {siblingRecords.map((sib) => (
                  <button key={sib.id} type="button" className="list-row" onClick={() => onSelectRecord(sib)}>
                    <span className="channel-cell" data-channel={sib.channel}>
                      <ChannelIcon channel={sib.channel} />
                      {channelLabelOf(sib.channel)}
                    </span>
                    <span className="status" data-tone={getStatusTone(sib.status)}>{formatRecordStatusLabel(sib.status)}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {record.attemptHistory.length >= 1 && (
            <section>
              <div className="section-label">Attempts <span className="num muted">{record.attemptHistory.length}</span></div>
              <ol className="timeline">
                {record.attemptHistory.map((att) => (
                  <li key={`${record.id}-att-${att.attemptNumber}`} data-tone={getStatusTone(att.status)}>
                    <div className="timeline-head">
                      <strong>{formatRecordStatusLabel(att.status)}</strong>
                      <span className="num muted">{att.timestamp}</span>
                    </div>
                    <div className="muted">{att.detail}</div>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </aside>
    </>,
    document.body
  );
}
