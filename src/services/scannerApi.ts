import type { ScannerDocType, StagedDocument } from '../types/scanner';

export const ACCEPTED_EXTENSIONS = ['.pdf', '.png', '.jpg', '.jpeg', '.tif', '.tiff', '.zip'] as const;
export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB per file
export const DEFAULT_REGULAR_PAGE_LIMIT = 40;
export const DEFAULT_OCR_PAGE_LIMIT = 20;
export const MAX_PAGE_LIMIT = 150;

export interface ScannerBackendStatus {
  online: boolean;
  isOfflineHtml: boolean;
  reason: string;
}

export function detectScannerBackendStatus(): ScannerBackendStatus {
  const isOfflineHtml =
    typeof window !== 'undefined' && window.location.protocol === 'file:';
  return {
    online: false,
    isOfflineHtml,
    reason: 'Scanner backend service is not connected.',
  };
}

export function inferDocType(fileName: string): ScannerDocType {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.zip')) return 'zip_archive';
  if (/app|iso|application|merchant/i.test(lower)) return 'iso_application';
  if (/stmt|statement|bank|chase|bofa|wells|td|pnc|citibank|mercury/i.test(lower)) {
    return 'bank_statement';
  }
  return 'unknown';
}

export function buildFileFingerprint(file: File): string {
  return `${file.name.toLowerCase()}::${file.size}::${file.lastModified}`;
}

export interface StagedIntakeOutcome {
  accepted: StagedDocument[];
  rejected: Array<{ name: string; reason: string }>;
  duplicates: string[];
}

export function validateAndStageLocalFiles(
  fileList: FileList | File[],
  existingFingerprints: Set<string>
): StagedIntakeOutcome {
  const accepted: StagedDocument[] = [];
  const rejected: Array<{ name: string; reason: string }> = [];
  const duplicates: string[] = [];

  const files = Array.from(fileList);
  for (const file of files) {
    const ext = `.${(file.name.split('.').pop() || '').toLowerCase()}`;
    if (!ACCEPTED_EXTENSIONS.includes(ext as (typeof ACCEPTED_EXTENSIONS)[number])) {
      rejected.push({
        name: file.name,
        reason: `Unsupported file type (${ext}). Supported: PDF, PNG, JPG, TIFF, ZIP.`,
      });
      continue;
    }
    if (file.size === 0) {
      rejected.push({ name: file.name, reason: 'File is empty (0 bytes) or unreadable.' });
      continue;
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      rejected.push({
        name: file.name,
        reason: `Exceeds 25 MB file limit (${(file.size / (1024 * 1024)).toFixed(1)} MB).`,
      });
      continue;
    }

    const fp = buildFileFingerprint(file);
    if (existingFingerprints.has(fp)) {
      duplicates.push(file.name);
      continue;
    }
    existingFingerprints.add(fp);

    const docType = inferDocType(file.name);
    const canPreviewInline =
      ext === '.pdf' || ext === '.png' || ext === '.jpg' || ext === '.jpeg';

    const objectUrl = canPreviewInline ? URL.createObjectURL(file) : undefined;
    accepted.push({
      id: `doc-local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: file.name,
      sizeBytes: file.size,
      mimeType: file.type || (ext === '.pdf' ? 'application/pdf' : ext === '.png' ? 'image/png' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'application/octet-stream'),
      docType,
      pageCount: null,
      status: 'staged',
      ocrRecommended: false,
      fingerprint: fp,
      objectUrl,
      originalAvailable: canPreviewInline,
      textStatus: 'pending',
      detailsNote: ext === '.zip' ? 'ZIP archive staged.' : 'Staged for scan.',
    });
  }

  return { accepted, rejected, duplicates };
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
