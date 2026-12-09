import type { CampaignMockDataset } from '../types/campaign';

const EMPTY_CAMPAIGN_DATASET: CampaignMockDataset = {
  reps: [],
  campaigns: [],
  records: [],
  audienceLeads: [],
  templates: [],
  presets: [],
};

// Physically decoupled optional loader: deleting src/data/campaignMockData.js never breaks
// compilation, layouts, navigation, or runtime rendering. Never generates substitute data.
const optionalCampaignModules = import.meta.glob<{
  createCampaignMockDataset?: () => CampaignMockDataset;
}>('./campaignMockData.{js,ts}', { eager: true });

export function loadOptionalCampaignMockData(): CampaignMockDataset {
  for (const mod of Object.values(optionalCampaignModules)) {
    if (mod && typeof mod.createCampaignMockDataset === 'function') {
      try {
        const data = mod.createCampaignMockDataset();
        if (data && Array.isArray(data.records)) {
          return {
            reps: Array.isArray(data.reps) ? data.reps : [],
            campaigns: Array.isArray(data.campaigns) ? data.campaigns : [],
            records: data.records,
            audienceLeads: Array.isArray(data.audienceLeads) ? data.audienceLeads : [],
            templates: Array.isArray(data.templates) ? data.templates : [],
            presets: Array.isArray(data.presets) ? data.presets : [],
          };
        }
      } catch {
        return EMPTY_CAMPAIGN_DATASET;
      }
    }
  }
  return EMPTY_CAMPAIGN_DATASET;
}
