export type ScannerDocType =
  | 'bank_statement'
  | 'iso_application'
  | 'zip_archive'
  | 'unknown';

export type ScannerFileStatus =
  | 'staged'
  | 'queued'
  | 'uploading'
  | 'scanning'
  | 'ocr_recommended'
  | 'review_required'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type ScannerJobStatus =
  | 'idle'
  | 'queued'
  | 'uploading'
  | 'running'
  | 'paused'
  | 'stopping'
  | 'review_required'
  | 'completed'
  | 'failed';

export interface StagedDocument {
  id: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  docType: ScannerDocType;
  pageCount: number | null;
  status: ScannerFileStatus;
  ocrRecommended: boolean;
  ocrReason?: string;
  ocrModeOverride?: 'regular' | 'ocr';
  pageLimitOverride?: number;
  error?: string;
  fingerprint: string;
  /** Ephemeral browser object URL for locally selected files only (never persisted to localStorage) */
  objectUrl?: string;
  originalAvailable: boolean;
  textStatus: 'native' | 'ocr' | 'weak_text' | 'pending' | 'failed';
  extractedCompany?: string;
  extractedLeadId?: string;
  detailsNote?: string;
}

export interface ScannerStatementMonth {
  month: string;
  deposits: number | null;
  withdrawals: number | null;
  endingBalance: number | null;
  nsfCount?: number | null;
}

export interface ScannerMcaEntry {
  id: string;
  funderName: string;
  cadence: 'daily' | 'weekly' | 'biweekly' | 'monthly';
  deductionAmount: number;
  monthlyEstimate: number;
  status: 'unconfirmed' | 'confirmed' | 'rejected';
  evidenceSnippet: string;
  pageNumber?: number;
  updatedAt?: string;
}

export interface FieldCorrectionEntry {
  id: string;
  leadId: string;
  company: string;
  field: string;
  originalValue: string;
  correctedValue: string;
  updatedAt: string;
  actor: string;
}

export type ScannerResultStatus =
  | 'staged'
  | 'needs_review'
  | 'duplicate'
  | 'ready'
  | 'committed'
  | 'assigned';

export interface ScannerResultRow {
  id: string;
  leadNumber: number;
  jobId: string;
  sheetId: string;
  documentId: string;
  sourceFileName: string;
  sourceDocType: ScannerDocType;
  sourcePageNumber?: number;
  company: string;
  dba: string;
  ownerName: string;
  approvalAmount: number | null;
  appRevenue: number | null;
  statements: ScannerStatementMonth[];
  phones: string[];
  emails: string[];
  birthDate: string; // Never labeled DOB
  appDate: string;
  businessAddress: string;
  applicationAddress: string;
  ein: string;
  bankAccount: string;
  mcaEntries: ScannerMcaEntry[];
  dailyCashflow: number | null;
  status: ScannerResultStatus;
  assignedRepId?: string;
  assignedRepName?: string;
  assignedSheetName?: string;
  committedLeadId?: string;
  ocrNeeded: boolean;
  extractionIssues: string[];
  duplicateOfLeadId?: string;
  revision: number;
  extractedAtIso: string;
  isDemo?: boolean;
}

export interface ScannerRep {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  active: boolean;
  eligible: boolean;
  /** Only populated when live presence is supported; otherwise 'unknown' */
  presence: 'online' | 'offline' | 'unknown';
}

export interface LeadSheetRecord {
  id: string;
  name: string;
  baseDateKey: string; // MMDD
  fullScanDateIso: string;
  parentSheetId?: string;
  repId?: string;
  repName?: string;
  jobId: string;
  leadCount: number;
  isDemo: boolean;
  createdAt: string;
  renamedFrom?: string;
}

export interface ScannerJob {
  id: string;
  sheetId: string;
  sheetName: string;
  createdAtIso: string;
  completedAtIso?: string;
  status: ScannerJobStatus;
  engine: 'V44';
  processedFiles: number;
  totalFiles: number;
  progressPct: number | null;
  durationMs: number | null;
  regularPageLimit: number;
  ocrPageLimit: number;
  ocrRecommendedCount: number;
  files: StagedDocument[];
  isDemo: boolean;
}

export type ScannerSortOrder =
  | 'highest_revenue'
  | 'latest_ending_balance'
  | 'company_az'
  | 'owner_az'
  | 'highest_approval'
  | 'needs_review_first';

export interface ScannerFilterState {
  search: string;
  repId: string; // '' | 'unassigned' | rep.id
  status: string; // '' | ScannerResultStatus
  leadNumMin: string;
  leadNumMax: string;
  revenueMin: string;
  revenueMax: string;
  approvalMin: string;
  approvalMax: string;
  missingContactsOnly: boolean;
  missingFieldsOnly: boolean;
  duplicatesOnly: boolean;
  docType: string; // '' | ScannerDocType
  ocrOrIssuesOnly: boolean;
  needsReviewOnly: boolean;
  appDateFrom: string;
  appDateTo: string;
  sortOrder: ScannerSortOrder;
}

export type ScannerColumnKey =
  | 'company'
  | 'dba'
  | 'ownerName'
  | 'approvalAmount'
  | 'appRevenue'
  | 'statements'
  | 'phones'
  | 'emails'
  | 'birthDate'
  | 'appDate'
  | 'businessAddress'
  | 'applicationAddress'
  | 'ein'
  | 'bankAccount'
  | 'mcaDeductions'
  | 'dailyCashflow'
  | 'leadNumber'
  | 'status'
  | 'assignedRepName';

export interface ScannerColumnDef {
  key: ScannerColumnKey;
  label: string;
  defaultVisible: boolean;
  defaultWidth: number;
  align?: 'left' | 'right';
  sensitive?: boolean;
}

export interface ScannerGridPrefs {
  visibleColumns: ScannerColumnKey[];
  columnOrder: ScannerColumnKey[];
  columnWidths: Partial<Record<ScannerColumnKey, number>>;
  compactDensity: boolean;
  wrapCells: boolean;
  showRowNumbers: boolean;
  freezeCompany: boolean;
  maskSensitive: boolean;
}

export type DistributionMethod =
  | 'single_rep'
  | 'equal_split'
  | 'round_robin'
  | 'highest_revenue_first'
  | 'revenue_balanced'
  | 'odd_even'
  | 'lead_number_ranges'
  | 'fixed_quantities'
  | 'percentage_split'
  | 'manual_assignment';

export interface LeadNumberRangeSpec {
  id: string;
  repId: string;
  from: string;
  to: string;
}

export interface DistributionPlanRepBucket {
  rep: ScannerRep;
  sheetName: string;
  leadIds: string[];
  leadNumbers: number[];
  knownRevenueTotal: number;
  unknownRevenueCount: number;
  approvalTotal: number;
}

export interface DistributionExclusion {
  leadId: string;
  company: string;
  reason: string;
}

export interface DistributionPlanPreview {
  valid: boolean;
  validationErrors: string[];
  method: DistributionMethod;
  scopeLabel: string;
  buckets: DistributionPlanRepBucket[];
  exclusions: DistributionExclusion[];
  remainderLeadIds: string[];
  totalEligible: number;
  planHash: string;
  isDemoOnly: boolean;
  liveApiNote: string;
}

export interface ScannerMockDataset {
  reps: ScannerRep[];
  jobs: ScannerJob[];
  results: ScannerResultRow[];
  sheets: LeadSheetRecord[];
  learnedCorrections: FieldCorrectionEntry[];
}
