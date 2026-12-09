import type { ScannerColumnDef, ScannerColumnKey, ScannerResultRow, StagedDocument } from '../types/scanner';

export function csvEscape(value: string): string {
  // Treat spreadsheet formula-looking strings as literal text. Negative currency values are numeric.
  if (/^[\s\u0000-\u001f]*[=+@-]/.test(value) && !/^-?\$?\d[\d,]*(?:\.\d+)?$/.test(value)) value = "'" + value;
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function maskSensitiveValue(value: string, kind: 'ein' | 'account'): string {
  const clean = (value || '').trim();
  if (!clean) return '';
  if (kind === 'ein') {
    const digits = clean.replace(/\D/g, '');
    if (digits.length < 4) return '••-•••••••';
    return `••-•••${digits.slice(-4)}`;
  }
  const digits = clean.replace(/\D/g, '');
  if (digits.length < 4) return '••••';
  return `••••${digits.slice(-4)}`;
}

export function formatCurrencyOrBlank(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '';
  const neg = value < 0;
  const formatted = Math.abs(value).toLocaleString('en-US', {
    maximumFractionDigits: 0,
  });
  return neg ? `-$${formatted}` : `$${formatted}`;
}

export function getCellExportValue(
  row: ScannerResultRow,
  key: ScannerColumnKey,
  maskSensitive: boolean
): string {
  switch (key) {
    case 'company':
      return row.company;
    case 'dba':
      return row.dba;
    case 'ownerName':
      return row.ownerName;
    case 'approvalAmount':
      return formatCurrencyOrBlank(row.approvalAmount);
    case 'appRevenue':
      return formatCurrencyOrBlank(row.appRevenue);
    case 'statements':
      return row.statements
        .map((s) => `${s.month}: ${formatCurrencyOrBlank(s.deposits)} dep / ${formatCurrencyOrBlank(s.endingBalance)} end`)
        .join('; ');
    case 'phones':
      return row.phones.join('; ');
    case 'emails':
      return row.emails.join('; ');
    case 'birthDate':
      return row.birthDate;
    case 'appDate':
      return row.appDate;
    case 'businessAddress':
      return row.businessAddress;
    case 'applicationAddress':
      return row.applicationAddress;
    case 'ein':
      return maskSensitive ? maskSensitiveValue(row.ein, 'ein') : row.ein;
    case 'bankAccount':
      return maskSensitive ? maskSensitiveValue(row.bankAccount, 'account') : row.bankAccount;
    case 'mcaDeductions': {
      if (row.mcaEntries.length === 0) return '';
      return row.mcaEntries
        .map(
          (m) =>
            `${m.funderName} (${m.cadence} ${formatCurrencyOrBlank(m.deductionAmount)}, ${m.status})`
        )
        .join('; ');
    }
    case 'dailyCashflow':
      return formatCurrencyOrBlank(row.dailyCashflow);
    case 'leadNumber':
      return String(row.leadNumber);
    case 'status':
      return row.status;
    case 'assignedRepName':
      return row.assignedRepName ?? '';
  }
}

export function buildResultsCsv(
  rows: ScannerResultRow[],
  columns: ScannerColumnDef[],
  maskSensitive: boolean
): string {
  const header = columns.map((c) => csvEscape(c.label)).join(',');
  const lines = rows.map((row) =>
    columns.map((c) => csvEscape(getCellExportValue(row, c.key, maskSensitive))).join(',')
  );
  // UTF-8 BOM for clean Excel compatibility
  return `\uFEFF${[header, ...lines].join('\r\n')}`;
}

export function buildAuditCsv(files: StagedDocument[]): string {
  const header = ['Document', 'Company', 'Type', 'Text/OCR Status', 'Pages', 'Extraction Status', 'Details']
    .map(csvEscape)
    .join(',');
  const lines = files.map((f) =>
    [
      f.name,
      f.extractedCompany ?? '',
      f.docType,
      f.textStatus,
      f.pageCount === null ? '' : String(f.pageCount),
      f.status,
      f.error ?? f.ocrReason ?? f.detailsNote ?? '',
    ]
      .map(csvEscape)
      .join(',')
  );
  return `\uFEFF${[header, ...lines].join('\r\n')}`;
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadCsvFile(content: string, filename: string) {
  triggerBlobDownload(new Blob([content], { type: 'text/csv;charset=utf-8;' }), filename);
}

// Minimal zero-dependency RFC-1951 Store ZIP builder (CRC32 + local headers + central directory + EOCD)
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function buildStoreZip(entries: Array<{ name: string; content: string }>): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes = encoder.encode(entry.content);
    const crc = crc32(dataBytes);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // Store
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);

    localParts.push(local, dataBytes);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, eocd] as BlobPart[], {
    type: 'application/zip',
  });
}

export function downloadRepPackageZip(opts: {
  rows: ScannerResultRow[];
  columns: ScannerColumnDef[];
  sheetName: string;
  scopeLabel: string;
  maskSensitive: boolean;
}) {
  const safeSheet = (opts.sheetName || 'LS-EXPORT').replace(/[^A-Za-z0-9_-]/g, '');
  const csvName = `${safeSheet}-results.csv`;
  const csvContent = buildResultsCsv(opts.rows, opts.columns, opts.maskSensitive);

  const manifest = JSON.stringify(
    {
      packageType: 'iPhoneLink-Rep-Package',
      sheetName: safeSheet,
      exportedAt: new Date().toISOString(),
      scope: opts.scopeLabel,
      recordCount: opts.rows.length,
      includedFiles: [csvName, 'manifest.json', 'README.txt'],
      originalsIncluded: false,
      sensitiveFieldsMasked: opts.maskSensitive,
      notice:
        'This manifest lists only files physically included in this ZIP. Original PDF/image attachments are not bundled unless exported from a live authorized document server.',
    },
    null,
    2
  );

  const readme = [
    `CRM - Rep Package (${safeSheet})`,
    `==========================================`,
    `Exported: ${new Date().toISOString()}`,
    `Scope: ${opts.scopeLabel}`,
    `Records: ${opts.rows.length}`,
    `Sensitive Fields Masked: ${opts.maskSensitive ? 'Yes' : 'No'}`,
    ``,
    `Included Files:`,
    `  1. ${csvName} - Authorized visible results table (UTF-8 CSV for Excel).`,
    `  2. manifest.json - Package metadata and file list.`,
    `  3. README.txt - This disclosure file.`,
    ``,
    `Important:`,
    `Original source PDFs and images are NOT embedded in this client-side package.`,
    `The presence of manifest.json does not imply original documents are attached.`,
  ].join('\r\n');

  const zipBlob = buildStoreZip([
    { name: csvName, content: csvContent },
    { name: 'manifest.json', content: manifest },
    { name: 'README.txt', content: readme },
  ]);

  triggerBlobDownload(zipBlob, `${safeSheet}-Rep-Package.zip`);
}
