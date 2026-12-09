import React from 'react';
import type { ScannerFilterState, ScannerRep, ScannerSortOrder } from '../../types/scanner';
import { DEFAULT_SCANNER_FILTERS } from './scannerColumns';
import { Popover } from '../../ui';

interface ScannerFilterPopoverProps {
  open: boolean;
  anchor: React.RefObject<HTMLElement | null>;
  filters: ScannerFilterState;
  reps: ScannerRep[];
  onChange: (next: ScannerFilterState) => void;
  onClose: () => void;
}

const SORT_OPTIONS: Array<{ value: ScannerSortOrder; label: string }> = [
  { value: 'highest_revenue', label: 'Highest revenue' },
  { value: 'latest_ending_balance', label: 'Latest ending balance' },
  { value: 'company_az', label: 'Company, A to Z' },
  { value: 'owner_az', label: 'Owner, A to Z' },
  { value: 'highest_approval', label: 'Highest approval' },
  { value: 'needs_review_first', label: 'Needs review first' },
];

const TOGGLES: Array<{ key: keyof ScannerFilterState; label: string }> = [
  { key: 'needsReviewOnly', label: 'Needs review' },
  { key: 'ocrOrIssuesOnly', label: 'OCR or extraction issues' },
  { key: 'missingContactsOnly', label: 'Missing phone or email' },
  { key: 'missingFieldsOnly', label: 'Missing key fields' },
  { key: 'duplicatesOnly', label: 'Duplicates' },
];

function Range({
  label,
  min,
  max,
  onMin,
  onMax,
  placeholders = ['Min', 'Max'],
  type = 'number',
}: {
  label: string;
  min: string;
  max: string;
  onMin: (v: string) => void;
  onMax: (v: string) => void;
  placeholders?: [string, string];
  type?: 'number' | 'date';
}) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="range-pair">
        <input type={type} className="input num" placeholder={placeholders[0]} value={min} onChange={(e) => onMin(e.target.value)} aria-label={`${label} from`} />
        <span className="range-to">to</span>
        <input type={type} className="input num" placeholder={placeholders[1]} value={max} onChange={(e) => onMax(e.target.value)} aria-label={`${label} to`} />
      </div>
    </div>
  );
}

export function ScannerFilterPopover({ open, anchor, filters, reps, onChange, onClose }: ScannerFilterPopoverProps) {
  const patch = (partial: Partial<ScannerFilterState>) => onChange({ ...filters, ...partial });

  return (
    <Popover open={open} onClose={onClose} anchor={anchor} align="end" className="filter-pop filter-pop-wide" label="Sort and filter scanner results">
      <div className="pop-head">
        <span className="pop-title">Sort and filter</span>
        <button type="button" className="link" onClick={() => onChange({ ...DEFAULT_SCANNER_FILTERS, search: filters.search })}>
          Reset
        </button>
      </div>

      <div className="pop-grid">
        <label className="field">
          <span className="field-label">Order</span>
          <select className="select" value={filters.sortOrder} onChange={(e) => patch({ sortOrder: e.target.value as ScannerSortOrder })}>
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Document type</span>
          <select className="select" value={filters.docType} onChange={(e) => patch({ docType: e.target.value })}>
            <option value="">All types</option>
            <option value="bank_statement">Bank statement</option>
            <option value="iso_application">ISO application</option>
            <option value="zip_archive">ZIP archive</option>
          </select>
        </label>
        <label className="field">
          <span className="field-label">Rep</span>
          <select className="select" value={filters.repId} onChange={(e) => patch({ repId: e.target.value })}>
            <option value="">Any rep</option>
            <option value="unassigned">Unassigned</option>
            {reps.map((r) => (
              <option key={r.id} value={r.id}>{r.fullName}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Status</span>
          <select className="select" value={filters.status} onChange={(e) => patch({ status: e.target.value })}>
            <option value="">Any status</option>
            <option value="needs_review">Needs review</option>
            <option value="staged">Staged</option>
            <option value="ready">Ready</option>
            <option value="committed">Committed</option>
            <option value="assigned">Assigned</option>
            <option value="duplicate">Duplicate</option>
          </select>
        </label>
        <Range label="Revenue" min={filters.revenueMin} max={filters.revenueMax} onMin={(v) => patch({ revenueMin: v })} onMax={(v) => patch({ revenueMax: v })} />
        <Range label="Approval" min={filters.approvalMin} max={filters.approvalMax} onMin={(v) => patch({ approvalMin: v })} onMax={(v) => patch({ approvalMax: v })} />
        <Range label="Lead number" min={filters.leadNumMin} max={filters.leadNumMax} onMin={(v) => patch({ leadNumMin: v })} onMax={(v) => patch({ leadNumMax: v })} placeholders={['From', 'To']} />
        <Range label="App Date" type="date" min={filters.appDateFrom} max={filters.appDateTo} onMin={(v) => patch({ appDateFrom: v })} onMax={(v) => patch({ appDateTo: v })} />
      </div>

      <div className="pop-section">
        <span className="field-label">Show only</span>
        <div className="check-grid">
          {TOGGLES.map((t) => (
            <label key={t.key} className="check-row">
              <input type="checkbox" checked={Boolean(filters[t.key])} onChange={(e) => patch({ [t.key]: e.target.checked } as Partial<ScannerFilterState>)} />
              <span>{t.label}</span>
            </label>
          ))}
        </div>
      </div>

      <p className="pop-foot">Filters change the view only. Qualification and ownership stay untouched.</p>
    </Popover>
  );
}
