import type { ScannerMockDataset } from '../types/scanner';

const EMPTY_SCANNER_DATASET: ScannerMockDataset = {
  reps: [],
  jobs: [],
  results: [],
  sheets: [],
  learnedCorrections: [],
};

// Physically decoupled optional loader: deleting src/data/scannerMockData.js never breaks
// compilation, layouts, navigation, or runtime rendering. Never regenerates fake data.
const optionalScannerModules = import.meta.glob<{
  createScannerMockDataset?: () => ScannerMockDataset;
}>('./scannerMockData.{js,ts}', { eager: true });

export function loadOptionalScannerMockData(): ScannerMockDataset {
  for (const mod of Object.values(optionalScannerModules)) {
    if (mod && typeof mod.createScannerMockDataset === 'function') {
      try {
        const data = mod.createScannerMockDataset();
        if (data && Array.isArray(data.results)) {
          return {
            reps: Array.isArray(data.reps) ? data.reps : [],
            jobs: Array.isArray(data.jobs) ? data.jobs : [],
            results: data.results,
            sheets: Array.isArray(data.sheets) ? data.sheets : [],
            learnedCorrections: Array.isArray(data.learnedCorrections)
              ? data.learnedCorrections
              : [],
          };
        }
      } catch {
        return EMPTY_SCANNER_DATASET;
      }
    }
  }
  return EMPTY_SCANNER_DATASET;
}
