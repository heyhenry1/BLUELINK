import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, FileText, X } from 'lucide-react';
import { Menu } from '../../ui';
import type { ScannerMcaEntry, ScannerResultRow } from '../../types/scanner';
import { formatCurrencyOrBlank, maskSensitiveValue } from '../../services/scannerExport';

interface ScannerResultDrawerProps {
  row: ScannerResultRow | null;
  maskSensitive: boolean;
  backendConnected: boolean;
  onClose: () => void;
  onSaveEdits: (
    rowId: string,
    patch: Partial<ScannerResultRow>,
    changedFields: Array<{ field: string; originalValue: string; correctedValue: string }>
  ) => void;
  onUpdateMcaStatus: (
    rowId: string,
    mcaId: string,
    status: ScannerMcaEntry['status']
  ) => void;
  onOpenDocument: (documentId: string) => void;
  onCommitSingleLead: (rowId: string) => void;
}

export function ScannerResultDrawer({
  row,
  maskSensitive,
  backendConnected,
  onClose,
  onSaveEdits,
  onUpdateMcaStatus,
  onOpenDocument,
  onCommitSingleLead,
}: ScannerResultDrawerProps) {
  const [company, setCompany] = useState('');
  const [dba, setDba] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phones, setPhones] = useState('');
  const [emails, setEmails] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [businessAddress, setBusinessAddress] = useState('');
  const [ein, setEin] = useState('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmCommit, setConfirmCommit] = useState(false);

  useEffect(() => {
    if (!row) return;
    setCompany(row.company);
    setDba(row.dba);
    setOwnerName(row.ownerName);
    setPhones(row.phones.join(', '));
    setEmails(row.emails.join(', '));
    setBirthDate(row.birthDate);
    setBusinessAddress(row.businessAddress);
    setEin(row.ein);
    setConfirmDiscard(false);
    setConfirmCommit(false);
  }, [row?.id, row?.revision]);

  const isDirty = Boolean(
    row &&
      (company !== row.company ||
        dba !== row.dba ||
        ownerName !== row.ownerName ||
        phones !== row.phones.join(', ') ||
        emails !== row.emails.join(', ') ||
        birthDate !== row.birthDate ||
        businessAddress !== row.businessAddress ||
        ein !== row.ein)
  );

  const requestClose = () => {
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    onClose();
  };

  useEffect(() => {
    if (!row) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (isDirty && !confirmDiscard) {
          setConfirmDiscard(true);
        } else {
          setConfirmDiscard(false);
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [row, isDirty, confirmDiscard, onClose]);

  const handleSave = (markReady: boolean) => {
    if (!row) return;
    const nextPhones = phones
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const nextEmails = emails
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const changes: Array<{ field: string; originalValue: string; correctedValue: string }> = [];
    if (company !== row.company) changes.push({ field: 'Company', originalValue: row.company, correctedValue: company });
    if (dba !== row.dba) changes.push({ field: 'DBA', originalValue: row.dba, correctedValue: dba });
    if (ownerName !== row.ownerName) changes.push({ field: 'Owner / Applicant', originalValue: row.ownerName, correctedValue: ownerName });
    if (phones !== row.phones.join(', ')) changes.push({ field: 'Phone', originalValue: row.phones.join(', '), correctedValue: nextPhones.join(', ') });
    if (emails !== row.emails.join(', ')) changes.push({ field: 'Email', originalValue: row.emails.join(', '), correctedValue: nextEmails.join(', ') });
    if (birthDate !== row.birthDate) changes.push({ field: 'Birth Date', originalValue: row.birthDate, correctedValue: birthDate });
    if (businessAddress !== row.businessAddress) changes.push({ field: 'Business Address', originalValue: row.businessAddress, correctedValue: businessAddress });
    if (ein !== row.ein) changes.push({ field: 'EIN', originalValue: row.ein, correctedValue: ein });

    onSaveEdits(
      row.id,
      {
        company: company.trim(),
        dba: dba.trim(),
        ownerName: ownerName.trim(),
        phones: nextPhones,
        emails: nextEmails,
        birthDate: birthDate.trim(),
        businessAddress: businessAddress.trim(),
        ein: ein.trim(),
        status:
          markReady && (row.status === 'needs_review' || row.status === 'staged')
            ? 'ready'
            : row.status,
      },
      changes
    );
    setConfirmDiscard(false);
  };

  if (!row) return null;

  const done = row.status === 'committed' || row.status === 'assigned';
  const canMarkReviewed = row.status === 'needs_review' || row.status === 'staged';
  const money = (v: number | null | undefined) => formatCurrencyOrBlank(v ?? null);
  const metrics: Array<[string, string, boolean?]> = (
    [
      ['Approval', money(row.approvalAmount)],
      ['App Revenue', money(row.appRevenue)],
      ['Daily Cashflow', money(row.dailyCashflow), (row.dailyCashflow ?? 0) < 0],
    ] as Array<[string, string, boolean?]>
  ).filter(([, v]) => v);

  const field = (label: string, value: string, set: (v: string) => void, opts: { mono?: boolean; wide?: boolean; placeholder?: string } = {}) => (
    <label className={`field ${opts.wide ? 'col-span-2' : ''}`}>
      <span className="field-label">{label}</span>
      <input className={`input ${opts.mono ? 'num' : ''}`} value={value} placeholder={opts.placeholder} onChange={(e) => set(e.target.value)} />
    </label>
  );

  return createPortal(
    <>
      <div className="drawer-layer" onMouseDown={requestClose} />
      <aside className="drawer review-drawer" role="dialog" aria-modal="true" aria-label={`Review ${row.company}`}>
        <header className="drawer-head">
          <div className="min-w-0 flex-1">
            <div className="drawer-kicker num">
              Lead {row.leadNumber}
              <span className="status ml-3" data-tone={row.status === 'needs_review' ? 'warning' : row.status === 'duplicate' ? 'danger' : done ? 'success' : row.status === 'ready' ? 'info' : 'neutral'}>
                {row.status === 'needs_review' ? 'Needs review' : row.status.replace('_', ' ').replace(/^./, (c) => c.toUpperCase())}
              </span>
            </div>
            <h2 className="drawer-title">{row.company || 'Unnamed lead'}</h2>
            <button type="button" className="drawer-source" onClick={() => onOpenDocument(row.documentId)} title="Open source document">
              <FileText />
              <span className="truncate">{row.sourceFileName}</span>
              {row.sourcePageNumber ? <span className="num">page {row.sourcePageNumber}</span> : null}
            </button>
          </div>
          <button type="button" className="drawer-close-btn" aria-label="Close review drawer" title="Close" onClick={requestClose}>
            <X />
          </button>
        </header>

        {confirmDiscard && (
          <div className="confirm-bar">
            <span>Discard unsaved edits?</span>
            <span className="flex items-center gap-4">
              <button type="button" className="link" onClick={() => setConfirmDiscard(false)}>Keep editing</button>
              <button type="button" className="link link-danger" onClick={onClose}>Discard</button>
            </span>
          </div>
        )}

        <div className="scroll drawer-body">
          {(row.extractionIssues.length > 0 || row.status === 'duplicate') && (
            <div className="callout" data-tone="danger">
              <AlertTriangle />
              <div>
                <strong>{row.status === 'duplicate' ? 'Duplicate record' : 'Review required'}</strong>
                {row.extractionIssues.length > 0 && (
                  <ul>{row.extractionIssues.map((issue, idx) => <li key={idx}>{issue}</li>)}</ul>
                )}
              </div>
            </div>
          )}

          {metrics.length > 0 && (
            <div className="figure-row">
              {metrics.map(([label, value, negative]) => (
                <div key={label} className="figure">
                  <span className="figure-label">{label}</span>
                  <span className="figure-value num" data-negative={negative || undefined}>{value}</span>
                </div>
              ))}
            </div>
          )}

          <section className="drawer-section">
            <h3 className="section-label">Contact and application</h3>
            <div className="form-grid">
              {field('Company', company, setCompany)}
              {field('DBA', dba, setDba)}
              {field('Owner or applicant', ownerName, setOwnerName)}
              {field('Birth Date', birthDate, setBirthDate, { mono: true, placeholder: 'YYYY-MM-DD' })}
              {field('Phones', phones, setPhones, { placeholder: 'Separate with commas' })}
              {field('Emails', emails, setEmails, { placeholder: 'Separate with commas' })}
              {field('Business Address', businessAddress, setBusinessAddress, { wide: true })}
              {field(maskSensitive ? 'EIN, masked in grid' : 'EIN', ein, setEin, { mono: true })}
              {row.bankAccount && (
                <div className="field">
                  <span className="field-label">Bank Account</span>
                  <span className="readonly num">{maskSensitive ? maskSensitiveValue(row.bankAccount, 'account') : row.bankAccount}</span>
                </div>
              )}
            </div>
          </section>

          <section className="drawer-section">
            <h3 className="section-label">Monthly statements <span className="num">{row.statements.length}</span></h3>
            {row.statements.length === 0 ? (
              <p className="quiet-note">No statement months were extracted.</p>
            ) : (
              <table className="ledger">
                <thead>
                  <tr><th>Month</th><th className="text-right">Deposits</th><th className="text-right">Withdrawals</th><th className="text-right">Ending balance</th></tr>
                </thead>
                <tbody>
                  {row.statements.map((st, i) => (
                    <tr key={i}>
                      <td>{st.month}</td>
                      <td className="num">{money(st.deposits)}</td>
                      <td className="num muted">{money(st.withdrawals)}</td>
                      <td className="num strong">{money(st.endingBalance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="drawer-section">
            <h3 className="section-label">MCA deductions <span className="section-hint">Confirm each one manually</span></h3>
            {row.mcaEntries.length === 0 ? (
              <p className="quiet-note">No MCA deductions were detected.</p>
            ) : (
              <div className="mca-list">
                {row.mcaEntries.map((mca) => (
                  <div key={mca.id} className="mca-row" data-status={mca.status}>
                    <div className="min-w-0 flex-1">
                      <div className="mca-funder">{mca.funderName}</div>
                      <div className="num mca-terms">
                        {money(mca.deductionAmount)} {mca.cadence}, {money(mca.monthlyEstimate)} per month
                      </div>
                      {(mca.evidenceSnippet || mca.pageNumber) && (
                        <div className="num mca-evidence">
                          {mca.evidenceSnippet}
                          {mca.pageNumber ? `${mca.evidenceSnippet ? ', ' : ''}page ${mca.pageNumber}` : ''}
                        </div>
                      )}
                    </div>
                    <span className="status" data-tone={mca.status === 'confirmed' ? 'success' : mca.status === 'rejected' ? 'danger' : 'warning'}>
                      {mca.status === 'unconfirmed' ? 'Unconfirmed' : mca.status === 'confirmed' ? 'Confirmed' : 'Rejected'}
                    </span>
                    {mca.status === 'unconfirmed' ? (
                      <span className="mca-actions">
                        <button type="button" className="link link-success" onClick={() => onUpdateMcaStatus(row.id, mca.id, 'confirmed')}>Confirm</button>
                        <button type="button" className="link link-danger" onClick={() => onUpdateMcaStatus(row.id, mca.id, 'rejected')}>Reject</button>
                      </span>
                    ) : (
                      <Menu
                        label={`Change ${mca.funderName} status`}
                        className="icon-btn icon-btn-sm"
                        width={200}
                        items={[
                          { label: 'Confirm', checked: mca.status === 'confirmed', onSelect: () => onUpdateMcaStatus(row.id, mca.id, 'confirmed') },
                          { label: 'Reject', checked: mca.status === 'rejected', onSelect: () => onUpdateMcaStatus(row.id, mca.id, 'rejected') },
                          'separator',
                          { label: 'Revoke decision', onSelect: () => onUpdateMcaStatus(row.id, mca.id, 'unconfirmed') },
                        ]}
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <footer className="drawer-foot">
          {confirmCommit ? (
            <>
              <span className="foot-note">
                {backendConnected
                  ? `Commit "${company}" to CRM leads. Duplicate protection stays on.`
                  : `Create "${company}" in the local CRM after duplicate checks. No server write.`}
              </span>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmCommit(false)}>Cancel</button>
              <button
                type="button"
                className="btn btn-success"
                onClick={() => {
                  onCommitSingleLead(row.id);
                  setConfirmCommit(false);
                }}
              >
                Create lead
              </button>
            </>
          ) : (
            <>
              {done ? (
                <span className="status" data-tone="success"><CheckCircle2 className="hidden" />{row.status === 'assigned' ? `Assigned to ${row.assignedRepName}` : 'Committed to CRM'}</span>
              ) : row.status === 'ready' ? (
                <button type="button" className="btn btn-success" onClick={() => setConfirmCommit(true)}>Create lead</button>
              ) : (
                <span className="foot-note">{row.status === 'duplicate' ? 'Duplicates cannot be committed.' : 'Mark reviewed before creating a lead.'}</span>
              )}
              <span className="flex-1" />
              <button type="button" className="btn btn-ghost" onClick={requestClose}>Close</button>
              {isDirty && <button type="button" className={canMarkReviewed ? 'btn btn-secondary' : 'btn btn-primary'} onClick={() => handleSave(false)}>Save edits</button>}
              {canMarkReviewed && <button type="button" className="btn btn-primary" onClick={() => handleSave(true)}>Mark reviewed</button>}
            </>
          )}
        </footer>
      </aside>
    </>,
    document.body
  );
}
