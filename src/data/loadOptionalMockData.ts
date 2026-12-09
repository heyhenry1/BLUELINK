import type { MockDataset } from '../types/crm';

const EMPTY_DATASET: MockDataset = {
  mailboxes: [],
  leads: [],
  threads: [],
  emailThreads: [],
  emailDrafts: [],
  notifications: [],
};

// Physically decoupled optional loader: deleting src/data/mockData.js will never break
// compilation, imports, navigation, or runtime rendering.
const optionalModules = import.meta.glob<{ createMockDataset?: () => MockDataset }>(
  './mockData.{js,ts}',
  { eager: true }
);

export function loadOptionalMockData(): MockDataset {
  const entries = Object.values(optionalModules);
  for (const mod of entries) {
    if (mod && typeof mod.createMockDataset === 'function') {
      try {
        const data = mod.createMockDataset();
        if (data && Array.isArray(data.leads)) {
          return {
            mailboxes: Array.isArray(data.mailboxes) ? data.mailboxes : [],
            leads: data.leads,
            threads: Array.isArray(data.threads) ? data.threads : [],
            emailThreads: Array.isArray(data.emailThreads) ? data.emailThreads : [],
            emailDrafts: Array.isArray(data.emailDrafts) ? data.emailDrafts : [],
            notifications: Array.isArray(data.notifications) ? data.notifications : [],
          };
        }
      } catch {
        return EMPTY_DATASET;
      }
    }
  }
  return EMPTY_DATASET;
}
