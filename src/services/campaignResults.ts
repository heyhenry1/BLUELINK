import type { CampaignDeliveryRecord, CampaignRecordStatus } from '../types/campaign';

export type CampaignActivityView = 'all' | 'email' | 'messages';
export type CampaignActivityStatus = CampaignRecordStatus | 'all' | 'email_issues' | 'message_issues';
export type CampaignActivitySort = 'company' | 'channel' | 'repSheet' | 'status' | 'time';
export interface CampaignActivityFilters {
  view: CampaignActivityView;
  platform: 'all' | 'sms' | 'whatsapp';
  status: CampaignActivityStatus;
  search: string;
  rep: string;
  sheet: string;
  sort: CampaignActivitySort;
  direction: 'asc' | 'desc';
}

/** Single activity grid: channel, scope, outcome and search filters with stable ordering. */
export function filterCampaignActivity(records: readonly CampaignDeliveryRecord[], filters: CampaignActivityFilters): CampaignDeliveryRecord[] {
  const query = filters.search.trim().toLowerCase();
  const rows = records.filter(row => {
    if (filters.rep !== 'all' && row.repName !== filters.rep) return false;
    if (filters.sheet !== 'all' && row.sheetName !== filters.sheet) return false;
    if (filters.view === 'email' && row.channel !== 'email') return false;
    if (filters.view === 'messages' && (row.channel === 'email' || (filters.platform !== 'all' && row.channel !== filters.platform))) return false;
    switch (filters.status) {
      case 'all': break;
      case 'email_issues': if (row.channel !== 'email' || !['bounced', 'failed', 'suppressed'].includes(row.status)) return false; break;
      case 'message_issues': if (row.channel === 'email' || !['failed', 'skipped'].includes(row.status)) return false; break;
      default: if (row.status !== filters.status) return false;
    }
    return !query || `${row.company} ${row.ownerName} ${row.primaryRecipient} ${row.repName} ${row.sheetName} ${row.senderIdentity} ${row.leadNumber}`.toLowerCase().includes(query);
  });
  const sign = filters.direction === 'asc' ? 1 : -1;
  return rows.sort((a, b) => {
    switch (filters.sort) {
      case 'company': return sign * a.company.localeCompare(b.company);
      case 'channel': return sign * a.channel.localeCompare(b.channel);
      case 'repSheet': return sign * `${a.repName} ${a.sheetName}`.localeCompare(`${b.repName} ${b.sheetName}`);
      case 'status': return sign * a.status.localeCompare(b.status);
      case 'time': return sign * (a.sortTimestamp - b.sortTimestamp);
    }
  });
}
