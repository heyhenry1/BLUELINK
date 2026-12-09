import { storageKey } from '../../services/storage';
import type {
  ScannerColumnDef,
  ScannerColumnKey,
  ScannerFilterState,
  ScannerGridPrefs,
} from '../../types/scanner';

export const SCANNER_PREFS_STORAGE_KEY = storageKey('scanner-prefs');

export const SCANNER_COLUMNS: ScannerColumnDef[] = [
  { key: 'company', label: 'Company', defaultVisible: true, defaultWidth: 210 },
  { key: 'status', label: 'Status', defaultVisible: true, defaultWidth: 126 },
  { key: 'dba', label: 'DBA', defaultVisible: false, defaultWidth: 145 },
  { key: 'ownerName', label: 'Owner / Applicant', defaultVisible: true, defaultWidth: 155 },
  { key: 'approvalAmount', label: 'Approval', defaultVisible: true, defaultWidth: 108, align: 'right' },
  { key: 'appRevenue', label: 'App Revenue', defaultVisible: true, defaultWidth: 118, align: 'right' },
  { key: 'statements', label: 'Monthly Statements', defaultVisible: true, defaultWidth: 185 },
  { key: 'phones', label: 'Phone', defaultVisible: true, defaultWidth: 145 },
  { key: 'emails', label: 'Email', defaultVisible: true, defaultWidth: 195 },
  { key: 'birthDate', label: 'Birth Date', defaultVisible: true, defaultWidth: 108 },
  { key: 'appDate', label: 'App Date', defaultVisible: true, defaultWidth: 108 },
  { key: 'businessAddress', label: 'Business Address', defaultVisible: true, defaultWidth: 220 },
  { key: 'applicationAddress', label: 'Application Address', defaultVisible: true, defaultWidth: 220 },
  { key: 'ein', label: 'EIN', defaultVisible: true, defaultWidth: 115, sensitive: true },
  { key: 'bankAccount', label: 'Bank Account', defaultVisible: true, defaultWidth: 128, sensitive: true },
  { key: 'mcaDeductions', label: 'MCA Deductions', defaultVisible: true, defaultWidth: 175 },
  { key: 'dailyCashflow', label: 'Daily Cashflow', defaultVisible: true, defaultWidth: 118, align: 'right' },
  { key: 'leadNumber', label: 'Lead #', defaultVisible: false, defaultWidth: 74, align: 'right' },
  { key: 'assignedRepName', label: 'Rep', defaultVisible: false, defaultWidth: 132 },
];

export const DEFAULT_GRID_PREFS: ScannerGridPrefs = {
  visibleColumns: SCANNER_COLUMNS.filter((c) => c.defaultVisible).map((c) => c.key),
  columnOrder: SCANNER_COLUMNS.map((c) => c.key),
  columnWidths: {},
  compactDensity: true,
  wrapCells: false,
  showRowNumbers: false,
  freezeCompany: true,
  maskSensitive: true,
};

export const DEFAULT_SCANNER_FILTERS: ScannerFilterState = {
  search: '',
  repId: '',
  status: '',
  leadNumMin: '',
  leadNumMax: '',
  revenueMin: '',
  revenueMax: '',
  approvalMin: '',
  approvalMax: '',
  missingContactsOnly: false,
  missingFieldsOnly: false,
  duplicatesOnly: false,
  docType: '',
  ocrOrIssuesOnly: false,
  needsReviewOnly: false,
  appDateFrom: '',
  appDateTo: '',
  sortOrder: 'highest_revenue',
};

export function loadScannerGridPrefs(): ScannerGridPrefs {
  try {
    const raw = window.localStorage.getItem(SCANNER_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_GRID_PREFS;
    const parsed = JSON.parse(raw) as Partial<ScannerGridPrefs>;
    const validKeys = new Set<ScannerColumnKey>(SCANNER_COLUMNS.map((c) => c.key));
    const visible = Array.isArray(parsed.visibleColumns)
      ? parsed.visibleColumns.filter((k): k is ScannerColumnKey => validKeys.has(k))
      : DEFAULT_GRID_PREFS.visibleColumns;
    const orderRaw = Array.isArray(parsed.columnOrder)
      ? parsed.columnOrder.filter((k): k is ScannerColumnKey => validKeys.has(k))
      : [];
    const orderSet = new Set(orderRaw);
    const fullOrder = [
      ...orderRaw,
      ...SCANNER_COLUMNS.map((c) => c.key).filter((k) => !orderSet.has(k)),
    ];

    return {
      visibleColumns: visible.length > 0 ? visible : DEFAULT_GRID_PREFS.visibleColumns,
      columnOrder: fullOrder,
      columnWidths:
        parsed.columnWidths && typeof parsed.columnWidths === 'object'
          ? parsed.columnWidths
          : {},
      compactDensity:
        typeof parsed.compactDensity === 'boolean'
          ? parsed.compactDensity
          : DEFAULT_GRID_PREFS.compactDensity,
      wrapCells:
        typeof parsed.wrapCells === 'boolean'
          ? parsed.wrapCells
          : DEFAULT_GRID_PREFS.wrapCells,
      showRowNumbers:
        typeof parsed.showRowNumbers === 'boolean'
          ? parsed.showRowNumbers
          : DEFAULT_GRID_PREFS.showRowNumbers,
      freezeCompany:
        typeof parsed.freezeCompany === 'boolean'
          ? parsed.freezeCompany
          : DEFAULT_GRID_PREFS.freezeCompany,
      maskSensitive:
        typeof parsed.maskSensitive === 'boolean'
          ? parsed.maskSensitive
          : DEFAULT_GRID_PREFS.maskSensitive,
    };
  } catch {
    return DEFAULT_GRID_PREFS;
  }
}

export function saveScannerGridPrefs(prefs: ScannerGridPrefs): void {
  try {
    window.localStorage.setItem(SCANNER_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function countActiveFilters(filters: ScannerFilterState): number {
  let count = 0;
  if (filters.repId) count += 1;
  if (filters.status) count += 1;
  if (filters.leadNumMin || filters.leadNumMax) count += 1;
  if (filters.revenueMin || filters.revenueMax) count += 1;
  if (filters.approvalMin || filters.approvalMax) count += 1;
  if (filters.missingContactsOnly) count += 1;
  if (filters.missingFieldsOnly) count += 1;
  if (filters.duplicatesOnly) count += 1;
  if (filters.docType) count += 1;
  if (filters.ocrOrIssuesOnly) count += 1;
  if (filters.needsReviewOnly) count += 1;
  if (filters.appDateFrom || filters.appDateTo) count += 1;
  return count;
}
