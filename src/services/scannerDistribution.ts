import type {
  DistributionExclusion,
  DistributionMethod,
  DistributionPlanPreview,
  DistributionPlanRepBucket,
  LeadNumberRangeSpec,
  ScannerRep,
  ScannerResultRow,
} from '../types/scanner';
import { reserveRepSplitSheetName } from './scannerNaming';

export interface DistributionMethodMeta {
  id: DistributionMethod;
  label: string;
  shortDesc: string;
  tier: 'default' | 'secondary';
  r14AdapterSupported: boolean;
  liveContractNote: string;
}

export const DISTRIBUTION_METHODS: DistributionMethodMeta[] = [
  {
    id: 'single_rep',
    label: 'Send to one rep',
    shortDesc: 'Assign the entire eligible scope to one representative.',
    tier: 'default',
    r14AdapterSupported: true,
    liveContractNote: 'Supported in R14 live contract; backend endpoint not mounted in offline build.',
  },
  {
    id: 'equal_split',
    label: 'Equal split',
    shortDesc: 'Contiguous allocations across selected reps with deterministic remainder.',
    tier: 'default',
    r14AdapterSupported: true,
    liveContractNote: 'Supported in R14 live contract; backend endpoint not mounted in offline build.',
  },
  {
    id: 'round_robin',
    label: 'Round robin',
    shortDesc: 'Distribute one lead at a time in stable input order.',
    tier: 'secondary',
    r14AdapterSupported: true,
    liveContractNote: 'Supported in R14 live contract; backend endpoint not mounted in offline build.',
  },
  {
    id: 'highest_revenue_first',
    label: 'Highest revenue first (Qreach)',
    shortDesc:
      'Sort by known revenue descending (company A-Z tie-break, unknown last), then assign 1-by-1 round robin.',
    tier: 'secondary',
    r14AdapterSupported: false,
    liveContractNote:
      'Requires backend ordered round-robin preview/commit support (not yet exposed in R14 adapter).',
  },
  {
    id: 'revenue_balanced',
    label: 'Revenue balanced (R14)',
    shortDesc:
      'Assign highest known revenue first to rep with lowest accumulated revenue; unknown revenue allocated separately.',
    tier: 'secondary',
    r14AdapterSupported: true,
    liveContractNote: 'Server-authoritative R14 algorithm; backend endpoint not mounted in offline build.',
  },
  {
    id: 'odd_even',
    label: 'Odd / Even',
    shortDesc: 'Requires exactly 2 reps; odd lead numbers to Rep 1, even lead numbers to Rep 2.',
    tier: 'secondary',
    r14AdapterSupported: true,
    liveContractNote: 'Supported in R14 live contract; backend endpoint not mounted in offline build.',
  },
  {
    id: 'lead_number_ranges',
    label: 'Lead number ranges',
    shortDesc: 'Multiple non-overlapping lead number ranges, one rep per range.',
    tier: 'secondary',
    r14AdapterSupported: false,
    liveContractNote: 'Documented in R14 spec; live frontend adapter requires range endpoint extension.',
  },
  {
    id: 'fixed_quantities',
    label: 'Fixed quantities',
    shortDesc: 'Assign an explicit lead count to each selected rep.',
    tier: 'secondary',
    r14AdapterSupported: false,
    liveContractNote: 'Documented in R14 spec; live frontend adapter requires quantity endpoint extension.',
  },
  {
    id: 'percentage_split',
    label: 'Percentage split',
    shortDesc: 'Assign percentages per rep totaling 100% with deterministic largest-remainder rounding.',
    tier: 'secondary',
    r14AdapterSupported: false,
    liveContractNote: 'Documented in R14 spec; live frontend adapter requires percentage endpoint extension.',
  },
  {
    id: 'manual_assignment',
    label: 'Manual assignment',
    shortDesc: 'Assign specific leads manually with an explicit remainder recipient.',
    tier: 'secondary',
    r14AdapterSupported: false,
    liveContractNote: 'Documented in R14 spec; live frontend adapter requires manual-map endpoint extension.',
  },
];

export interface BuildPlanInput {
  method: DistributionMethod;
  scopeRows: ScannerResultRow[];
  scopeLabel: string;
  selectedReps: ScannerRep[];
  originalScanDateIso: string;
  reservedSheetNames: string[];
  allowReassignOwned: boolean;
  allowStagedDemoPreview: boolean;
  ranges?: LeadNumberRangeSpec[];
  fixedQuantities?: Record<string, number>;
  percentages?: Record<string, number>;
  manualMap?: Record<string, string>; // leadId -> repId
  remainderRepId?: string;
}

export function buildDistributionPlan(input: BuildPlanInput): DistributionPlanPreview {
  const errors: string[] = [];
  const exclusions: DistributionExclusion[] = [];
  const eligible: ScannerResultRow[] = [];

  for (const row of input.scopeRows) {
    if (row.status === 'duplicate') {
      exclusions.push({ leadId: row.id, company: row.company || `Lead #${row.leadNumber}`, reason: 'Duplicate record' });
      continue;
    }
    if (row.status === 'needs_review') {
      exclusions.push({
        leadId: row.id,
        company: row.company || `Lead #${row.leadNumber}`,
        reason: 'Review required before distribution',
      });
      continue;
    }
    if (row.assignedRepId && !input.allowReassignOwned) {
      exclusions.push({
        leadId: row.id,
        company: row.company || `Lead #${row.leadNumber}`,
        reason: `Already assigned to ${row.assignedRepName || 'rep'}`,
      });
      continue;
    }
    if (!input.allowStagedDemoPreview && row.status !== 'committed' && row.status !== 'assigned') {
      exclusions.push({
        leadId: row.id,
        company: row.company || `Lead #${row.leadNumber}`,
        reason: 'Must be reviewed & committed to CRM before live assignment',
      });
      continue;
    }
    eligible.push(row);
  }

  const activeReps = input.selectedReps.filter((r) => r.active && r.eligible);
  if (activeReps.length === 0) {
    errors.push('Select at least one eligible representative.');
  }
  if (eligible.length === 0) {
    errors.push('No eligible leads remain in the chosen scope after exclusions.');
  }

  // Reserve atomic-style unique split sheet names using actual recipient first initial
  const workingNames = new Set(input.reservedSheetNames.map((n) => n.toUpperCase()));
  const bucketMap = new Map<string, DistributionPlanRepBucket>();
  for (const rep of activeReps) {
    const reserved = reserveRepSplitSheetName(
      input.originalScanDateIso,
      rep.firstName,
      workingNames
    );
    workingNames.add(reserved.name.toUpperCase());
    bucketMap.set(rep.id, {
      rep,
      sheetName: reserved.name,
      leadIds: [],
      leadNumbers: [],
      knownRevenueTotal: 0,
      unknownRevenueCount: 0,
      approvalTotal: 0,
    });
  }

  const pushToRep = (repId: string, row: ScannerResultRow) => {
    const b = bucketMap.get(repId);
    if (!b) return;
    b.leadIds.push(row.id);
    b.leadNumbers.push(row.leadNumber);
    if (row.appRevenue !== null && Number.isFinite(row.appRevenue)) {
      b.knownRevenueTotal += row.appRevenue;
    } else {
      b.unknownRevenueCount += 1;
    }
    if (row.approvalAmount !== null && Number.isFinite(row.approvalAmount)) {
      b.approvalTotal += row.approvalAmount;
    }
  };

  const remainderLeadIds: string[] = [];

  if (errors.length === 0) {
    switch (input.method) {
      case 'single_rep': {
        if (activeReps.length !== 1) {
          errors.push('Send to one rep requires exactly 1 selected representative.');
        } else {
          for (const row of eligible) pushToRep(activeReps[0].id, row);
        }
        break;
      }

      case 'equal_split': {
        const baseCount = Math.floor(eligible.length / activeReps.length);
        const rem = eligible.length % activeReps.length;
        let cursor = 0;
        activeReps.forEach((rep, idx) => {
          const take = baseCount + (idx < rem ? 1 : 0);
          for (let i = 0; i < take && cursor < eligible.length; i += 1) {
            pushToRep(rep.id, eligible[cursor]);
            cursor += 1;
          }
        });
        break;
      }

      case 'round_robin': {
        eligible.forEach((row, idx) => {
          const rep = activeReps[idx % activeReps.length];
          pushToRep(rep.id, row);
        });
        break;
      }

      case 'highest_revenue_first': {
        // Original Qreach: sort by revenue desc, unknown strictly AFTER known (never treated as 0), tie-break by company A-Z
        const ordered = [...eligible].sort((a, b) => {
          const aKnown = a.appRevenue !== null && Number.isFinite(a.appRevenue);
          const bKnown = b.appRevenue !== null && Number.isFinite(b.appRevenue);
          if (aKnown && !bKnown) return -1;
          if (!aKnown && bKnown) return 1;
          if (aKnown && bKnown && b.appRevenue! !== a.appRevenue!) {
            return b.appRevenue! - a.appRevenue!;
          }
          const compCmp = (a.company || '').localeCompare(b.company || '', undefined, {
            sensitivity: 'base',
          });
          if (compCmp !== 0) return compCmp;
          return a.id.localeCompare(b.id);
        });
        ordered.forEach((row, idx) => {
          const rep = activeReps[idx % activeReps.length];
          pushToRep(rep.id, row);
        });
        break;
      }

      case 'revenue_balanced': {
        // R14 known-revenue greedy balance: highest known revenues assigned to rep with lowest accumulated revenue,
        // deterministic tie-break by count then rep index; unknown revenue allocated separately round-robin
        const knownRows = eligible
          .filter((r) => r.appRevenue !== null && Number.isFinite(r.appRevenue))
          .sort((a, b) => {
            if (b.appRevenue! !== a.appRevenue!) return b.appRevenue! - a.appRevenue!;
            return a.id.localeCompare(b.id);
          });
        const unknownRows = eligible.filter(
          (r) => r.appRevenue === null || !Number.isFinite(r.appRevenue)
        );

        for (const row of knownRows) {
          let bestRep = activeReps[0];
          let bestBucket = bucketMap.get(bestRep.id)!;
          for (let i = 1; i < activeReps.length; i += 1) {
            const candidate = activeReps[i];
            const b = bucketMap.get(candidate.id)!;
            if (
              b.knownRevenueTotal < bestBucket.knownRevenueTotal ||
              (b.knownRevenueTotal === bestBucket.knownRevenueTotal &&
                b.leadIds.length < bestBucket.leadIds.length)
            ) {
              bestRep = candidate;
              bestBucket = b;
            }
          }
          pushToRep(bestRep.id, row);
        }

        // Separate deterministic allocation for unknown revenue
        unknownRows.forEach((row, idx) => {
          const rep = activeReps[idx % activeReps.length];
          pushToRep(rep.id, row);
        });
        break;
      }

      case 'odd_even': {
        if (activeReps.length !== 2) {
          errors.push('Odd / Even requires exactly 2 selected representatives.');
        } else {
          for (const row of eligible) {
            const target = row.leadNumber % 2 !== 0 ? activeReps[0] : activeReps[1];
            pushToRep(target.id, row);
          }
        }
        break;
      }

      case 'lead_number_ranges': {
        const specs = (input.ranges ?? []).filter((r) => r.repId && r.from !== '' && r.to !== '');
        if (specs.length === 0) {
          errors.push('Add at least one valid lead number range.');
          break;
        }
        const parsed = specs.map((s) => ({
          repId: s.repId,
          from: Number(s.from),
          to: Number(s.to),
        }));
        for (const p of parsed) {
          if (!Number.isInteger(p.from) || !Number.isInteger(p.to) || p.from < 1 || p.to < p.from) {
            errors.push(`Invalid range ${p.from}-${p.to}: start must be >= 1 and <= end.`);
          }
          if (!bucketMap.has(p.repId)) {
            errors.push('Range references an unselected or ineligible rep.');
          }
        }
        // Check overlaps
        const sortedRanges = [...parsed].sort((a, b) => a.from - b.from);
        for (let i = 1; i < sortedRanges.length; i += 1) {
          if (sortedRanges[i].from <= sortedRanges[i - 1].to) {
            errors.push(
              `Overlapping ranges (${sortedRanges[i - 1].from}-${sortedRanges[i - 1].to} and ${sortedRanges[i].from}-${sortedRanges[i].to}).`
            );
          }
        }
        if (errors.length === 0) {
          for (const row of eligible) {
            const hit = parsed.find((p) => row.leadNumber >= p.from && row.leadNumber <= p.to);
            if (hit) {
              pushToRep(hit.repId, row);
            } else {
              remainderLeadIds.push(row.id);
            }
          }
        }
        break;
      }

      case 'fixed_quantities': {
        const qtys = input.fixedQuantities ?? {};
        let sum = 0;
        for (const rep of activeReps) {
          const q = Number(qtys[rep.id] ?? 0);
          if (!Number.isInteger(q) || q < 0) {
            errors.push(`Quantity for ${rep.fullName} must be a non-negative whole number.`);
          }
          sum += Math.max(0, q);
        }
        if (sum === 0) {
          errors.push('Enter a positive quantity for at least one representative.');
        } else if (sum > eligible.length) {
          errors.push(`Requested total (${sum}) exceeds eligible leads (${eligible.length}).`);
        }
        if (errors.length === 0) {
          let cursor = 0;
          for (const rep of activeReps) {
            const q = Number(qtys[rep.id] ?? 0);
            for (let i = 0; i < q && cursor < eligible.length; i += 1) {
              pushToRep(rep.id, eligible[cursor]);
              cursor += 1;
            }
          }
          while (cursor < eligible.length) {
            remainderLeadIds.push(eligible[cursor].id);
            cursor += 1;
          }
        }
        break;
      }

      case 'percentage_split': {
        const pcts = input.percentages ?? {};
        let totalPct = 0;
        for (const rep of activeReps) {
          const p = Number(pcts[rep.id] ?? 0);
          if (!Number.isFinite(p) || p < 0 || p > 100) {
            errors.push(`Percentage for ${rep.fullName} must be between 0 and 100.`);
          }
          totalPct += p;
        }
        if (Math.round(totalPct * 100) !== 10000) {
          errors.push(`Percentages must total 100% (currently ${totalPct}%).`);
        }
        if (errors.length === 0) {
          // Deterministic largest-remainder (Hamilton) method
          const exact = activeReps.map((rep, idx) => {
            const raw = (eligible.length * Number(pcts[rep.id] ?? 0)) / 100;
            return { rep, idx, floor: Math.floor(raw), frac: raw - Math.floor(raw) };
          });
          let allocated = exact.reduce((acc, item) => acc + item.floor, 0);
          const leftover = eligible.length - allocated;
          const byFrac = [...exact].sort((a, b) => (b.frac !== a.frac ? b.frac - a.frac : a.idx - b.idx));
          const counts = new Map<string, number>();
          exact.forEach((e) => counts.set(e.rep.id, e.floor));
          for (let i = 0; i < leftover; i += 1) {
            const target = byFrac[i];
            counts.set(target.rep.id, (counts.get(target.rep.id) ?? 0) + 1);
            allocated += 1;
          }
          let cursor = 0;
          for (const rep of activeReps) {
            const take = counts.get(rep.id) ?? 0;
            for (let i = 0; i < take && cursor < eligible.length; i += 1) {
              pushToRep(rep.id, eligible[cursor]);
              cursor += 1;
            }
          }
        }
        break;
      }

      case 'manual_assignment': {
        const map = input.manualMap ?? {};
        const fallbackId = input.remainderRepId;
        if (!fallbackId || !bucketMap.has(fallbackId)) {
          errors.push('Select an explicit remainder recipient for manually unassigned leads.');
        } else {
          for (const row of eligible) {
            const explicitRep = map[row.id];
            if (explicitRep && bucketMap.has(explicitRep)) {
              pushToRep(explicitRep, row);
            } else {
              pushToRep(fallbackId, row);
            }
          }
        }
        break;
      }
    }
  }

  const buckets = Array.from(bucketMap.values());
  const meta = DISTRIBUTION_METHODS.find((m) => m.id === input.method)!;
  const planHash = JSON.stringify({
    m: input.method,
    s: input.scopeLabel,
    b: buckets.map((b) => [b.rep.id, b.sheetName, b.leadIds]),
    r: remainderLeadIds,
  });

  return {
    valid: errors.length === 0,
    validationErrors: errors,
    method: input.method,
    scopeLabel: input.scopeLabel,
    buckets,
    exclusions,
    remainderLeadIds,
    totalEligible: eligible.length,
    planHash,
    isDemoOnly: true,
    liveApiNote: meta.liveContractNote,
  };
}
