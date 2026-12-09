import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { Menu, Segmented } from '../../ui';
import { Modal } from '../../components/Modal';
import type {
  DistributionMethod,
  DistributionPlanPreview,
  LeadNumberRangeSpec,
  LeadSheetRecord,
  ScannerJob,
  ScannerRep,
  ScannerResultRow,
} from '../../types/scanner';
import {
  buildDistributionPlan,
  DISTRIBUTION_METHODS,
} from '../../services/scannerDistribution';
import { formatCurrencyOrBlank } from '../../services/scannerExport';

interface DistributeLeadsModalProps {
  open: boolean;
  onClose: () => void;
  activeJob: ScannerJob | null;
  visibleRows: ScannerResultRow[];
  selectedRows: ScannerResultRow[];
  committedRows: ScannerResultRow[];
  reps: ScannerRep[];
  sheets: LeadSheetRecord[];
  backendConnected: boolean;
  onConfirmDemoDistribution: (plan: DistributionPlanPreview, targetSheetMode: string) => void;
  onReclaimDemoAssignments: (repId?: string) => void;
  onUnassignSelectedDemo: (leadIds: string[]) => void;
}

export function DistributeLeadsModal({
  open,
  onClose,
  activeJob,
  visibleRows,
  selectedRows,
  committedRows,
  reps,
  sheets,
  backendConnected,
  onConfirmDemoDistribution,
  onReclaimDemoAssignments,
  onUnassignSelectedDemo,
}: DistributeLeadsModalProps) {
  const [scope, setScope] = useState<'visible' | 'selected' | 'committed'>('visible');
  const [method, setMethod] = useState<DistributionMethod>('equal_split');
  const [selectedRepIds, setSelectedRepIds] = useState<string[]>([]);
  const [secondaryOpen, setSecondaryOpen] = useState(false);

  // Secondary method-specific state
  const [allowReassignOwned, setAllowReassignOwned] = useState(false);
  const [allowStagedDemoPreview, setAllowStagedDemoPreview] = useState(false);
  const [autoRoundRobinEnabled, setAutoRoundRobinEnabled] = useState(false);
  const [sheetImportMode, setSheetImportMode] = useState<'new_auto' | 'existing'>('new_auto');
  const [existingSheetId, setExistingSheetId] = useState('');

  const [ranges, setRanges] = useState<LeadNumberRangeSpec[]>([]);
  const [fixedQuantities, setFixedQuantities] = useState<Record<string, number>>({});
  const [percentages, setPercentages] = useState<Record<string, number>>({});
  const [manualMap, setManualMap] = useState<Record<string, string>>({});
  const [remainderRepId, setRemainderRepId] = useState('');

  // Preview confirmation guard: changing ANY input invalidates previewedHash!
  const [previewedHash, setPreviewedHash] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const eligibleReps = useMemo(() => reps.filter((r) => r.active && r.eligible), [reps]);
  const hasRealPresence = useMemo(
    () => eligibleReps.some((r) => r.presence === 'online' || r.presence === 'offline'),
    [eligibleReps]
  );
  const [loggedInOnly, setLoggedInOnly] = useState(false);

  useEffect(() => {
    if (!open) return;
    setScope(selectedRows.length > 0 ? 'selected' : committedRows.length > 0 ? 'committed' : 'visible');
    setMethod('equal_split');
    setSelectedRepIds(eligibleReps.slice(0, 2).map((r) => r.id));
    setSecondaryOpen(false);
    setAllowReassignOwned(false);
    setAllowStagedDemoPreview(false);
    setAutoRoundRobinEnabled(false);
    setPreviewedHash(null);
    setSubmitting(false);
    setExistingSheetId(sheets[0]?.id ?? '');
    if (eligibleReps.length >= 2) {
      setRanges([
        { id: 'rng-1', repId: eligibleReps[0].id, from: '1', to: '5' },
        { id: 'rng-2', repId: eligibleReps[1].id, from: '6', to: '12' },
      ]);
      setPercentages({ [eligibleReps[0].id]: 50, [eligibleReps[1].id]: 50 });
      setFixedQuantities({ [eligibleReps[0].id]: 3, [eligibleReps[1].id]: 3 });
      setRemainderRepId(eligibleReps[0].id);
    }
  }, [open, selectedRows.length, committedRows.length, eligibleReps, sheets]);

  const displayedReps = useMemo(
    () => (hasRealPresence && loggedInOnly ? eligibleReps.filter((r) => r.presence === 'online') : eligibleReps),
    [eligibleReps, hasRealPresence, loggedInOnly]
  );

  const chosenReps = useMemo(
    () => displayedReps.filter((r) => selectedRepIds.includes(r.id)),
    [displayedReps, selectedRepIds]
  );

  const scopeRows = useMemo(() => {
    if (scope === 'selected') return selectedRows;
    if (scope === 'committed') return committedRows;
    return visibleRows;
  }, [scope, selectedRows, committedRows, visibleRows]);

  const scopeLabel =
    scope === 'selected'
      ? `Selected results (${selectedRows.length})`
      : scope === 'committed'
        ? `Committed batch (${committedRows.length})`
        : `Visible results (${visibleRows.length})`;

  const plan = useMemo(
    () =>
      buildDistributionPlan({
        method,
        scopeRows,
        scopeLabel,
        selectedReps: chosenReps,
        originalScanDateIso:
          activeJob?.completedAtIso ?? activeJob?.createdAtIso ?? new Date().toISOString(),
        reservedSheetNames: sheets.map((s) => s.name),
        allowReassignOwned,
        allowStagedDemoPreview,
        ranges,
        fixedQuantities,
        percentages,
        manualMap,
        remainderRepId,
      }),
    [
      method,
      scopeRows,
      scopeLabel,
      chosenReps,
      activeJob?.completedAtIso,
      activeJob?.createdAtIso,
      sheets,
      allowReassignOwned,
      allowStagedDemoPreview,
      ranges,
      fixedQuantities,
      percentages,
      manualMap,
      remainderRepId,
    ]
  );

  // Invalidate preview confirmation whenever the computed plan hash changes
  const isFreshPreviewConfirmed = previewedHash !== null && previewedHash === plan.planHash;

  const toggleRep = (repId: string) => {
    if (method === 'single_rep') {
      setSelectedRepIds([repId]);
      return;
    }
    setSelectedRepIds((prev) =>
      prev.includes(repId) ? prev.filter((id) => id !== repId) : [...prev, repId]
    );
  };

  const defaultMethods = DISTRIBUTION_METHODS.filter((m) => m.tier === 'default');
  const secondaryMethods = DISTRIBUTION_METHODS.filter((m) => m.tier === 'secondary');
  const activeMeta = DISTRIBUTION_METHODS.find((m) => m.id === method)!;

  const assignedCountInScope = scopeRows.filter((r) => Boolean(r.assignedRepId)).length;

  const totalLeads = plan.buckets.reduce((acc, b) => acc + b.leadIds.length, 0);
  const pctTotal = chosenReps.reduce((acc, r) => acc + Number(percentages[r.id] ?? 0), 0);
  const repSelect = (value: string, onChange: (v: string) => void, placeholder: string, extraClass = '') => (
    <select className={`select select-sm ${extraClass}`} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{placeholder}</option>
      {chosenReps.map((rep) => <option key={rep.id} value={rep.id}>{rep.fullName}</option>)}
    </select>
  );

  return (
    <Modal
      open={open}
      title="Assign leads"
      subtitle="Split results across representatives and lead sheets"
      widthClass="max-w-[1080px]"
      onClose={onClose}
      footer={
        <div className="flex w-full items-center gap-3">
          {assignedCountInScope > 0 && (
            <Menu
              label="Assignment recovery"
              width={240}
              trigger={({ ref, open: isOpen, toggle }) => (
                <button ref={ref as React.Ref<HTMLButtonElement>} type="button" className="btn btn-ghost" aria-expanded={isOpen} onClick={toggle}>
                  Recover assignments<ChevronDown className="h-4 w-4" />
                </button>
              )}
              items={[
                { label: `Unassign ${assignedCountInScope} in scope`, onSelect: () => onUnassignSelectedDemo(scopeRows.map((r) => r.id)) },
                { label: 'Reclaim all assignments', danger: true, onSelect: () => onReclaimDemoAssignments() },
              ]}
            />
          )}
          <span className="flex-1" />
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          {!isFreshPreviewConfirmed ? (
            <button type="button" className="btn btn-secondary" disabled={!plan.valid} onClick={() => setPreviewedHash(plan.planHash)}>
              Verify plan
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={!plan.valid || submitting}
              onClick={() => {
                if (submitting) return;
                setSubmitting(true);
                onConfirmDemoDistribution(plan, sheetImportMode === 'existing' ? existingSheetId : 'new_auto');
                setSubmitting(false);
                onClose();
              }}
            >
              <ShieldCheck className="h-4 w-4" />
              {backendConnected ? 'Confirm distribution' : 'Apply demo distribution'}
            </button>
          )}
        </div>
      }
    >
      <div className="assign-layout">
        <div className="assign-config">
          {!backendConnected && <p className="quiet-note">Local preview · Live assignment unavailable</p>}
          <section className="assign-step">
            <h3 className="step-label"><span className="step-n">1</span>Leads to assign</h3>
            <Segmented
              label="Assignment scope"
              value={scope}
              onChange={(v) => setScope(v as typeof scope)}
              items={[
                { id: 'visible', label: 'Visible', count: visibleRows.length },
                ...(selectedRows.length > 0 ? [{ id: 'selected', label: 'Selected', count: selectedRows.length }] : []),
                ...(committedRows.length > 0 ? [{ id: 'committed', label: 'Committed', count: committedRows.length }] : []),
              ]}
            />
          </section>

          <section className="assign-step">
            <h3 className="step-label">
              <span className="step-n">2</span>Representatives
              <span className="step-meta num">{chosenReps.length} chosen</span>
              <span className="flex-1" />
              {hasRealPresence && (
                <label className="check-row text-ui-small"><input type="checkbox" checked={loggedInOnly} onChange={(e) => setLoggedInOnly(e.target.checked)} /><span>Signed in only</span></label>
              )}
              {method !== 'single_rep' && displayedReps.length > 0 && (
                <button type="button" className="link" onClick={() => setSelectedRepIds(selectedRepIds.length === displayedReps.length ? [] : displayedReps.map((r) => r.id))}>
                  {selectedRepIds.length === displayedReps.length ? 'Clear' : 'Select all'}
                </button>
              )}
            </h3>
            {displayedReps.length === 0 ? (
              <p className="quiet-note">No active, eligible representatives are available.</p>
            ) : (
              <div className="rep-grid">
                {displayedReps.map((rep) => {
                  const checked = selectedRepIds.includes(rep.id);
                  return (
                    <label key={rep.id} className="rep-option" data-checked={checked}>
                      <input type={method === 'single_rep' ? 'radio' : 'checkbox'} checked={checked} onChange={() => toggleRep(rep.id)} />

                      <span className="truncate">{rep.fullName}</span>
                      {rep.presence === 'online' && <span className="presence-dot" title="Signed in" />}
                    </label>
                  );
                })}
              </div>
            )}
          </section>

          <section className="assign-step">
            <h3 className="step-label"><span className="step-n">3</span>Method</h3>
            <div className="method-list" role="radiogroup" aria-label="Distribution method">
              {defaultMethods.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={method === m.id}
                  className="method-option"
                  onClick={() => {
                    setMethod(m.id);
                    if (m.id === 'single_rep' && selectedRepIds.length > 1) setSelectedRepIds([selectedRepIds[0]]);
                  }}
                >
                  <strong>{m.label}</strong>
                  <span>{m.shortDesc}</span>
                </button>
              ))}
            </div>
            <label className="field mt-3">
              <span className="field-label">Advanced split</span>
              <select
                className="select"
                value={activeMeta.tier === 'secondary' ? method : ''}
                onChange={(e) => e.target.value && setMethod(e.target.value as DistributionMethod)}
              >
                <option value="">Choose an advanced method</option>
                {secondaryMethods.map((m) => (
                  <option key={m.id} value={m.id}>{m.label}{!m.r14AdapterSupported ? ', demo only' : ''}</option>
                ))}
              </select>
            </label>
            {activeMeta.tier === 'secondary' && <p className="quiet-note mt-2">{activeMeta.shortDesc}</p>}

            {method === 'lead_number_ranges' && (
              <div className="param-block">
                <div className="param-head"><span>Lead number ranges, no overlaps</span>
                  <button type="button" className="link" onClick={() => setRanges((prev) => [...prev, { id: `rng-${Date.now()}`, repId: chosenReps[0]?.id ?? '', from: '', to: '' }])}><Plus className="h-4 w-4" />Add range</button>
                </div>
                {ranges.map((r) => (
                  <div key={r.id} className="param-row">
                    <input type="number" className="input input-sm num w-[84px]" placeholder="From" value={r.from} onChange={(e) => setRanges((prev) => prev.map((x) => (x.id === r.id ? { ...x, from: e.target.value } : x)))} aria-label="Range start" />
                    <span className="range-to">to</span>
                    <input type="number" className="input input-sm num w-[84px]" placeholder="To" value={r.to} onChange={(e) => setRanges((prev) => prev.map((x) => (x.id === r.id ? { ...x, to: e.target.value } : x)))} aria-label="Range end" />
                    {repSelect(r.repId, (v) => setRanges((prev) => prev.map((x) => (x.id === r.id ? { ...x, repId: v } : x))), 'Choose rep', 'flex-1')}
                    <button type="button" className="icon-btn icon-btn-sm" data-tone="danger" onClick={() => setRanges((prev) => prev.filter((x) => x.id !== r.id))} aria-label="Remove range"><Trash2 /></button>
                  </div>
                ))}
              </div>
            )}

            {(method === 'fixed_quantities' || method === 'percentage_split') && (
              <div className="param-block">
                <div className="param-head">
                  <span>{method === 'fixed_quantities' ? 'Leads per rep' : 'Share per rep, totals 100%'}</span>
                  {method === 'percentage_split' && <span className="num" data-tone={pctTotal === 100 ? 'success' : 'warning'}>{pctTotal}%</span>}
                </div>
                {chosenReps.map((rep) => (
                  <label key={rep.id} className="param-row">
                    <span className="flex-1 truncate">{rep.fullName}</span>
                    <input
                      type="number"
                      className="input input-sm num w-[96px] text-right"
                      min={0}
                      max={method === 'percentage_split' ? 100 : undefined}
                      value={method === 'fixed_quantities' ? fixedQuantities[rep.id] ?? 0 : percentages[rep.id] ?? 0}
                      onChange={(e) => {
                        const n = Math.max(0, Number(e.target.value) || 0);
                        if (method === 'fixed_quantities') setFixedQuantities((prev) => ({ ...prev, [rep.id]: n }));
                        else setPercentages((prev) => ({ ...prev, [rep.id]: Math.min(100, n) }));
                      }}
                    />
                  </label>
                ))}
              </div>
            )}

            {method === 'manual_assignment' && (
              <div className="param-block">
                <div className="param-head"><span>Remainder goes to</span>{repSelect(remainderRepId, setRemainderRepId, 'Choose rep')}</div>
                <div className="scroll max-h-[200px]">
                  {scopeRows.slice(0, 12).map((row) => (
                    <div key={row.id} className="param-row">
                      <span className="num text-[var(--ink-3)]">{row.leadNumber}</span>
                      <span className="flex-1 truncate">{row.company}</span>
                      {repSelect(manualMap[row.id] ?? '', (v) => setManualMap((prev) => ({ ...prev, [row.id]: v })), 'Remainder')}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="assign-step">
            <h3 className="step-label"><span className="step-n">4</span>Sheet and rules</h3>
            <div className="flex flex-wrap items-end gap-3">
              <label className="field flex-1">
                <span className="field-label">Target lead sheet</span>
                <select className="select" value={sheetImportMode} onChange={(e) => setSheetImportMode(e.target.value as 'new_auto' | 'existing')}>
                  <option value="new_auto">New split sheet per rep, LS-MMDD plus initial</option>
                  <option value="existing">Attach to an existing sheet</option>
                </select>
              </label>
              {sheetImportMode === 'existing' && (
                <label className="field w-[200px]">
                  <span className="field-label">Sheet</span>
                  <select className="select" value={existingSheetId} onChange={(e) => setExistingSheetId(e.target.value)}>
                    {sheets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </label>
              )}
            </div>
            <div className="radio-stack mt-4">
              <label className="check-row"><input type="checkbox" checked={allowReassignOwned} onChange={(e) => setAllowReassignOwned(e.target.checked)} /><span>Allow reassigning leads that already have an owner</span></label>
              <label className="check-row"><input type="checkbox" checked={allowStagedDemoPreview} onChange={(e) => setAllowStagedDemoPreview(e.target.checked)} /><span>Include staged leads in preview</span></label>
              <label className="check-row"><input type="checkbox" checked={autoRoundRobinEnabled} disabled={!backendConnected} onChange={(e) => setAutoRoundRobinEnabled(e.target.checked)} /><span>Auto round robin for imported leads</span></label>
            </div>
          </section>
          <section className="assign-step assign-plan" aria-label="Assignment plan preview">
          <div className="plan-head">
            <span className="label">Plan preview</span>
            
          </div>
          <div className="plan-figures">
            <div><span className="display-num">{plan.totalEligible}</span><span className="label">Eligible</span></div>
            <div><span className="display-num" data-muted={plan.exclusions.length === 0 || undefined}>{plan.exclusions.length}</span><span className="label">Excluded</span></div>
            <div><span className="display-num" data-muted={plan.remainderLeadIds.length === 0 || undefined}>{plan.remainderLeadIds.length}</span><span className="label">Remainder</span></div>
          </div>
          {plan.validationErrors.length > 0 ? (
            <div className="callout" data-tone="danger">
              <AlertTriangle />
              <ul>{plan.validationErrors.map((err, i) => <li key={i}>{err}</li>)}</ul>
            </div>
          ) : plan.buckets.length === 0 ? (
            <p className="quiet-note">Choose representatives to see how leads will be split.</p>
          ) : (
            <div className="bucket-list">
              {plan.buckets.map((b) => (
                <div key={b.rep.id} className="bucket">
                  <div className="bucket-top">
                    <span className="truncate font-medium text-[var(--ink-1)]">{b.rep.fullName}</span>
                    <span className="num bucket-count">{b.leadIds.length}</span>
                  </div>
                  <div className="bucket-bar"><span style={{ width: `${totalLeads ? (b.leadIds.length / totalLeads) * 100 : 0}%` }} /></div>
                  <div className="bucket-meta num">
                    <span className="text-[var(--indigo-600)]">{b.sheetName}</span>
                    {formatCurrencyOrBlank(b.knownRevenueTotal) && <span>{formatCurrencyOrBlank(b.knownRevenueTotal)} revenue</span>}
                    {formatCurrencyOrBlank(b.approvalTotal) && <span>{formatCurrencyOrBlank(b.approvalTotal)} approval</span>}
                    {b.unknownRevenueCount > 0 && <span>{b.unknownRevenueCount} unknown revenue</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
          {plan.exclusions.length > 0 && (
            <details className="exclusions">
              <summary>Why {plan.exclusions.length} {plan.exclusions.length === 1 ? 'lead is' : 'leads are'} excluded</summary>
              <ul>{plan.exclusions.map((ex, i) => <li key={i}><strong>{ex.company}</strong> {ex.reason}</li>)}</ul>
            </details>
          )}
          {isFreshPreviewConfirmed && <div className="plan-verified"><ShieldCheck />Plan verified. Any change requires verifying again.</div>}
          </section>
        </div>
      </div>
    </Modal>
  );
}
