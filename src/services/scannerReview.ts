import type { ScannerResultRow, StagedDocument } from '../types/scanner';

export const REVIEW_FIELDS = [
  { key: 'company', label: 'Company' },
  { key: 'ownerName', label: 'Owner / Applicant' },
  { key: 'phones', label: 'Phone' },
  { key: 'emails', label: 'Email' },
  { key: 'appRevenue', label: 'App Revenue' },
] as const;
export type ReviewField = typeof REVIEW_FIELDS[number]['key'];
export type ReviewCell = { rowId: string; field: ReviewField };

export function missingReviewFields(row: ScannerResultRow) {
  if (row.status === 'committed' || row.status === 'assigned') return [];
  return REVIEW_FIELDS.filter(({ key }) => {
    const value = row[key];
    return value === null || (typeof value === 'string' && !value.trim()) || (Array.isArray(value) && !value.some(s => s.trim()));
  });
}

export function flaggedDocuments(documents: StagedDocument[], rows: ScannerResultRow[]) {
  const flagged = new Set(rows.filter(row => row.ocrNeeded).map(row => row.documentId));
  return documents.filter(doc => doc.ocrRecommended || flagged.has(doc.id));
}

export function reviewCellValue(row: ScannerResultRow, field: ReviewField): string {
  const value = row[field];
  return Array.isArray(value) ? value.join(', ') : String(value ?? '');
}

export function parseReviewValue(field: ReviewField, input: string): { patch: Partial<ScannerResultRow>; correctedValue: string } | { error: string } {
  const value = input.trim();
  if (!value) return { error: 'Enter a value or press Escape to cancel.' };
  if (field === 'appRevenue') {
    const normalized = value.replace(/^\$/, '').replace(/,/g, '');
    const amount = Number(normalized);
    if (!/^\d+(\.\d{1,2})?$/.test(normalized) || !Number.isFinite(amount)) return { error: 'Enter a valid nonnegative amount.' };
    return { patch: { appRevenue: amount }, correctedValue: String(amount) };
  }
  if (field === 'phones' || field === 'emails') {
    const values = [...new Set(value.split(/[,;]+/).map(s => s.trim()).filter(Boolean))];
    if (!values.length || values.some(s => field === 'emails' ? !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) : !/^\+?[\d ().-]+$/.test(s) || s.replace(/\D/g, '').length < 7 || s.replace(/\D/g, '').length > 15)) return { error: field === 'emails' ? 'Enter valid email addresses.' : 'Enter valid phone numbers.' };
    return { patch: { [field]: values }, correctedValue: values.join(', ') };
  }
  return { patch: { [field]: value }, correctedValue: value };
}
