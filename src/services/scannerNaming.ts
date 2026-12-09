import type { LeadSheetRecord } from '../types/scanner';

/**
 * Formats an ISO timestamp into MMDD in the CRM business timezone (default America/New_York).
 * Never displays the year or a routine sequence number.
 */
export function formatShortDateMMDD(isoTimestamp: string, timeZone = 'America/New_York'): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    const now = new Date();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    return `${mm}${dd}`;
  }
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const month = parts.find((p) => p.type === 'month')?.value ?? '01';
    const day = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${month}${day}`;
  } catch {
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    return `${mm}${dd}`;
  }
}

/**
 * Extracts the uppercase first alphabetic letter from a rep's first name.
 * Always derived from the actual recipient, never arbitrary split order.
 */
export function getRepFirstInitial(firstName: string): string {
  const match = (firstName || '').trim().match(/[A-Za-z]/);
  return match ? match[0].toUpperCase() : 'X';
}

/**
 * Reserves a unique master lead sheet name: LS-MMDD (e.g. LS-1207).
 * If already reserved (including across years), appends next unused integer starting at 2 (LS-12072).
 */
export function reserveMasterSheetName(
  scanCompletedIso: string,
  existingNames: Iterable<string>,
  timeZone = 'America/New_York'
): { name: string; baseDateKey: string } {
  const taken = new Set(Array.from(existingNames, (n) => n.trim().toUpperCase()));
  const baseDateKey = formatShortDateMMDD(scanCompletedIso, timeZone);
  const base = `LS-${baseDateKey}`;
  if (!taken.has(base)) {
    return { name: base, baseDateKey };
  }
  let suffix = 2;
  while (taken.has(`${base}${suffix}`)) {
    suffix += 1;
  }
  return { name: `${base}${suffix}`, baseDateKey };
}

/**
 * Reserves a unique rep split sheet name: LS-MMDD + uppercase first initial of rep's first name.
 * Example: Ben -> LS-1207B, Eric -> LS-1207E.
 * Collision (shared initial, multiple sheets for same rep, or prior year): appends integer starting at 2 (LS-1207B2).
 * Always uses the original scan date, never the distribution date.
 */
export function reserveRepSplitSheetName(
  originalScanDateIso: string,
  repFirstName: string,
  existingNames: Iterable<string>,
  timeZone = 'America/New_York'
): { name: string; baseDateKey: string } {
  const taken = new Set(Array.from(existingNames, (n) => n.trim().toUpperCase()));
  const baseDateKey = formatShortDateMMDD(originalScanDateIso, timeZone);
  const initial = getRepFirstInitial(repFirstName);
  const base = `LS-${baseDateKey}${initial}`;
  if (!taken.has(base)) {
    return { name: base, baseDateKey };
  }
  let suffix = 2;
  while (taken.has(`${base}${suffix}`)) {
    suffix += 1;
  }
  return { name: `${base}${suffix}`, baseDateKey };
}

/**
 * Validates a manual rename against existing sheet records (case-insensitive uniqueness).
 */
export function validateManualSheetName(
  proposed: string,
  currentSheetId: string,
  sheets: LeadSheetRecord[]
): { ok: boolean; error?: string; normalized?: string } {
  const trimmed = proposed.trim().toUpperCase();
  if (!trimmed) {
    return { ok: false, error: 'Sheet name cannot be empty.' };
  }
  if (!/^LS-[A-Z0-9_-]{2,24}$/.test(trimmed)) {
    return {
      ok: false,
      error: 'Keep the LS- prefix followed by 2-24 letters or digits (no spaces).',
    };
  }
  const conflict = sheets.find(
    (s) => s.id !== currentSheetId && s.name.trim().toUpperCase() === trimmed
  );
  if (conflict) {
    return { ok: false, error: `${trimmed} is already reserved.` };
  }
  return { ok: true, normalized: trimmed };
}
