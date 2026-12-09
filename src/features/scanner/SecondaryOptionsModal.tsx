import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, Download, FileArchive, RefreshCw } from 'lucide-react';
import { Menu } from '../../ui';
import { Modal } from '../../components/Modal';
import type {
  FieldCorrectionEntry,
  LeadSheetRecord,
  ScannerColumnKey,
  ScannerGridPrefs,
  ScannerJob,
  ScannerMcaEntry,
  ScannerResultRow,
  StagedDocument,
} from '../../types/scanner';
import {
  DEFAULT_GRID_PREFS,
  SCANNER_COLUMNS,
} from './scannerColumns';
import {
  buildAuditCsv,
  buildResultsCsv,
  downloadCsvFile,
  downloadRepPackageZip,
  formatCurrencyOrBlank,
} from '../../services/scannerExport';
import { validateManualSheetName } from '../../services/scannerNaming';

export type SecondarySectionId =
  | 'columns'
  | 'export'
  | 'corrections'
  | 'rescan'
  | 'audit'
  | 'mca'
  | 'sheets';

interface SecondaryOptionsModalProps {
  open: boolean;
  initialSection?: SecondarySectionId | null;
  onClose: () => void;
  prefs: ScannerGridPrefs;
  onUpdatePrefs: (next: ScannerGridPrefs) => void;
  activeJob: ScannerJob | null;
  jobs: ScannerJob[];
  onSelectJob: (jobId: string) => void;
  visibleRows: ScannerResultRow[];
  selectedRows: ScannerResultRow[];
  allJobRows: ScannerResultRow[];
  sheets: LeadSheetRecord[];
  onRenameSheet: (sheetId: string, newName: string) => void;
  learnedCorrections: FieldCorrectionEntry[];
  onClearCorrections: () => void;
  onUpdateFileRescanOption: (
    docId: string,
    patch: Partial<Pick<StagedDocument, 'ocrModeOverride' | 'pageLimitOverride'>>
  ) => void;
  onRetryFailedFiles: () => void;
  onCleanStagedResults: () => void;
  onUpdateMcaStatus: (rowId: string, mcaId: string, status: ScannerMcaEntry['status']) => void;
  onOpenRowReview: (rowId: string) => void;
  backendConnected: boolean;
  onNotify: (msg: string) => void;
}

export function SecondaryOptionsModal({
  open,
  initialSection = null,
  onClose,
  prefs,
  onUpdatePrefs,
  activeJob,
  jobs,
  onSelectJob,
  visibleRows,
  selectedRows,
  allJobRows,
  sheets,
  onRenameSheet,
  learnedCorrections,
  onClearCorrections,
  onUpdateFileRescanOption,
  onRetryFailedFiles,
  onCleanStagedResults,
  onUpdateMcaStatus,
  onOpenRowReview,
  backendConnected,
  onNotify,
}: SecondaryOptionsModalProps) {
  const [expandedSection, setExpandedSection] = useState<SecondarySectionId | null>(initialSection ?? 'columns');
  const [exportScope, setExportScope] = useState<'filtered' | 'selected'>('filtered');
  const [auditIssuesOnly, setAuditIssuesOnly] = useState(false);
  const [confirmClearCorr, setConfirmClearCorr] = useState(false);
  const [confirmCleanStaged, setConfirmCleanStaged] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setExpandedSection(initialSection ?? 'columns');
      setExportScope(selectedRows.length > 0 ? 'selected' : 'filtered');
      setConfirmClearCorr(false);
      setConfirmCleanStaged(false);
      setRenameValue(activeJob?.sheetName ?? '');
      setRenameError(null);
    }
  }, [open, initialSection, activeJob?.sheetName, selectedRows.length]);

  const toggleSection = (id: SecondarySectionId) => {
    setExpandedSection((prev) => (prev === id ? null : id));
  };

  const orderedColumnDefs = prefs.columnOrder
    .map((key) => SCANNER_COLUMNS.find((c) => c.key === key))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  const visibleColDefs = orderedColumnDefs.filter((c) => prefs.visibleColumns.includes(c.key));
  const exportRows = exportScope === 'selected' ? selectedRows : visibleRows;
  const exportScopeLabel =
    exportScope === 'selected'
      ? `Selected records (${selectedRows.length})`
      : `Visible records (${visibleRows.length})`;

  const flaggedFiles = (activeJob?.files ?? []).filter(
    (f) => f.status === 'failed' || f.ocrRecommended || f.status === 'review_required'
  );
  const auditFiles = (activeJob?.files ?? []).filter((f) =>
    auditIssuesOnly ? f.status !== 'completed' || f.ocrRecommended : true
  );
  const mcaItems = allJobRows.flatMap((row) =>
    row.mcaEntries.map((mca) => ({ row, mca }))
  );
  const needsReviewRows = allJobRows.filter((r) => r.status === 'needs_review');

  const moveColumn = (key: ScannerColumnKey, dir: -1 | 1) => {
    const idx = prefs.columnOrder.indexOf(key);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= prefs.columnOrder.length) return;
    const copy = [...prefs.columnOrder];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    onUpdatePrefs({ ...prefs, columnOrder: copy });
  };

  const toggleColumn = (key: ScannerColumnKey) => {
    if (key === 'company') return; // Keep Company column anchored
    const exists = prefs.visibleColumns.includes(key);
    const next = exists
      ? prefs.visibleColumns.filter((k) => k !== key)
      : [...prefs.visibleColumns, key];
    onUpdatePrefs({ ...prefs, visibleColumns: next });
  };

  const section = expandedSection ?? 'columns';
  const NAV: Array<{ id: SecondarySectionId; label: string; meta?: string }> = [
    { id: 'columns', label: 'Columns and display', meta: `${prefs.visibleColumns.length} of ${SCANNER_COLUMNS.length}` },
    { id: 'export', label: 'Exports' },
    { id: 'corrections', label: 'Review and corrections', meta: needsReviewRows.length ? String(needsReviewRows.length) : learnedCorrections.length ? String(learnedCorrections.length) : undefined },
    { id: 'rescan', label: 'Rescan and cleanup', meta: flaggedFiles.length ? String(flaggedFiles.length) : undefined },
    { id: 'audit', label: 'History and audit' },
    { id: 'mca', label: 'MCA review', meta: mcaItems.length ? String(mcaItems.length) : undefined },
    { id: 'sheets', label: 'Lead sheets' },
  ];
  const DISPLAY_TOGGLES: Array<{ key: 'compactDensity' | 'wrapCells' | 'showRowNumbers' | 'freezeCompany' | 'maskSensitive'; label: string }> = [
    { key: 'compactDensity', label: 'Compact rows' },
    { key: 'wrapCells', label: 'Wrap cell text' },
    { key: 'showRowNumbers', label: 'Row numbers' },
    { key: 'freezeCompany', label: 'Freeze Company column' },
    { key: 'maskSensitive', label: 'Mask EIN and Bank Account' },
  ];
  const sheetName = activeJob?.sheetName || 'LS-EXPORT';

  const mcaDecision = (rowId: string, mca: ScannerMcaEntry) =>
    mca.status === 'unconfirmed' ? (
      <span className="mca-actions">
        <button type="button" className="link link-success" onClick={() => onUpdateMcaStatus(rowId, mca.id, 'confirmed')}>Confirm</button>
        <button type="button" className="link link-danger" onClick={() => onUpdateMcaStatus(rowId, mca.id, 'rejected')}>Reject</button>
      </span>
    ) : (
      <span className="flex items-center gap-2">
        <span className="status" data-tone={mca.status === 'confirmed' ? 'success' : 'danger'}>{mca.status === 'confirmed' ? 'Confirmed' : 'Rejected'}</span>
        <button type="button" className="link" onClick={() => onUpdateMcaStatus(rowId, mca.id, 'unconfirmed')}>Revoke</button>
      </span>
    );

  return (
    <Modal
      open={open}
      title="Scanner options"
      subtitle="Grid display, exports, corrections, rescans, audit, MCA review and lead sheets"
      widthClass="max-w-[1020px]"
      onClose={onClose}
      footer={<button type="button" className="btn btn-primary" onClick={onClose}>Done</button>}
    >
      <div className="split-modal">
        <nav className="split-nav" aria-label="Scanner option sections">
          {NAV.map((n) => (
            <button key={n.id} type="button" className="split-nav-item" aria-current={section === n.id ? 'page' : undefined} onClick={() => setExpandedSection(n.id)}>
              <span className="flex-1 truncate">{n.label}</span>
              {n.meta && <span className="num split-nav-meta">{n.meta}</span>}
            </button>
          ))}
        </nav>

        <div className="split-pane scroll">
          {section === 'columns' && (
            <>
              <div className="pane-head">
                <h3 className="pane-title">Columns and display</h3>
                <Menu
                  label="Column presets"
                  width={220}
                  items={[
                    { label: 'Show all columns', onSelect: () => onUpdatePrefs({ ...prefs, visibleColumns: SCANNER_COLUMNS.map((c) => c.key) }) },
                    { label: 'Auto-fit widths', onSelect: () => onUpdatePrefs({ ...prefs, columnWidths: {} }) },
                    { label: 'Restore default columns', onSelect: () => onUpdatePrefs({ ...prefs, visibleColumns: DEFAULT_GRID_PREFS.visibleColumns, columnOrder: DEFAULT_GRID_PREFS.columnOrder, columnWidths: {} }) },
                    'separator',
                    { label: 'Reset entire view', danger: true, onSelect: () => onUpdatePrefs({ ...DEFAULT_GRID_PREFS }) },
                  ]}
                />
              </div>
              <div className="check-grid mb-6">
                {DISPLAY_TOGGLES.map((t) => (
                  <label key={t.key} className="check-row">
                    <input type="checkbox" checked={prefs[t.key]} onChange={(e) => onUpdatePrefs({ ...prefs, [t.key]: e.target.checked })} />
                    <span>{t.label}</span>
                  </label>
                ))}
              </div>
              <h4 className="section-label">Order and visibility</h4>
              <div className="order-list">
                {orderedColumnDefs.map((col, idx) => (
                  <div key={col.key} className="order-row" data-hidden={!prefs.visibleColumns.includes(col.key)}>
                    <label className="check-row flex-1">
                      <input type="checkbox" checked={prefs.visibleColumns.includes(col.key)} disabled={col.key === 'company'} onChange={() => toggleColumn(col.key)} />
                      <span>{col.label}</span>
                      {col.sensitive && <span className="text-ui-small text-[var(--ink-3)]">Sensitive</span>}
                    </label>
                    <button type="button" className="icon-btn icon-btn-sm row-reveal-soft" disabled={idx === 0} onClick={() => moveColumn(col.key, -1)} aria-label={`Move ${col.label} up`}><ArrowUp /></button>
                    <button type="button" className="icon-btn icon-btn-sm row-reveal-soft" disabled={idx === orderedColumnDefs.length - 1} onClick={() => moveColumn(col.key, 1)} aria-label={`Move ${col.label} down`}><ArrowDown /></button>
                  </div>
                ))}
              </div>
              <p className="quiet-note mt-5">
                Shortcuts in the document viewer: <kbd>Esc</kbd> closes, <kbd>Left</kbd> and <kbd>Right</kbd> switch documents, <kbd>+</kbd> and <kbd>-</kbd> zoom, <kbd>R</kbd> rotates, <kbd>0</kbd> fits the page.
              </p>
            </>
          )}

          {section === 'export' && (
            <>
              <div className="pane-head"><h3 className="pane-title">Exports</h3></div>
              <div className="field mb-5">
                <span className="field-label">Records to include</span>
                <div className="radio-stack">
                  <label className="check-row"><input type="radio" name="exportScope" checked={exportScope === 'filtered'} onChange={() => setExportScope('filtered')} /><span>Visible records, <span className="num">{visibleRows.length}</span></span></label>
                  <label className="check-row" data-disabled={selectedRows.length === 0}><input type="radio" name="exportScope" disabled={selectedRows.length === 0} checked={exportScope === 'selected'} onChange={() => setExportScope('selected')} /><span>Selected records, <span className="num">{selectedRows.length}</span></span></label>
                </div>
              </div>
              <div className="export-cards">
                <button
                  type="button"
                  className="export-card"
                  disabled={exportRows.length === 0}
                  onClick={() => {
                    downloadCsvFile(buildResultsCsv(exportRows, visibleColDefs, prefs.maskSensitive), `${sheetName}-results.csv`);
                    onNotify(`Exported ${exportRows.length} rows to Excel CSV`);
                  }}
                >
                  <Download />
                  <strong>Excel CSV</strong>
                  <span>Visible columns, {prefs.maskSensitive ? 'EIN and Bank Account masked' : 'unmasked'}</span>
                </button>
                <button
                  type="button"
                  className="export-card"
                  data-primary="true"
                  disabled={exportRows.length === 0}
                  onClick={() => {
                    downloadRepPackageZip({ rows: exportRows, columns: visibleColDefs, sheetName, scopeLabel: exportScopeLabel, maskSensitive: prefs.maskSensitive });
                    onNotify(`Exported Rep Package ZIP (${exportRows.length} rows)`);
                  }}
                >
                  <FileArchive />
                  <strong>Rep package ZIP</strong>
                  <span>Results CSV, manifest.json and README. Original PDFs are not included offline.</span>
                </button>
              </div>
              <p className="quiet-note mt-5">Included fields: {visibleColDefs.map((c) => c.label).join(', ')}.</p>
            </>
          )}

          {section === 'corrections' && (
            <>
              <div className="pane-head">
                <h3 className="pane-title">Review and corrections</h3>
                {learnedCorrections.length > 0 && (!confirmClearCorr ? (
                  <button type="button" className="link link-danger" onClick={() => setConfirmClearCorr(true)}>Clear memory</button>
                ) : (
                  <span className="flex items-center gap-4 text-ui-small">
                    <span className="text-[var(--ink-2)]">Clear saved corrections?</span>
                    <button type="button" className="link" onClick={() => setConfirmClearCorr(false)}>Keep</button>
                    <button type="button" className="link link-danger" onClick={() => { onClearCorrections(); setConfirmClearCorr(false); }}>Clear</button>
                  </span>
                ))}
              </div>
              {needsReviewRows.length > 0 && (
                <>
                  <h4 className="section-label">Waiting for review <span className="num">{needsReviewRows.length}</span></h4>
                  <div className="list-rows mb-6">
                    {needsReviewRows.map((r) => (
                      <button key={r.id} type="button" className="list-row" onClick={() => { onClose(); onOpenRowReview(r.id); }}>
                        <span className="row-flag" data-tone="warning" />
                        <span className="num text-[var(--ink-3)]">{r.leadNumber}</span>
                        <span className="flex-1 truncate font-medium">{r.company || 'Unnamed lead'}</span>
                        <span className="link">Review</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
              <h4 className="section-label">Saved corrections <span className="num">{learnedCorrections.length}</span></h4>
              {learnedCorrections.length === 0 ? (
                <p className="quiet-note">Manual edits made during review are remembered here.</p>
              ) : (
                <div className="list-rows">
                  {learnedCorrections.map((c) => (
                    <div key={c.id} className="list-row">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{c.company}, {c.field}</span>
                        <span className="block truncate text-ui-small">
                          <span className="text-[var(--ink-3)] line-through">{c.originalValue || 'Blank'}</span>
                          <span className="mx-2 text-[var(--ink-4)]">to</span>
                          <span className="text-[var(--ink-1)]">{c.correctedValue}</span>
                        </span>
                      </span>
                      <span className="text-ui-small text-[var(--ink-3)]">{c.actor}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {section === 'rescan' && (
            <>
              <div className="pane-head">
                <h3 className="pane-title">Rescan and cleanup</h3>
                <button type="button" className="btn btn-secondary" disabled={flaggedFiles.length === 0} onClick={onRetryFailedFiles}><RefreshCw className="h-4 w-4" />Rescan flagged</button>
              </div>
              {flaggedFiles.length === 0 ? (
                <p className="quiet-note">No files are flagged for weak text, missing fields or scan failure.</p>
              ) : (
                <div className="list-rows">
                  {flaggedFiles.map((file) => (
                    <div key={file.id} className="list-row">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{file.name}</span>
                        <span className="block truncate text-ui-small text-[var(--amber-600)]">{file.error || file.ocrReason || 'Weak text flagged for review'}</span>
                      </span>
                      <select className="select select-sm" value={file.ocrModeOverride ?? (file.ocrRecommended ? 'ocr' : 'regular')} onChange={(e) => onUpdateFileRescanOption(file.id, { ocrModeOverride: e.target.value as 'regular' | 'ocr' })} aria-label={`Scan mode for ${file.name}`}>
                        <option value="regular">Regular</option>
                        <option value="ocr">OCR</option>
                      </select>
                      <input type="number" className="input input-sm num w-[76px]" min={1} max={150} value={file.pageLimitOverride ?? activeJob?.ocrPageLimit ?? 20} onChange={(e) => onUpdateFileRescanOption(file.id, { pageLimitOverride: Math.max(1, Math.min(150, Number(e.target.value) || 20)) })} title="Page limit for this file" aria-label={`Page limit for ${file.name}`} />
                    </div>
                  ))}
                </div>
              )}
              <div className="danger-zone">
                <div className="min-w-0 flex-1">
                  <strong>Clean staged results</strong>
                  <span>Removes uncommitted rows from this job. Committed leads are never deleted.</span>
                </div>
                {!confirmCleanStaged ? (
                  <button type="button" className="link link-danger" onClick={() => setConfirmCleanStaged(true)}>Clean</button>
                ) : (
                  <span className="flex items-center gap-4">
                    <button type="button" className="link" onClick={() => setConfirmCleanStaged(false)}>Keep</button>
                    <button type="button" className="btn btn-danger" onClick={() => { onCleanStagedResults(); setConfirmCleanStaged(false); }}>Remove rows</button>
                  </span>
                )}
              </div>
            </>
          )}

          {section === 'audit' && (
            <>
              <div className="pane-head">
                <h3 className="pane-title">History and audit</h3>
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={auditFiles.length === 0}
                  onClick={() => {
                    downloadCsvFile(buildAuditCsv(auditFiles), `${activeJob?.sheetName || 'LS-SCAN'}-audit.csv`);
                    onNotify(`Exported scan audit (${auditFiles.length} rows)`);
                  }}
                >
                  <Download className="h-4 w-4" />Export audit
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-5 pb-4">
                <select className="select w-[320px]" value={activeJob?.id ?? ''} onChange={(e) => onSelectJob(e.target.value)} aria-label="Select scan job">
                  {jobs.map((j) => (
                    <option key={j.id} value={j.id}>{j.sheetName}, {j.status.replace('_', ' ')}, {j.processedFiles} of {j.totalFiles} files</option>
                  ))}
                </select>
                {activeJob?.durationMs !== null && activeJob?.durationMs !== undefined && (
                  <span className="num text-ui-small text-[var(--ink-3)]">{(activeJob.durationMs / 1000).toFixed(1)}s with {activeJob.engine}</span>
                )}
                <span className="flex-1" />
                <label className="check-row"><input type="checkbox" checked={auditIssuesOnly} onChange={(e) => setAuditIssuesOnly(e.target.checked)} /><span>Issues only</span></label>
              </div>
              <div className="ledger-wrap scroll">
                <table className="ledger">
                  <thead>
                    <tr><th>Document</th><th>Company</th><th>Type</th><th>Text</th><th className="text-right">Pages</th><th>Status</th><th>Details</th></tr>
                  </thead>
                  <tbody>
                    {auditFiles.length === 0 ? (
                      <tr><td colSpan={7} className="muted text-center">No audit rows match this filter.</td></tr>
                    ) : (
                      auditFiles.map((f) => (
                        <tr key={f.id}>
                          <td className="strong max-w-[180px] truncate">{f.name}</td>
                          <td className="max-w-[150px] truncate">{f.extractedCompany || ''}</td>
                          <td className="muted capitalize">{f.docType.replace('_', ' ')}</td>
                          <td className="muted">{f.textStatus}</td>
                          <td className="num">{f.pageCount ?? ''}</td>
                          <td className="capitalize">{f.status.replace('_', ' ')}</td>
                          <td className="muted max-w-[200px] truncate">{f.error || f.ocrReason || f.detailsNote || ''}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {section === 'mca' && (
            <>
              <div className="pane-head"><h3 className="pane-title">MCA review</h3></div>
              <p className="quiet-note mb-5">Detected deductions need manual confirmation. Identities, payoffs and renewals are never confirmed automatically.</p>
              {mcaItems.length === 0 ? (
                <p className="quiet-note">No MCA deductions were detected in this job.</p>
              ) : (
                <div className="list-rows">
                  {mcaItems.map(({ row, mca }) => (
                    <div key={mca.id} className="list-row">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{mca.funderName}<span className="ml-2 font-normal text-[var(--ink-3)]">{row.company}</span></span>
                        <span className="num block truncate text-ui-small text-[var(--ink-3)]">
                          {formatCurrencyOrBlank(mca.deductionAmount)} {mca.cadence}, {formatCurrencyOrBlank(mca.monthlyEstimate)} per month{mca.evidenceSnippet ? `, ${mca.evidenceSnippet}` : ''}
                        </span>
                      </span>
                      {mcaDecision(row.id, mca)}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {section === 'sheets' && (
            <>
              <div className="pane-head"><h3 className="pane-title">Lead sheets</h3></div>
              {!backendConnected && (
                <div className="callout mb-5" data-tone="warning">
                  <AlertTriangle />
                  <div>Cross-year name reservation needs the live server. Renames here apply to local demo records only.</div>
                </div>
              )}
              {activeJob && (
                <div className="flex items-end gap-3 pb-2">
                  <label className="field flex-1">
                    <span className="field-label">Active sheet name, scan date and audit trail are kept</span>
                    <input className="input num uppercase" value={renameValue} onChange={(e) => { setRenameValue(e.target.value); setRenameError(null); }} />
                  </label>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!renameValue.trim() || renameValue === activeJob.sheetName}
                    onClick={() => {
                      const check = validateManualSheetName(renameValue, activeJob.sheetId, sheets);
                      if (!check.ok || !check.normalized) {
                        setRenameError(check.error ?? 'Invalid sheet name');
                        return;
                      }
                      onRenameSheet(activeJob.sheetId, check.normalized);
                      setRenameError(null);
                    }}
                  >
                    Rename
                  </button>
                </div>
              )}
              {renameError && <p className="field-error">{renameError}</p>}
              {sheets.length > 0 && (
                <div className="list-rows mt-4">
                  {sheets.map((s) => (
                    <div key={s.id} className="list-row">
                      <span className="min-w-0 flex-1">
                        <span className="num block font-medium">{s.name}</span>
                        <span className="block truncate text-ui-small text-[var(--ink-3)]">
                          {[s.repName && `For ${s.repName}`, s.renamedFrom && `Renamed from ${s.renamedFrom}`].filter(Boolean).join(', ')}
                        </span>
                      </span>
                      <span className="num text-ui-small text-[var(--ink-3)]">{s.leadCount} leads, {s.fullScanDateIso.slice(0, 10)}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
