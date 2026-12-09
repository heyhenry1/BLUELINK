import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  FileText,
  FolderOpen,
  History,
  Pause,
  Play,
  ScanLine,
  Search,
  Send,
  Settings2,
  SlidersHorizontal,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { GridResizeHandle } from '../../components/GridResizeHandle';
import { emptyLeadInput, makeLead } from '../../services/leadSheets';
import { useCrm } from '../../app/store';
import { loadOptionalScannerMockData } from '../../data/loadOptionalScannerMockData';
import type {
  DistributionPlanPreview,
  FieldCorrectionEntry,
  LeadSheetRecord,
  ScannerColumnKey,
  ScannerFilterState,
  ScannerGridPrefs,
  ScannerJob,
  ScannerMcaEntry,
  ScannerResultRow,
  StagedDocument,
} from '../../types/scanner';
import {
  DEFAULT_OCR_PAGE_LIMIT,
  DEFAULT_REGULAR_PAGE_LIMIT,
  detectScannerBackendStatus,
  formatFileSize,
  MAX_PAGE_LIMIT,
  validateAndStageLocalFiles,
} from '../../services/scannerApi';
import { formatCurrencyOrBlank, maskSensitiveValue } from '../../services/scannerExport';
import { reserveMasterSheetName } from '../../services/scannerNaming';
import {
  countActiveFilters,
  DEFAULT_SCANNER_FILTERS,
  loadScannerGridPrefs,
  saveScannerGridPrefs,
  SCANNER_COLUMNS,
} from './scannerColumns';
import { flaggedDocuments, missingReviewFields, parseReviewValue, reviewCellValue, REVIEW_FIELDS, type ReviewCell, type ReviewField } from '../../services/scannerReview';
import { DocumentViewer } from './DocumentViewer';
import { ScannerFilterPopover } from './ScannerFilterPopover';
import { ScannerResultDrawer } from './ScannerResultDrawer';
import { SecondaryOptionsModal, type SecondarySectionId } from './SecondaryOptionsModal';
import { DistributeLeadsModal } from './DistributeLeadsModal';
import { Menu, Popover } from '../../ui';

export function ScannerWorkspacePage() {
  const { showToast, leads, mutateLeads } = useCrm();
  const backendStatus = useMemo(() => detectScannerBackendStatus(), []);
  const initialMock = useMemo(() => loadOptionalScannerMockData(), []);

  // Core scanner state (physically decoupled from mockData: empty when scannerMockData.js is absent)
  const [resultsCollapsed, setResultsCollapsed] = useState(false);
  const [reps] = useState(initialMock.reps);
  const [jobs, setJobs] = useState<ScannerJob[]>(initialMock.jobs);
  const [activeJobId, setActiveJobId] = useState<string | null>(initialMock.jobs[0]?.id ?? null);
  const [results, setResults] = useState<ScannerResultRow[]>(() => initialMock.results.map(row => { const lead=leads.find(l=>l.scannerSourceId===row.id); return lead ? {...row,status:"committed",committedLeadId:lead.id} : row; }));
  const [sheets, setSheets] = useState<LeadSheetRecord[]>(initialMock.sheets);
  const [learnedCorrections, setLearnedCorrections] = useState<FieldCorrectionEntry[]>(
    initialMock.learnedCorrections
  );

  // Staged local intake files (ephemeral object URLs revoked on unmount/remove)
  const [stagedFiles, setStagedFiles] = useState<StagedDocument[]>([]);
  const [intakeNotices, setIntakeNotices] = useState<string[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const [confirmClearQueue, setConfirmClearQueue] = useState(false);
  const [confirmStopScan, setConfirmStopScan] = useState(false);

  // Scan settings (only live-supported page limits editable; unconnected reference flags clearly disclosed)
  const [regularPageLimit, setRegularPageLimit] = useState(DEFAULT_REGULAR_PAGE_LIMIT);
  const [ocrPageLimit, setOcrPageLimit] = useState(DEFAULT_OCR_PAGE_LIMIT);
  const [openQueuePopover, setOpenQueuePopover] = useState<'history' | 'settings' | null>(null);
  const [historyQuery, setHistoryQuery] = useState('');

  // Document viewer state
  const [selectedDocId, setSelectedDocId] = useState<string | null>(
    initialMock.jobs[0]?.files[0]?.id ?? null
  );
  const [viewerExpanded, setViewerExpanded] = useState(false);
  const [ocrOnly, setOcrOnly] = useState(false);
  const [linkedRowId, setLinkedRowId] = useState<string | null>(null);
  const [editingCell, setEditingCell] = useState<ReviewCell | null>(null);
  const [cellDraft, setCellDraft] = useState('');
  const [cellError, setCellError] = useState('');
  const cellInputRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  // Grid UI preferences, filtering, selection, drawers & modals
  const [prefs, setPrefs] = useState<ScannerGridPrefs>(() => loadScannerGridPrefs());
  const [filters, setFilters] = useState<ScannerFilterState>(DEFAULT_SCANNER_FILTERS);
  const [filterOpen, setFilterOpen] = useState(false);
  const [resultsSearchOpen, setResultsSearchOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [reviewRowId, setReviewRowId] = useState<string | null>(null);
  const [secondaryOpen, setSecondaryOpen] = useState(false);
  const [secondaryInitialSection, setSecondaryInitialSection] =
    useState<SecondarySectionId | null>(null);
  const [distributeOpen, setDistributeOpen] = useState(false);
  const [confirmBatchCommit, setConfirmBatchCommit] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const historyBtnRef = useRef<HTMLButtonElement>(null);
  const settingsBtnRef = useRef<HTMLButtonElement>(null);
  const filterBtnRef = useRef<HTMLButtonElement>(null);
  const resultsSearchInputRef = useRef<HTMLInputElement>(null);
  const stagedFilesRef = useRef<StagedDocument[]>([]);
  stagedFilesRef.current = stagedFiles;

  // Persist non-sensitive UI preferences only
  useEffect(() => {
    saveScannerGridPrefs(prefs);
  }, [prefs]);

  // Revoke any ephemeral object URLs on unmount so sensitive bytes never leak
  useEffect(() => {
    return () => {
      stagedFilesRef.current.forEach((f) => {
        if (f.objectUrl) URL.revokeObjectURL(f.objectUrl);
      });
    };
  }, []);


  const activeJob = useMemo(
    () => jobs.find((j) => j.id === activeJobId) ?? jobs[0] ?? null,
    [jobs, activeJobId]
  );

  // Combine staged files first, then active job files for queue & viewer navigation
  const allViewableDocs = useMemo(
    () => [...stagedFiles, ...(activeJob?.files ?? []).filter(doc => !stagedFiles.some(staged => staged.id === doc.id))],
    [stagedFiles, activeJob]
  );

  const jobRows = useMemo(
    () => (activeJob ? results.filter((r) => r.jobId === activeJob.id) : []),
    [results, activeJob]
  );
  const ocrDocuments = useMemo(() => flaggedDocuments(allViewableDocs, jobRows), [allViewableDocs, jobRows]);
  const visibleDocuments = ocrOnly ? ocrDocuments : allViewableDocs;
  const currentDocument = visibleDocuments.find(doc => doc.id === selectedDocId) ?? visibleDocuments[0] ?? null;
  const linkedRows = jobRows.filter(row => row.documentId === currentDocument?.id);
  const selectDocument = (id: string) => {
    if (editingCell) { showToast('Finish the current cell with Enter or Escape first.'); return; }
    setSelectedDocId(id);
    setLinkedRowId(null);
  };
  useEffect(() => {
    const input = cellInputRef.current;
    const grid = gridRef.current;
    if (!editingCell || !input || !grid) return;
    // Scroll only the results grid, not the whole workspace or document preview.
    const cell = input.closest('td');
    if (cell) {
      const rect = cell.getBoundingClientRect();
      const bounds = grid.getBoundingClientRect();
      const scale = grid.offsetWidth ? bounds.width / grid.offsetWidth : 1;
      const headerHeight = grid.querySelector('thead')?.getBoundingClientRect().height ?? 0;
      if (rect.top < bounds.top + headerHeight) grid.scrollTop += (rect.top - bounds.top - headerHeight) / scale;
      else if (rect.bottom > bounds.bottom) grid.scrollTop += (rect.bottom - bounds.bottom) / scale;
      const frozen = [...grid.querySelectorAll('thead th.sticky-col')].reduce((width, th) => width + th.getBoundingClientRect().width, 0);
      if (!cell.classList.contains('sticky-col') && rect.left < bounds.left + frozen) grid.scrollLeft += (rect.left - bounds.left - frozen) / scale;
      else if (rect.right > bounds.right) grid.scrollLeft += (rect.right - bounds.right) / scale;
    }
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
  }, [editingCell]);

  const filteredRows = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    const revMin = filters.revenueMin !== '' ? Number(filters.revenueMin) : null;
    const revMax = filters.revenueMax !== '' ? Number(filters.revenueMax) : null;
    const appMin = filters.approvalMin !== '' ? Number(filters.approvalMin) : null;
    const appMax = filters.approvalMax !== '' ? Number(filters.approvalMax) : null;
    const lnMin = filters.leadNumMin !== '' ? Number(filters.leadNumMin) : null;
    const lnMax = filters.leadNumMax !== '' ? Number(filters.leadNumMax) : null;

    const list = jobRows.filter((row) => {
      if (row.id === editingCell?.rowId) return true;
      if (q) {
        const hay = [
          row.company,
          row.dba,
          row.ownerName,
          ...row.phones,
          ...row.emails,
          row.sourceFileName,
          String(row.leadNumber),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filters.repId === 'unassigned' && row.assignedRepId) return false;
      if (filters.repId && filters.repId !== 'unassigned' && row.assignedRepId !== filters.repId) {
        return false;
      }
      if (filters.status && row.status !== filters.status) return false;
      if (filters.docType && row.sourceDocType !== filters.docType) return false;
      if (lnMin !== null && row.leadNumber < lnMin) return false;
      if (lnMax !== null && row.leadNumber > lnMax) return false;
      if (revMin !== null && (row.appRevenue === null || row.appRevenue < revMin)) return false;
      if (revMax !== null && (row.appRevenue === null || row.appRevenue > revMax)) return false;
      if (appMin !== null && (row.approvalAmount === null || row.approvalAmount < appMin)) return false;
      if (appMax !== null && (row.approvalAmount === null || row.approvalAmount > appMax)) return false;
      if (filters.missingContactsOnly && row.phones.length > 0 && row.emails.length > 0) return false;
      if (
        filters.missingFieldsOnly &&
        row.company &&
        row.ownerName &&
        row.ein &&
        row.appRevenue !== null &&
        row.emails.length > 0
      ) {
        return false;
      }
      if (filters.duplicatesOnly && row.status !== 'duplicate') return false;
      if (filters.ocrOrIssuesOnly && !row.ocrNeeded && row.extractionIssues.length === 0) {
        return false;
      }
      if (filters.needsReviewOnly && row.status !== 'needs_review') return false;
      if (filters.appDateFrom && (!row.appDate || row.appDate < filters.appDateFrom)) return false;
      if (filters.appDateTo && (!row.appDate || row.appDate > filters.appDateTo)) return false;
      return true;
    });

    // Apply verified Qreach result orderings
    const sorted = [...list].sort((a, b) => {
      switch (filters.sortOrder) {
        case 'highest_revenue': {
          const ak = a.appRevenue !== null;
          const bk = b.appRevenue !== null;
          if (ak && !bk) return -1;
          if (!ak && bk) return 1;
          if (ak && bk && b.appRevenue! !== a.appRevenue!) return b.appRevenue! - a.appRevenue!;
          return a.company.localeCompare(b.company);
        }
        case 'latest_ending_balance': {
          const ab = a.statements[0]?.endingBalance ?? null;
          const bb = b.statements[0]?.endingBalance ?? null;
          if (ab !== null && bb === null) return -1;
          if (ab === null && bb !== null) return 1;
          if (ab !== null && bb !== null && bb !== ab) return bb - ab;
          return a.company.localeCompare(b.company);
        }
        case 'company_az':
          return a.company.localeCompare(b.company, undefined, { sensitivity: 'base' });
        case 'owner_az':
          return a.ownerName.localeCompare(b.ownerName, undefined, { sensitivity: 'base' });
        case 'highest_approval': {
          const aa = a.approvalAmount ?? -Infinity;
          const ba = b.approvalAmount ?? -Infinity;
          if (ba !== aa) return ba - aa;
          return a.company.localeCompare(b.company);
        }
        case 'needs_review_first': {
          const rank = (r: ScannerResultRow) =>
            r.status === 'needs_review' ? 0 : r.status === 'duplicate' ? 1 : r.status === 'staged' ? 2 : 3;
          const diff = rank(a) - rank(b);
          return diff !== 0 ? diff : a.leadNumber - b.leadNumber;
        }
      }
    });

    return sorted;
  }, [jobRows, filters, editingCell?.rowId]);

  const activeFilterCount = useMemo(() => countActiveFilters(filters), [filters]);

  const visibleColumns = useMemo(
    () =>
      prefs.columnOrder
        .filter((k) => prefs.visibleColumns.includes(k))
        .map((k) => SCANNER_COLUMNS.find((c) => c.key === k)!)
        .filter(Boolean),
    [prefs.columnOrder, prefs.visibleColumns]
  );

  // Selected rows scoped cleanly by stable ID
  const selectedRows = useMemo(
    () => filteredRows.filter((r) => selectedIds.has(r.id)),
    [filteredRows, selectedIds]
  );
  const committedRows = useMemo(
    () => filteredRows.filter((r) => r.status === 'committed' || r.status === 'assigned'),
    [filteredRows]
  );
  const needsReviewCount = useMemo(
    () => jobRows.filter((r) => r.status === 'needs_review').length,
    [jobRows]
  );
  const readyToCommitRows = useMemo(
    () => jobRows.filter((r) => r.status === 'ready'),
    [jobRows]
  );

  const isJobRunning =
    activeJob?.status === 'running' ||
    activeJob?.status === 'uploading' ||
    activeJob?.status === 'queued';
  const isJobPaused = activeJob?.status === 'paused';
  const isJobStopping = activeJob?.status === 'stopping';

  const [scanClock, setScanClock] = useState(Date.now());
  useEffect(() => { if (!isJobRunning) return; setScanClock(Date.now()); const tick = window.setInterval(() => setScanClock(Date.now()), 1000); return () => window.clearInterval(tick); }, [isJobRunning, activeJobId]);
  const elapsedMs = activeJob?.durationMs ?? (activeJob && isJobRunning && Number.isFinite(Date.parse(activeJob.createdAtIso)) ? Math.max(0, scanClock - Date.parse(activeJob.createdAtIso)) : null);
  // Linked result for the currently previewed document
  const previewLinkedResult = useMemo(() => {
    if (!currentDocument) return null;
    const matches = jobRows.filter(r => r.documentId === currentDocument.id);
    return matches.find(r => r.id === linkedRowId) ?? matches.find(r => r.ocrNeeded) ?? matches[0] ?? null;
  }, [currentDocument, jobRows, linkedRowId]);

  // --- Intake Handlers ---
  const handleStageFiles = useCallback(
    (files: FileList | File[]) => {
      if (editingCell) { showToast('Finish the current cell first.'); return; }
      if (isJobRunning) {
        showToast('Wait for or pause the active scan before modifying the intake queue');
        return;
      }
      const existingFps = new Set([
        ...stagedFiles.map((f) => f.fingerprint),
        ...(activeJob?.files ?? []).map((f) => f.fingerprint),
      ]);
      const outcome = validateAndStageLocalFiles(files, existingFps);
      const notices: string[] = [];

      if (outcome.accepted.length > 0) {
        setStagedFiles((prev) => [...outcome.accepted, ...prev]);
        setOcrOnly(false);
        selectDocument(outcome.accepted[0].id);
        showToast(`Staged ${outcome.accepted.length} file${outcome.accepted.length > 1 ? 's' : ''}`);
      }
      if (outcome.duplicates.length > 0) {
        notices.push(`Skipped duplicate: ${outcome.duplicates.join(', ')}`);
      }
      outcome.rejected.forEach((rej) => notices.push(`${rej.name}: ${rej.reason}`));
      setIntakeNotices(notices.slice(0, 3));
    },
    [isJobRunning, stagedFiles, activeJob, showToast, editingCell]
  );

  const removeStagedFile = (docId: string) => {
    if (isJobRunning) return;
    const target = stagedFilesRef.current.find(f => f.id === docId);
    if (target?.objectUrl) URL.revokeObjectURL(target.objectUrl);
    setStagedFiles(prev => prev.filter(f => f.id !== docId));
  };

  const clearStagedQueue = () => {
    if (isJobRunning) return;
    stagedFiles.forEach((f) => {
      if (f.objectUrl) URL.revokeObjectURL(f.objectUrl);
    });
    setStagedFiles([]);
    setIntakeNotices([]);
    setConfirmClearQueue(false);
    showToast('Cleared staged intake queue');
  };

  // --- Scan & OCR Handlers ---
  const handleRegularScan = () => {
    if (isJobRunning || isJobStopping) return;
    if (stagedFiles.length === 0) {
      fileInputRef.current?.click();
      return;
    }
    if (!backendStatus.online) {
      showToast('Scanner service is not connected.');
      return;
    }
  };

  const handleScanOcr = () => {
    if (isJobRunning || isJobStopping) return;
    if (ocrDocuments.length > 0) {
      setOcrOnly(false);
      setSelectedDocId(ocrDocuments[0].id);
      setLinkedRowId(null);
    }
    if (!backendStatus.online) {
      showToast('Showing recommended OCR files below for inspection or manual entry');
      return;
    }
  };

  const openManualGridEntryForDoc = (doc: (typeof allViewableDocs)[number]) => {
    if (editingCell) {
      showToast('Finish the current cell with Enter or Escape first.');
      return;
    }
    setOcrOnly(false);
    setSelectedDocId(doc.id);

    const existingBlankRow = jobRows.find(
      (r) => r.documentId === doc.id && !r.company.trim()
    );
    if (existingBlankRow) {
      beginCellEdit(existingBlankRow, 'company');
      return;
    }

    const existingNeedsFieldRow = jobRows.find(
      (r) => r.documentId === doc.id && missingReviewFields(r).length > 0
    );
    if (existingNeedsFieldRow) {
      const nextMissing = missingReviewFields(existingNeedsFieldRow)[0];
      beginCellEdit(existingNeedsFieldRow, nextMissing.key);
      return;
    }

    const nextLeadNum =
      results.reduce((max, r) => Math.max(max, r.leadNumber), 0) + 1;
    const newRow: ScannerResultRow = {
      id: `manual-${doc.id}-${Date.now()}`,
      leadNumber: nextLeadNum,
      jobId: activeJob?.id ?? 'manual',
      sheetId: activeJob?.sheetId ?? '',
      documentId: doc.id,
      sourceFileName: doc.name,
      sourceDocType: 'bank_statement',
      sourcePageNumber: 1,
      company: '',
      dba: '',
      ownerName: '',
      approvalAmount: null,
      appRevenue: null,
      statements: [],
      phones: [],
      emails: [],
      birthDate: '',
      appDate: '',
      businessAddress: '',
      applicationAddress: '',
      ein: '',
      bankAccount: '',
      mcaEntries: [],
      dailyCashflow: null,
      status: 'needs_review',
      ocrNeeded: true,
      extractionIssues: ['Manual entry for OCR-recommended file'],
      revision: 1,
      extractedAtIso: new Date().toISOString(),
    };
    setResults((prev) => [newRow, ...prev]);
    if (!filteredRows.some((r) => r.id === newRow.id)) {
      setFilters(DEFAULT_SCANNER_FILTERS);
    }
    setPrefs((prev) =>
      prev.visibleColumns.includes('company')
        ? prev
        : { ...prev, visibleColumns: ['company', ...prev.visibleColumns] }
    );
    setReviewRowId(null);
    setLinkedRowId(newRow.id);
    setCellDraft('');
    setCellError('');
    setEditingCell({ rowId: newRow.id, field: 'company' });
  };

  const handlePauseResume = () => {
    if (!activeJob || !backendStatus.online) {
      showToast('Scanner service is not connected.');
      return;
    }
  };

  const handleStopScan = () => {
    setConfirmStopScan(false);
    if (!activeJob || !backendStatus.online) {
      showToast('Scanner service is not connected.');
      return;
    }
  };

  // --- Review, Corrections, MCA, Commit, Distribution Handlers ---
  const handleSaveRowEdits = (
    rowId: string,
    patch: Partial<ScannerResultRow>,
    changedFields: Array<{ field: string; originalValue: string; correctedValue: string }>
  ) => {
    const target = results.find((r) => r.id === rowId);
    if (!target) return;
    setResults((prev) =>
      prev.map((r) => (r.id === rowId ? { ...r, ...patch, revision: r.revision + 1 } : r))
    );
    if (changedFields.length > 0) {
      const now = new Date().toISOString();
      const entries: FieldCorrectionEntry[] = changedFields.map((ch, idx) => ({
        id: `corr-${Date.now()}-${idx}`,
        leadId: rowId,
        company: patch.company ?? target.company,
        field: ch.field,
        originalValue: ch.originalValue,
        correctedValue: ch.correctedValue,
        updatedAt: now,
        actor: 'Daniel Carter',
      }));
      setLearnedCorrections((prev) => [...entries, ...prev]);
    }
    showToast(
      patch.status === 'ready'
        ? `Marked "${patch.company ?? target.company}" reviewed and ready to commit`
        : `Saved manual review edits for "${patch.company ?? target.company}"`
    );
  };

  const beginCellEdit = (row: ScannerResultRow, field: ReviewField) => {
    if (editingCell) {
      if (editingCell.rowId === row.id && editingCell.field === field) cellInputRef.current?.focus({ preventScroll: true });
      else showToast('Finish the current cell with Enter or Escape first.');
      return;
    }
    if (!filteredRows.some(r => r.id === row.id)) setFilters(DEFAULT_SCANNER_FILTERS);
    setPrefs(prev => prev.visibleColumns.includes(field) ? prev : { ...prev, visibleColumns: [...prev.visibleColumns, field] });
    setReviewRowId(null);
    setSelectedDocId(row.documentId);
    setLinkedRowId(row.id);
    setCellDraft(reviewCellValue(row, field));
    setCellError('');
    setEditingCell({ rowId: row.id, field });
  };
  const finishCellEdit = (row: ScannerResultRow, field: ReviewField, advance: boolean) => {
    const result = parseReviewValue(field, cellDraft);
    if ('error' in result) { setCellError(result.error); return; }
    const originalValue = reviewCellValue(row, field);
    if (originalValue !== result.correctedValue) {
      handleSaveRowEdits(row.id, result.patch, [{ field: REVIEW_FIELDS.find(f => f.key === field)!.label, originalValue, correctedValue: result.correctedValue }]);
    }
    setCellError('');
    const next = advance ? missingReviewFields({ ...row, ...result.patch })[0] : undefined;
    if (next) {
      setPrefs(prev => prev.visibleColumns.includes(next.key) ? prev : { ...prev, visibleColumns: [...prev.visibleColumns, next.key] });
      setCellDraft(reviewCellValue(row, next.key));
      setEditingCell({ rowId: row.id, field: next.key });
    } else {
      setEditingCell(null);
    }
  };

  const handleUpdateMcaStatus = (
    rowId: string,
    mcaId: string,
    status: ScannerMcaEntry['status']
  ) => {
    setResults((prev) =>
      prev.map((row) =>
        row.id !== rowId
          ? row
          : {
              ...row,
              mcaEntries: row.mcaEntries.map((m) =>
                m.id === mcaId ? { ...m, status, updatedAt: new Date().toISOString() } : m
              ),
            }
      )
    );
    showToast(`MCA entry marked ${status}`);
  };

  const handleCommitLeadIds = (ids: string[]) => {
    const eligible = results.filter(r => ids.includes(r.id) && r.status === 'ready' && r.company.trim() && !leads.some(l => l.scannerSourceId === r.id || l.company.trim().toLowerCase() === r.company.trim().toLowerCase()));
    const seen = new Set<string>();
    const created = eligible.filter(r=>{const key=r.company.trim().toLowerCase(); if(seen.has(key))return false;seen.add(key);return true;}).map(r => {
      const [first='', ...last] = r.ownerName.trim().split(/\s+/);
      const sheet=sheets.find(s=>s.id===r.sheetId);
      return makeLead({...emptyLeadInput(r.company),dba:r.dba,ownerFirstName:first,ownerLastName:last.join(' '),monthlyRevenue:r.appRevenue,emails:r.emails,mobiles:[],landlines:[],unclassifiedPhones:r.phones,assignedRep:r.assignedRepName||'',birthDate:r.birthDate,address:r.businessAddress,ein:r.ein,accountNumber:r.bankAccount,scannerSourceId:r.id,scannerStatements:r.statements,sheetName:sheet?.name,sheetDate:sheet?.fullScanDateIso});
    });
    if(!created.length){showToast('No new reviewed leads. Existing companies are excluded.');return;}
    mutateLeads(prev=>[...created.filter(n=>!prev.some(l=>l.scannerSourceId===n.scannerSourceId||l.company.trim().toLowerCase()===n.company.trim().toLowerCase())),...prev]);
    setResults(prev=>prev.map(r=>{const lead=created.find(l=>l.scannerSourceId===r.id);return lead?{...r,status:'committed',committedLeadId:lead.id,revision:r.revision+1}:r;}));
    showToast(`Created ${created.length} local CRM leads. No server write.`);
  };

  const handleConfirmDemoDistribution = (plan: DistributionPlanPreview, targetSheetMode: string) => {
    const leadToBucket = new Map<string, { repId: string; repName: string; sheetName: string }>();
    const newSheets: LeadSheetRecord[] = [];
    const baseScanIso =
      activeJob?.completedAtIso ?? activeJob?.createdAtIso ?? new Date().toISOString();

    for (const bucket of plan.buckets) {
      if (bucket.leadIds.length === 0) continue;
      const chosenSheetName =
        targetSheetMode !== 'new_auto'
          ? sheets.find((s) => s.id === targetSheetMode)?.name ?? bucket.sheetName
          : bucket.sheetName;

      bucket.leadIds.forEach((lid) => {
        leadToBucket.set(lid, {
          repId: bucket.rep.id,
          repName: bucket.rep.fullName,
          sheetName: chosenSheetName,
        });
      });

      if (targetSheetMode === 'new_auto') {
        newSheets.push({
          id: `sheet-${Date.now()}-${bucket.rep.id}`,
          name: bucket.sheetName,
          baseDateKey: reserveMasterSheetName(baseScanIso, []).baseDateKey,
          fullScanDateIso: baseScanIso,
          parentSheetId: activeJob?.sheetId,
          repId: bucket.rep.id,
          repName: bucket.rep.fullName,
          jobId: activeJob?.id ?? 'demo-job',
          leadCount: bucket.leadIds.length,
          isDemo: true,
          createdAt: new Date().toISOString(),
        });
      }
    }

    setResults((prev) =>
      prev.map((row) => {
        const assign = leadToBucket.get(row.id);
        if (!assign) return row;
        return {
          ...row,
          status: 'assigned',
          assignedRepId: assign.repId,
          assignedRepName: assign.repName,
          assignedSheetName: assign.sheetName,
          revision: row.revision + 1,
        };
      })
    );

    if (newSheets.length > 0) {
      setSheets((prev) => [...newSheets, ...prev]);
    }
    setSelectedIds(new Set());
    showToast(
      `Demo split applied: ${newSheets.map((s) => `${s.name} (${s.leadCount})`).join(', ') || `${leadToBucket.size} leads`}`
    );
  };

  const handleRenameSheet = (sheetId: string, newName: string) => {
    setSheets((prev) =>
      prev.map((s) =>
        s.id === sheetId ? { ...s, renamedFrom: s.renamedFrom ?? s.name, name: newName } : s
      )
    );
    setJobs((prev) => prev.map((j) => (j.sheetId === sheetId ? { ...j, sheetName: newName } : j)));
    showToast(`Renamed demo lead sheet to ${newName}`);
  };



  const allVisibleSelected =
    filteredRows.length > 0 && filteredRows.every((r) => selectedIds.has(r.id));

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      const next = new Set(selectedIds);
      filteredRows.forEach((r) => next.delete(r.id));
      setSelectedIds(next);
    } else {
      const next = new Set(selectedIds);
      filteredRows.forEach((r) => next.add(r.id));
      setSelectedIds(next);
    }
  };

  const renderCell = (row: ScannerResultRow, key: ScannerColumnKey) => {
    switch (key) {
      case 'company':
        return (
          <div className="flex items-center gap-1.5 min-w-0">
            {row.status === 'needs_review' && <span title="Review required" className="row-flag" data-tone="warning" />}
            {row.status === 'duplicate' && <span title="Duplicate record" className="row-flag" data-tone="danger" />}
            <span className="truncate font-medium scanner-identity" data-mismatch={row.extractionIssues.some(issue=>/company.*(?:mismatch|conflict)|(?:mismatch|conflict).*company/i.test(issue)) || undefined}>{row.company}</span>
          </div>
        );
      case 'dba':
        return row.dba;
      case 'ownerName':
        return row.ownerName;
      case 'approvalAmount':
        return (
          <span className="num font-medium text-[var(--ink-1)]">
            {formatCurrencyOrBlank(row.approvalAmount)}
          </span>
        );
      case 'appRevenue':
        return (
          <span className="num font-medium text-[var(--ink-1)]">
            {formatCurrencyOrBlank(row.appRevenue)}
          </span>
        );
      case 'statements': {
        if (row.statements.length === 0) return '';
        const latest = row.statements[0];
        return (
          <span
            className="num text-ui-small text-[var(--ink-2)]"
            title={row.statements
              .map(
                (s) =>
                  `${s.month}: ${formatCurrencyOrBlank(s.deposits)} dep / ${formatCurrencyOrBlank(s.endingBalance)} end`
              )
              .join('\n')}
          >
            {latest.month.replace(' 2026', '')} {formatCurrencyOrBlank(latest.deposits)}
            {row.statements.length > 1 ? ` (+${row.statements.length - 1})` : ''}
          </span>
        );
      }
      case 'phones':
        return (
          <span className="num text-ui-small" title={row.phones.join(', ')}>
            {row.phones[0] ?? ''}
            {row.phones.length > 1 ? ` +${row.phones.length - 1}` : ''}
          </span>
        );
      case 'emails':
        return (
          <span title={row.emails.join(', ')}>
            {row.emails[0] ?? ''}
            {row.emails.length > 1 ? ` +${row.emails.length - 1}` : ''}
          </span>
        );
      case 'birthDate':
        return <span className="num">{row.birthDate}</span>;
      case 'appDate':
        return <span className="num">{row.appDate}</span>;
      case 'businessAddress':
        return <span className="scanner-identity" data-mismatch={row.extractionIssues.some(issue=>/address.*(?:mismatch|conflict)|(?:mismatch|conflict).*address/i.test(issue)) || undefined}>{row.businessAddress}</span>;
      case 'applicationAddress':
        return row.applicationAddress;
      case 'ein':
        return (
          <span className="num">
            {prefs.maskSensitive ? maskSensitiveValue(row.ein, 'ein') : row.ein}
          </span>
        );
      case 'bankAccount':
        return (
          <span className="num">
            {prefs.maskSensitive ? maskSensitiveValue(row.bankAccount, 'account') : row.bankAccount}
          </span>
        );
      case 'mcaDeductions': {
        if (row.mcaEntries.length === 0) return '';
        const totalMo = row.mcaEntries
          .filter((m) => m.status !== 'rejected')
          .reduce((sum, m) => sum + m.monthlyEstimate, 0);
        const unconfirmed = row.mcaEntries.some((m) => m.status === 'unconfirmed');
        return (
          <span
            className={`num text-ui-small ${
              unconfirmed ? 'text-[var(--amber-600)]' : 'text-[var(--ink-2)]'
            }`}
            title={row.mcaEntries
              .map(
                (m) =>
                  `${m.funderName}: ${formatCurrencyOrBlank(m.deductionAmount)}/${m.cadence} (${m.status})`
              )
              .join('\n')}
          >
            {row.mcaEntries.length} MCA, {formatCurrencyOrBlank(totalMo)}/mo
          </span>
        );
      }
      case 'dailyCashflow':
        return (
          <span
            className={`num font-medium ${
              (row.dailyCashflow ?? 0) < 0 ? 'text-[var(--crimson-600)]' : 'text-[var(--ink-1)]'
            }`}
          >
            {formatCurrencyOrBlank(row.dailyCashflow)}
          </span>
        );
      case 'leadNumber':
        return <span className="num text-[var(--ink-3)]">{row.leadNumber}</span>;
      case 'status': {
        const labelMap: Record<ScannerResultRow['status'], string> = {
          staged: 'Staged',
          needs_review: 'Needs review',
          duplicate: 'Duplicate',
          ready: 'Ready',
          committed: 'Committed',
          assigned: row.assignedSheetName ? `Assigned to ${row.assignedSheetName}` : 'Assigned',
        };
        const tone = row.status === 'needs_review' ? 'warning' : row.status === 'duplicate' ? 'danger' : row.status === 'committed' || row.status === 'assigned' ? 'success' : row.status === 'ready' ? 'info' : 'neutral';
        return <span className="status" data-tone={tone}>{labelMap[row.status]}</span>;
      }
      case 'assignedRepName':
        return row.assignedRepName ?? '';
    }
  };

  const reviewRow = useMemo(
    () => results.find((r) => r.id === reviewRowId) ?? null,
    [results, reviewRowId]
  );

  const filteredHistoryJobs = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    if (!q) return jobs;
    return jobs.filter(
      (j) =>
        j.sheetName.toLowerCase().includes(q) ||
        j.status.toLowerCase().includes(q) ||
        j.createdAtIso.includes(q)
    );
  }, [jobs, historyQuery]);

  const jobTone = !activeJob
    ? 'neutral'
    : activeJob.status === 'failed'
      ? 'danger'
      : activeJob.status === 'review_required'
        ? 'warning'
        : isJobRunning
          ? 'info'
          : activeJob.status === 'completed'
            ? 'success'
            : 'neutral';
  const stageEnabled = !isJobRunning;
  const openSecondary = (section: SecondarySectionId | null) => {
    setSecondaryInitialSection(section);
    setSecondaryOpen(true);
  };

  const [deckHeight, setDeckHeight] = useState<number | null>(null);
  const deckRef = useRef<HTMLElement>(null);
  const resizeOrigin = useRef<{y: number; height: number; scale: number} | null>(null);
  const resizeDeck = (height: number) => setDeckHeight(Math.max(320, Math.min(850, height)));

  return (
    <main className="workspace-page scanner-workspace" tabIndex={0} aria-label="Scanner workspace">
      <section ref={deckRef} className="scan-deck" style={deckHeight === null ? undefined : {height: deckHeight}} aria-label="Scanner intake, controls and document preview">
        {/* Upper Left Card: intake strip, queue, progress & document preview */}
        <div className="sheet scan-left-card">
          <div className="scan-left-intake">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.png,.jpg,.jpeg,.tif,.tiff,.zip"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  handleStageFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <input
              ref={folderInputRef}
              type="file"
              multiple
              {...({ webkitdirectory: '' } as Record<string, string>)}
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  handleStageFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />

            <div className="scan-left-intake-bar">
              <div
                role="button"
                tabIndex={0}
                aria-label="Drop bank statements or applications, or browse files"
                aria-disabled={!stageEnabled}
                className="dropzone"
                data-over={isDragOver}
                data-compact={stagedFiles.length > 0}
                data-disabled={!stageEnabled}
                onClick={() => stageEnabled && fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.target === e.currentTarget && stageEnabled && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (stageEnabled) setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragOver(false);
                  if (stageEnabled && e.dataTransfer.files?.length) handleStageFiles(e.dataTransfer.files);
                }}
              >
                <span className="drop-mark"><Upload /></span>
                <span className="min-w-0 flex-1">
                  <span className="drop-title">Drop statements and applications</span>
                  <span className="drop-sub">
                    or <span className="link">browse files</span>, PDF, PNG, JPG, TIFF or ZIP
                  </span>
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={!stageEnabled}
                  onClick={(e) => {
                    e.stopPropagation();
                    folderInputRef.current?.click();
                  }}
                >
                  <FolderOpen className="h-4 w-4" />
                  Folder
                </button>
              </div>

              <div className="scan-left-intake-actions">
                <button
                  ref={historyBtnRef}
                  type="button"
                  className="icon-btn"
                  aria-expanded={openQueuePopover === 'history'}
                  onClick={() => setOpenQueuePopover((p) => (p === 'history' ? null : 'history'))}
                  title="Previous scan jobs"
                  aria-label="Previous scan jobs"
                >
                  <History />
                </button>
                <button
                  ref={settingsBtnRef}
                  type="button"
                  className="icon-btn"
                  aria-expanded={openQueuePopover === 'settings'}
                  onClick={() => setOpenQueuePopover((p) => (p === 'settings' ? null : 'settings'))}
                  title="Scan limits"
                  aria-label="Scan limits"
                >
                  <Settings2 />
                </button>
              </div>
            </div>

            {intakeNotices.length > 0 && (
              <div className="intake-notice" role="status">{intakeNotices[0]}</div>
            )}

            {stagedFiles.length > 0 && (
              <details className="staged">
                <summary className="staged-head">
                  <span className="label"><span className="num font-medium text-[var(--ink-1)]">{stagedFiles.length}</span> staged files</span>
                </summary>
                <div className="staged-head">
                  <span className="label">Queue</span>
                  {stageEnabled &&
                    (!confirmClearQueue ? (
                      <button type="button" className="link link-danger" onClick={() => setConfirmClearQueue(true)}>
                        Clear all
                      </button>
                    ) : (
                      <span className="flex items-center gap-3 text-ui-small">
                        <span className="text-[var(--ink-2)]">Remove all staged files?</span>
                        <button type="button" className="link" onClick={() => setConfirmClearQueue(false)}>Keep</button>
                        <button type="button" className="link link-danger" onClick={clearStagedQueue}>Remove</button>
                      </span>
                    ))}
                </div>
                <div className="scroll staged-list">
                  {stagedFiles.map((file) => (
                    <div
                      key={file.id}
                      className="staged-row"
                      data-active={selectedDocId === file.id}
                      onClick={() => { if (editingCell) { showToast('Finish the current cell first.'); return; } setOcrOnly(false); selectDocument(file.id); }}
                    >
                      <FileText className="staged-icon" />
                      <span className="min-w-0 flex-1 truncate">{file.name}</span>
                      <span className="num text-ui-small text-[var(--ink-3)]">{formatFileSize(file.sizeBytes)}</span>
                      {stageEnabled && (
                        <button
                          type="button"
                          className="row-reveal"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeStagedFile(file.id);
                          }}
                          aria-label={`Remove ${file.name}`}
                          title="Remove"
                        >
                          <Trash2 />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </details>
            )}

            <div className="scan-progress">
              <div className="scan-progress-top">
                <div className="scan-active-file">{isJobRunning ? 'Processing files' : stagedFiles.length ? `${stagedFiles.length} files staged` : activeJob ? activeJob.status.replaceAll('_', ' ') : 'Ready for files'}</div>
                <div className="scan-progress-meta num">
                  <span>{elapsedMs != null ? `${Math.floor(elapsedMs/60000)}:${String(Math.floor(elapsedMs/1000)%60).padStart(2,'0')}` : isJobRunning ? 'Scanning' : 'Not scanning'}</span>
                  <span>{stagedFiles.length ? `${stagedFiles.length} staged` : activeJob ? `${activeJob.processedFiles} of ${activeJob.totalFiles}` : '0 files'}</span>
                </div>
              </div>
              {isJobRunning && <ul className="scan-active-list scroll" aria-label="Active files">{activeJob?.files.filter(f => f.status === 'scanning' || f.status === 'uploading').map(f => <li key={f.id}>{f.name}</li>)}</ul>}
              <div className="progress" data-tone={jobTone}>
                {activeJob && activeJob.progressPct !== null ? <span style={{ width: `${activeJob.progressPct}%` }} /> : isJobRunning ? <span className="progress-indeterminate" /> : null}
              </div>
            </div>

            <Popover
              open={openQueuePopover === 'history'}
              onClose={() => setOpenQueuePopover(null)}
              anchor={historyBtnRef}
              align="end"
              className="history-pop"
              label="Previous scan jobs"
            >
              <div className="flex items-baseline justify-between gap-3 px-1 pb-3">
                <span className="font-medium text-[var(--ink-1)]">Previous scan jobs</span>
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    setOpenQueuePopover(null);
                    openSecondary('audit');
                  }}
                >
                  Full audit
                </button>
              </div>
              <label className="search mb-2">
                <Search />
                <input
                  value={historyQuery}
                  onChange={(e) => setHistoryQuery(e.target.value)}
                  placeholder="Search LS-MMDD or status"
                  aria-label="Search scan jobs"
                  autoFocus
                />
              </label>
              <div className="scroll max-h-[300px]">
                {filteredHistoryJobs.length === 0 ? (
                  <div className="empty-inline">No scan jobs found</div>
                ) : (
                  filteredHistoryJobs.map((j) => (
                    <button
                      key={j.id}
                      type="button"
                      className="menu-item job-item"
                      aria-checked={activeJob?.id === j.id}
                      onClick={() => {
                        if (editingCell) { showToast('Finish the current cell first.'); return; }
                        setActiveJobId(j.id);
                        setLinkedRowId(null);
                        setOcrOnly(false);
                        setSelectedDocId(j.files[0]?.id ?? null);
                        setSelectedIds(new Set());
                        setOpenQueuePopover(null);
                      }}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="num block font-medium">{j.sheetName}</span>
                        <span className="num block text-ui-small text-[var(--ink-3)]">
                          {j.createdAtIso.slice(0, 10)}, {j.processedFiles} of {j.totalFiles} files
                        </span>
                      </span>
                      <span className="text-ui-small capitalize text-[var(--ink-3)]">{j.status.replace('_', ' ')}</span>
                    </button>
                  ))
                )}
              </div>
            </Popover>

            <Popover
              open={openQueuePopover === 'settings'}
              onClose={() => setOpenQueuePopover(null)}
              anchor={settingsBtnRef}
              align="end"
              className="limits-pop"
              label="Scan limits"
            >
              <div className="pb-3 font-medium text-[var(--ink-1)]">Scan limits</div>
              <label className="limit-row">
                <span>Regular scan pages</span>
                <input
                  type="number"
                  className="input num"
                  min={1}
                  max={MAX_PAGE_LIMIT}
                  value={regularPageLimit}
                  onChange={(e) => setRegularPageLimit(Math.max(1, Math.min(MAX_PAGE_LIMIT, Number(e.target.value) || 40)))}
                />
              </label>
              <label className="limit-row">
                <span>OCR scan pages</span>
                <input
                  type="number"
                  className="input num"
                  min={1}
                  max={MAX_PAGE_LIMIT}
                  value={ocrPageLimit}
                  onChange={(e) => setOcrPageLimit(Math.max(1, Math.min(MAX_PAGE_LIMIT, Number(e.target.value) || 20)))}
                />
              </label>
              <p className="mt-2 text-ui-small text-[var(--ink-3)]">
                Up to <span className="num">{MAX_PAGE_LIMIT}</span> pages per document.
              </p>
            </Popover>
          </div>

          <div className="scan-left-viewer">
            <DocumentViewer
              documents={visibleDocuments}
              selectedDocumentId={currentDocument?.id ?? null}
              onSelectDocument={selectDocument}
              linkedResult={previewLinkedResult}
              maskSensitive={prefs.maskSensitive}
              expanded={viewerExpanded}
              onSetExpanded={setViewerExpanded}
            />
          </div>
        </div>

        {/* Upper Right Card: Controls, Document details & Extracted review */}
        <div className="sheet scan-side-panel">
              <header className="scan-rail-heading"><span>Documents</span></header>
            <div className="scan-controls">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleRegularScan}
              >
                <ScanLine className="h-4 w-4" />
                Scan
              </button>
              {ocrDocuments.length > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm scan-ocr-trigger"
                  onClick={handleScanOcr}
                >
                  Scan OCR
                  <span className="count-square ocr-count">{ocrDocuments.length}</span>
                </button>
              )}
              
              {(isJobRunning || isJobPaused) && (
                <>
                  <button type="button" className="btn btn-ghost" disabled={!backendStatus.online} title={!backendStatus.online ? backendStatus.reason : undefined} onClick={handlePauseResume}>
                    {isJobPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                    {isJobPaused ? 'Resume' : 'Pause'}
                  </button>
                  {!confirmStopScan ? (
                    <button type="button" className="btn btn-ghost btn-ghost-danger" disabled={!backendStatus.online} title={!backendStatus.online ? backendStatus.reason : undefined} onClick={() => setConfirmStopScan(true)}>
                      <Square className="h-4 w-4" />
                      Stop
                    </button>
                  ) : (
                    <button type="button" className="btn btn-danger" onClick={handleStopScan}>Confirm stop</button>
                  )}
                </>
              )}
            </div>



              <aside className="scan-field-review scroll" aria-label="Extracted fields and review">
                <details className="scan-review-details scan-review-source"><summary>Document details</summary>
                  <label className="field"><span className="field-label">Document</span>
                    <select className="select select-sm w-full" aria-label="Choose document" value={currentDocument?.id ?? ''} disabled={Boolean(editingCell) || !visibleDocuments.length} onChange={e => selectDocument(e.target.value)}>
                      {!visibleDocuments.length && <option value="">No documents</option>}
                      {visibleDocuments.map(doc => <option key={doc.id} value={doc.id}>{doc.name}</option>)}
                    </select>
                  </label>
                  <label className="check-row"><input type="checkbox" checked={ocrOnly} disabled={Boolean(editingCell)} onChange={e => { setOcrOnly(e.target.checked); setLinkedRowId(null); }} /><span>OCR only ({ocrDocuments.length})</span></label>
                  {currentDocument && <div className="scan-source-meta"><span>{currentDocument.pageCount == null ? 'Pages unknown' : `${currentDocument.pageCount} pages`} · {formatFileSize(currentDocument.sizeBytes)}</span><span>{currentDocument.status.replace(/_/g, ' ')}</span></div>}
                  {currentDocument?.ocrReason && <p className="scan-review-issues">{currentDocument.ocrReason}</p>}
                </details>
                {previewLinkedResult ? (
                  <>
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="scan-review-heading">{previewLinkedResult.company || 'Unnamed lead'}</div>
                      {previewLinkedResult.sourcePageNumber && (
                        <span className="muted num shrink-0 text-[length:calc(12px_+_var(--type-adjust))]">
                          p. {previewLinkedResult.sourcePageNumber}
                        </span>
                      )}
                    </div>

                    {linkedRows.length > 1 && (
                      <label className="field">
                        <span className="field-label">Linked result</span>
                        <select
                          className="select select-sm w-full"
                          value={previewLinkedResult.id}
                          disabled={Boolean(editingCell)}
                          onChange={(e) => setLinkedRowId(e.target.value)}
                        >
                          {linkedRows.map((row) => (
                            <option key={row.id} value={row.id}>
                              {row.company || `Lead ${row.leadNumber}`} · {row.leadNumber}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    <details className="scan-review-details"><summary>Extracted fields</summary><dl className="scan-facts-mini">
                      <div>
                        <dt>Applicant</dt>
                        <dd className="truncate">{previewLinkedResult.ownerName || '-'}</dd>
                      </div>
                      <div>
                        <dt>Approval</dt>
                        <dd className="num">{formatCurrencyOrBlank(previewLinkedResult.approvalAmount) || '-'}</dd>
                      </div>
                      <div>
                        <dt>App Revenue</dt>
                        <dd className="num">{formatCurrencyOrBlank(previewLinkedResult.appRevenue) || '-'}</dd>
                      </div>
                      <div>
                        <dt>Daily Cashflow</dt>
                        <dd className="num">{formatCurrencyOrBlank(previewLinkedResult.dailyCashflow) || '-'}</dd>
                      </div>
                    </dl></details>

                    {previewLinkedResult.extractionIssues.length > 0 && (
                      <details className="scan-review-details"><summary>Issues ({previewLinkedResult.extractionIssues.length})</summary><div className="scan-review-issues">
                        {previewLinkedResult.extractionIssues.map((issue, index) => (
                          <p key={index}>{issue}</p>
                        ))}
                      </div></details>
                    )}

                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[length:calc(12.5px_+_var(--type-adjust))] text-[var(--ink-2)]">Review</span>
                      <button
                        type="button"
                        className="link text-[length:calc(12.5px_+_var(--type-adjust))]"
                        onClick={() => {
                          if (editingCell) {
                            showToast('Finish the current cell first.');
                            return;
                          }
                          setReviewRowId(previewLinkedResult.id);
                        }}
                      >
                        Full review
                      </button>
                    </div>

                    <details className="scan-review-details"><summary>Missing fields ({missingReviewFields(previewLinkedResult).length})</summary>
                    {missingReviewFields(previewLinkedResult).map((field) => (
                      <button
                        key={field.key}
                        type="button"
                        className="scan-field-action"
                        onClick={() => beginCellEdit(previewLinkedResult, field.key)}
                      >
                        <span>{field.label}</span>
                        <ChevronRight className="h-3.5 w-3.5 text-[var(--ink-3)]" />
                      </button>
                    ))}
                    {!missingReviewFields(previewLinkedResult).length && (
                      <span className="muted text-[length:calc(12.5px_+_var(--type-adjust))]">No missing review fields</span>
                    )}</details>
                  </>
                ) : (
                  <span className="muted">Extracted fields appear after scanning.</span>
                )}
              </aside>

              {ocrDocuments.length > 0 && (
                <details className="scan-review-details scan-ocr-queue scroll" aria-label="Recommended OCR files"><summary>Recommended OCR · {ocrDocuments.length}</summary>
                  {ocrDocuments.map((doc) => (
                    <div
                      key={doc.id}
                      className="scan-ocr-item"
                      aria-current={doc.id === currentDocument?.id ? 'true' : undefined}
                    >
                      <button
                        type="button"
                        className="scan-ocr-view-btn"
                        onClick={() => {
                          setOcrOnly(false);
                          selectDocument(doc.id);
                        }}
                        title={`View ${doc.name}`}
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--amber-600)]" />
                        <span className="truncate">{doc.name}</span>
                        {doc.pageCount != null && (
                          <span className="num shrink-0 text-[length:calc(12px_+_var(--type-adjust))] text-[var(--ink-3)]">
                            {doc.pageCount}p
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        className="scan-ocr-entry-btn"
                        onClick={() => openManualGridEntryForDoc(doc)}
                      >
                        Enter in grid
                      </button>
                    </div>
                  ))}
                </details>
              )}
            </div>
      </section>

      <div className="scan-deck-resize" role="separator" aria-orientation="horizontal" aria-label="Resize scanner workspace" aria-valuemin={320} aria-valuemax={850} aria-valuenow={deckHeight ?? undefined} tabIndex={0}
        onKeyDown={e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); resizeDeck((deckRef.current?.offsetHeight ?? 500) + (e.key === 'ArrowUp' ? -24 : 24)); } }}
        onDoubleClick={() => setDeckHeight(null)}
        onPointerDown={e => { const deck = deckRef.current; if (!deck) return; e.preventDefault(); resizeOrigin.current = {y: e.clientY, height: deck.offsetHeight, scale: deck.getBoundingClientRect().height / deck.offsetHeight || 1}; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={e => { const start = resizeOrigin.current; if (start) resizeDeck(start.height + (e.clientY - start.y) / start.scale); }}
        onLostPointerCapture={() => { resizeOrigin.current = null; }} />

      {/* Extracted results grid */}
      <section className="sheet results" data-collapsed={resultsCollapsed} aria-label="Extracted results">
        <header className="results-bar">
          <div className="flex min-w-0 items-baseline gap-2.5">
            <button className="link" type="button" onClick={() => setResultsCollapsed(v => !v)} aria-expanded={!resultsCollapsed}>Extracted results {resultsCollapsed ? "+" : "−"}</button><button className="link" type="button" onClick={() => openSecondary('audit')}>Audit</button>
            <span className="sheet-meta num">
              {filteredRows.length} of {jobRows.length}
              {selectedRows.length > 0 && (
                <span className="ml-2.5 font-medium text-[var(--indigo-600)]">{selectedRows.length} selected</span>
              )}
            </span>
          </div>
          <span className="flex-1" />
          {resultsSearchOpen || filters.search ? (
            <label className="search results-search-inline w-[200px]">
              <Search />
              <input
                ref={resultsSearchInputRef}
                value={filters.search}
                onChange={(e) => setFilters((prev) => ({ ...prev, search: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setFilters((prev) => ({ ...prev, search: '' }));
                    setResultsSearchOpen(false);
                  }
                }}
                onBlur={() => {
                  if (!filters.search.trim()) setResultsSearchOpen(false);
                }}
                placeholder="Search results"
                aria-label="Search extracted results"
                autoFocus
              />
              <button
                type="button"
                className="icon-btn icon-btn-sm search-clear"
                aria-label="Clear search"
                onClick={() => {
                  setFilters((prev) => ({ ...prev, search: '' }));
                  setResultsSearchOpen(false);
                }}
              >
                <X />
              </button>
            </label>
          ) : (
            <button
              type="button"
              className="icon-btn icon-btn-sm"
              aria-label="Open results search"
              title="Search results"
              onClick={() => {
                setResultsSearchOpen(true);
                window.requestAnimationFrame(() => resultsSearchInputRef.current?.focus());
              }}
            >
              <Search />
            </button>
          )}
          <button
            ref={filterBtnRef}
            type="button"
            className="btn btn-ghost btn-sm"
            aria-expanded={filterOpen}
            onClick={() => setFilterOpen((v) => !v)}
          >
            <SlidersHorizontal className="h-4 w-4" />
            Filter
            {activeFilterCount > 0 && <span className="count-dot">{activeFilterCount}</span>}
          </button>
          {needsReviewCount > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-ghost-warning btn-sm"
              onClick={() => {
                if (editingCell) { showToast('Finish the current cell first.'); return; }
                const first = jobRows.find((r) => r.status === 'needs_review');
                if (first) { setOcrOnly(false); setSelectedDocId(first.documentId); setLinkedRowId(first.id); setReviewRowId(first.id); }
              }}
            >
              Review
              <span className="num">{needsReviewCount}</span>
            </button>
          )}
          {readyToCommitRows.length > 0 &&
            (!confirmBatchCommit ? (
              <button type="button" className="btn btn-success btn-sm" onClick={() => setConfirmBatchCommit(true)}>
                Create leads
                <span className="num opacity-80">{readyToCommitRows.length}</span>
              </button>
            ) : (
              <span className="flex items-center gap-2">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmBatchCommit(false)}>Cancel</button>
                <button
                  type="button"
                  className="btn btn-success btn-sm"
                  onClick={() => {
                    handleCommitLeadIds(readyToCommitRows.map((r) => r.id));
                    setConfirmBatchCommit(false);
                  }}
                >
                  Create {readyToCommitRows.length} leads
                </button>
              </span>
            ))}
          {filteredRows.length > 0 && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setDistributeOpen(true)}>
              <Send className="h-4 w-4" />
              Assign
            </button>
          )}
          <Menu
            label="More result options"
            width={260}
            items={[
              { section: 'Grid' },
              { label: 'Columns and display', onSelect: () => openSecondary('columns') },
              { label: 'Exports', onSelect: () => openSecondary('export') },
              { section: 'Review' },
              { label: 'Saved corrections', onSelect: () => openSecondary('corrections') },
              { label: 'MCA deductions', onSelect: () => openSecondary('mca') },
              { label: 'Rescan options', onSelect: () => openSecondary('rescan') },
              { section: 'Records' },
              { label: 'Lead sheets', onSelect: () => openSecondary('sheets') },
              { label: 'Scan history and audit', onSelect: () => openSecondary('audit') },
            ]}
          />
        </header>

        <ScannerFilterPopover
          open={filterOpen}
          anchor={filterBtnRef}
          filters={filters}
          reps={reps}
          onChange={setFilters}
          onClose={() => setFilterOpen(false)}
        />

        <div hidden={resultsCollapsed} className="scroll grid-wrap" ref={gridRef} tabIndex={0} aria-label="Scanner results grid">
          {jobRows.length === 0 ? (
            <div className="empty h-full">
              <span className="empty-mark"><ScanLine /></span>
              <strong>No extracted results yet</strong>
              <span>Drop statements into the scan station, then choose Scan.</span>
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="empty h-full">
              <strong>No results match these filters</strong>
              <button type="button" className="link" onClick={() => setFilters(DEFAULT_SCANNER_FILTERS)}>Reset filters</button>
            </div>
          ) : (
            <table className="grid" data-density={prefs.compactDensity ? 'compact' : undefined} data-wrap={prefs.wrapCells}>
              <thead>
                <tr>
                  <th className="sticky-col check-col" style={{ left: 0 }}>
                    <input type="checkbox" checked={allVisibleSelected} onChange={toggleSelectAllVisible} aria-label="Select all visible results" />
                  </th>
                  {prefs.showRowNumbers && <th className={prefs.freezeCompany ? 'sticky-col num text-right' : 'num text-right'} style={{ width: 52, minWidth: 52, left: prefs.freezeCompany ? 52 : undefined }}>#</th>}
                  {visibleColumns.map((col) => {
                    const width = prefs.columnWidths[col.key] ?? col.defaultWidth;
                    const frozen = prefs.freezeCompany && col.key === 'company';
                    const frozenLeft = prefs.showRowNumbers ? 104 : 52;
                    return (
                      <th
                        key={col.key}
                        style={{ width, minWidth: width, left: frozen ? frozenLeft : undefined, textAlign: col.align === 'right' ? 'right' : 'left' }}
                        className={frozen ? 'sticky-col frozen' : 'relative'}
                      >
                        <span className="truncate">{col.label}</span>
                        <GridResizeHandle
                          label={col.label}
                          width={width}
                          onResize={(next) => setPrefs((prev) => ({ ...prev, columnWidths: { ...prev.columnWidths, [col.key]: next } }))}
                        />
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row, idx) => {
                  const isSelected = selectedIds.has(row.id);
                  return (
                    <tr
                      key={row.id}
                      data-selected={isSelected}
                      data-active={reviewRowId === row.id || editingCell?.rowId === row.id}
                      className="cursor-pointer"
                      onClick={() => {
                        if (editingCell) { showToast('Finish the current cell first.'); return; }
                        setOcrOnly(false);
                        setSelectedDocId(row.documentId);
                        setLinkedRowId(row.id);
                        setReviewRowId(row.id);
                      }}
                    >
                      <td className="sticky-col check-col" style={{ left: 0 }} onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          aria-label={`Select ${row.company}`}
                          onChange={() => {
                            const next = new Set(selectedIds);
                            if (next.has(row.id)) next.delete(row.id);
                            else next.add(row.id);
                            setSelectedIds(next);
                          }}
                        />
                      </td>
                      {prefs.showRowNumbers && <td className={prefs.freezeCompany ? 'sticky-col num muted text-right' : 'num muted text-right'} style={{ width: 52, minWidth: 52, left: prefs.freezeCompany ? 52 : undefined }}>{idx + 1}</td>}
                      {visibleColumns.map((col) => {
                        const width = prefs.columnWidths[col.key] ?? col.defaultWidth;
                        const frozen = prefs.freezeCompany && col.key === 'company';
                        const frozenLeft = prefs.showRowNumbers ? 104 : 52;
                        return (
                          <td
                            key={col.key}
                            style={{ width, maxWidth: width, left: frozen ? frozenLeft : undefined, textAlign: col.align === 'right' ? 'right' : 'left' }}
                            className={frozen ? 'sticky-col frozen' : undefined}
                          >
                            {editingCell?.rowId === row.id && editingCell.field === col.key ? (
                              <input ref={cellInputRef} className="scan-cell-input" aria-label={`${col.label}, ${row.company || `lead ${row.leadNumber}`}`} aria-invalid={Boolean(cellError)} title={cellError || 'Enter to save, Tab for next missing field, Escape to cancel'} value={cellDraft} onClick={e => e.stopPropagation()} onChange={e => { setCellDraft(e.target.value); setCellError(''); }} onKeyDown={e => {
                                if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEditingCell(null); setCellError(''); }
                                if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); finishCellEdit(row, editingCell.field, e.key === 'Tab' && !e.shiftKey); }
                              }} />
                            ) : renderCell(row, col.key)}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {cellError && <div role="alert" className="scan-cell-error">{cellError}</div>}
      <ScannerResultDrawer
        row={reviewRow}
        maskSensitive={prefs.maskSensitive}
        backendConnected={backendStatus.online}
        onClose={() => setReviewRowId(null)}
        onSaveEdits={handleSaveRowEdits}
        onUpdateMcaStatus={handleUpdateMcaStatus}
        onOpenDocument={(docId) => {
          setOcrOnly(false);
          setSelectedDocId(docId);
          setLinkedRowId(reviewRow?.id ?? null);
          setViewerExpanded(true);
        }}
        onCommitSingleLead={(rowId) => handleCommitLeadIds([rowId])}
      />
<SecondaryOptionsModal
        open={secondaryOpen}
        initialSection={secondaryInitialSection}
        onClose={() => setSecondaryOpen(false)}
        prefs={prefs}
        onUpdatePrefs={setPrefs}
        activeJob={activeJob}
        jobs={jobs}
        onSelectJob={(jobId) => {
          if (editingCell) { showToast('Finish the current cell first.'); return; }
          setActiveJobId(jobId);
          setLinkedRowId(null);
          setOcrOnly(false);
          const target = jobs.find((j) => j.id === jobId);
          setSelectedDocId(target?.files[0]?.id ?? null);
          setSelectedIds(new Set());
        }}
        visibleRows={filteredRows}
        selectedRows={selectedRows}
        allJobRows={jobRows}
        sheets={sheets}
        onRenameSheet={handleRenameSheet}
        learnedCorrections={learnedCorrections}
        onClearCorrections={() => {
          setLearnedCorrections([]);
          showToast('Cleared saved manual correction memory');
        }}
        onUpdateFileRescanOption={(docId, patch) => {
          if (!activeJob) return;
          setJobs((prev) =>
            prev.map((j) =>
              j.id !== activeJob.id
                ? j
                : {
                    ...j,
                    files: j.files.map((f) => (f.id === docId ? { ...f, ...patch } : f)),
                  }
            )
          );
        }}
        onRetryFailedFiles={() => {
          showToast(
            backendStatus.online
              ? 'Queued flagged files for rescan'
              : 'Rescan requires the live Scanner service'
          );
        }}
        onCleanStagedResults={() => {
          if (!activeJob) return;
          setResults((prev) =>
            prev.filter(
              (r) =>
                r.jobId !== activeJob.id ||
                r.status === 'committed' ||
                r.status === 'assigned'
            )
          );
          setSelectedIds(new Set());
          showToast('Cleaned uncommitted staged rows (committed leads preserved)');
        }}
        onUpdateMcaStatus={handleUpdateMcaStatus}
        onOpenRowReview={(rowId) => setReviewRowId(rowId)}
        backendConnected={backendStatus.online}
        onNotify={showToast}
      />
<DistributeLeadsModal
        open={distributeOpen}
        onClose={() => setDistributeOpen(false)}
        activeJob={activeJob}
        visibleRows={filteredRows}
        selectedRows={selectedRows}
        committedRows={committedRows}
        reps={reps}
        sheets={sheets}
        backendConnected={backendStatus.online}
        onConfirmDemoDistribution={handleConfirmDemoDistribution}
        onReclaimDemoAssignments={() => {
          if (!activeJob) return;
          setResults((prev) =>
            prev.map((r) =>
              r.jobId === activeJob.id && r.assignedRepId
                ? {
                    ...r,
                    status: 'committed',
                    assignedRepId: undefined,
                    assignedRepName: undefined,
                    assignedSheetName: undefined,
                    revision: r.revision + 1,
                  }
                : r
            )
          );
          showToast('Demo reclaim: returned assigned leads to uncommitted/committed pool');
        }}
        onUnassignSelectedDemo={(leadIds) => {
          const idSet = new Set(leadIds);
          setResults((prev) =>
            prev.map((r) =>
              idSet.has(r.id) && r.assignedRepId
                ? {
                    ...r,
                    status: 'committed',
                    assignedRepId: undefined,
                    assignedRepName: undefined,
                    assignedSheetName: undefined,
                    revision: r.revision + 1,
                  }
                : r
            )
          );
          showToast('Demo unassign applied to selected scope');
        }}
      />
</main>
  );
}
