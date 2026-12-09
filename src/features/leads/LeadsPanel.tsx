import { useRememberedScroll } from "../../components/useRememberedScroll";
import React, { useMemo, useState } from 'react';
import { ArrowDownUp, Plus, Search, Table2, X } from 'lucide-react';
import { useCrm } from '../../app/store';
import type { LeadStatus } from '../../types/crm';
import { LeadSheetsModal } from './LeadSheetsModal';
import { formatCurrency, getOwnerFullName } from '../../utils/formatters';
import { Menu } from '../../ui';

type SortOption = 'recent' | 'revenueDesc' | 'revenueAsc' | 'companyAsc';
const SORTS: Array<{ id: SortOption; label: string }> = [
  { id: 'recent', label: 'Recent activity' },
  { id: 'revenueDesc', label: 'Revenue, high to low' },
  { id: 'revenueAsc', label: 'Revenue, low to high' },
  { id: 'companyAsc', label: 'Company, A to Z' },
];
const STATUS_FILTERS: Array<'All' | LeadStatus> = ['All', 'New', 'Contacted', 'Underwriting', 'Approved', 'Follow-Up', 'Archived'];

export function LeadsPanel({ focusAction }: { focusAction?: React.ReactNode } = {}) {
  const { leads, selectedLead, selectLead, setActiveModal, settings, updateSettings } = useCrm();
  const listScroll = useRememberedScroll("leads-list");
  const [sheetsOpen, setSheetsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'All' | LeadStatus>('All');
  const sortBy = settings.defaultLeadSort;
  const setSortBy = (value: SortOption) => updateSettings({defaultLeadSort:value});

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = leads.filter(lead => {
      if (statusFilter !== 'All' && lead.status !== statusFilter) return false;
      if (!q) return true;
      const owner = getOwnerFullName(lead.ownerFirstName, lead.ownerLastName).toLowerCase();
      return lead.company.toLowerCase().includes(q) || owner.includes(q) || (lead.dba?.toLowerCase().includes(q) ?? false)
        || lead.mobiles.some(p => p.includes(q)) || lead.landlines.some(p => p.includes(q))
        || lead.unclassifiedPhones?.some(p => p.includes(q)) || lead.emails.some(e => e.toLowerCase().includes(q));
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'revenueDesc' || sortBy === 'revenueAsc') {
        if (a.monthlyRevenue == null) return b.monthlyRevenue == null ? 0 : 1;
        if (b.monthlyRevenue == null) return -1;
        return (a.monthlyRevenue - b.monthlyRevenue) * (sortBy === 'revenueAsc' ? 1 : -1);
      }
      if (sortBy === 'companyAsc') return a.company.localeCompare(b.company);
      return b.sortTimestamp - a.sortTimestamp;
    });
  }, [leads, query, statusFilter, sortBy]);

  const filtering = statusFilter !== 'All' || sortBy !== 'recent';

  return (
    <div className="flex h-full flex-col">
      {sheetsOpen && <LeadSheetsModal onClose={() => setSheetsOpen(false)} />}
      <header className="rail-head">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h2 className="sheet-title">Leads</h2>
          <span className="sheet-meta num">{filtered.length === leads.length ? leads.length : `${filtered.length} of ${leads.length}`}</span>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" className="icon-btn" aria-label="Search leads" title="Search leads" aria-expanded={searchOpen} onClick={() => { setSearchOpen(open => !open); if (searchOpen) setQuery(''); }}><Search /></button>
          <Menu label="Sort and filter leads" width={250} icon={<span className="relative"><ArrowDownUp />{filtering && <span className="dot-flag" />}</span>} items={[
            { section: 'Sort' },
            ...SORTS.map(s => ({ label: s.label, checked: sortBy === s.id, onSelect: () => setSortBy(s.id) })),
            'separator', { section: 'Status' },
            ...STATUS_FILTERS.map(s => ({ label: s === 'All' ? 'All statuses' : s, checked: statusFilter === s, onSelect: () => setStatusFilter(s) })),
            ...(filtering ? ['separator' as const, { label: 'Reset sort and filter', onSelect: () => { setStatusFilter('All'); setSortBy('recent'); } }] : []),
          ]} />
          <button type="button" className="icon-btn" title="Lead sheets" aria-label="Lead sheets: import, export and distribute" onClick={() => setSheetsOpen(true)}><Table2 /></button>
          {focusAction}
          <button type="button" className="add-btn" title="Add lead" aria-label="Add lead" onClick={() => setActiveModal('addLead')}><Plus /></button>
        </div>
      </header>
      {(searchOpen || statusFilter !== 'All') && <div className="px-3.5 py-2.5 border-b border-[var(--line-soft)]">
        {searchOpen && <label className="search">
          <Search />
          <input autoFocus onKeyDown={e => { if (e.key === 'Escape') { setQuery(''); setSearchOpen(false); } }} value={query} onChange={e => setQuery(e.target.value)} placeholder="Search company, owner, phone or email" aria-label="Search leads" />
          {query && <button type="button" className="icon-btn icon-btn-sm absolute right-1" aria-label="Clear lead search" onClick={() => setQuery('')}><X /></button>}
        </label>}
        {statusFilter !== 'All' && (
          <div className="mt-2 flex items-center gap-2 text-ui-small text-[var(--ink-3)]">
            Showing <span className="font-medium text-[var(--ink-1)]">{statusFilter}</span>
            <button type="button" className="link" onClick={() => setStatusFilter('All')}>Clear</button>
          </div>
        )}
      </div>}
      <div ref={listScroll} className="scroll flex-1">
        {filtered.length === 0 ? (
          <div className="empty h-full"><strong>{leads.length === 0 ? 'No leads yet' : 'No matching leads'}</strong>{leads.length === 0 ? 'Add a lead or import a sheet to begin.' : 'Adjust your search or status filter.'}</div>
        ) : filtered.map(lead => {
          const selected = selectedLead?.id === lead.id;
          return (
            <button key={lead.id} type="button" className="lead-row" data-selected={selected} onClick={() => selectLead(lead.id)} aria-current={selected || undefined}>
              <span className="lead-row-line">
                <span className="lead-row-company">{lead.company}</span>
                {lead.monthlyRevenue != null && <span className="lead-row-revenue num">{formatCurrency(lead.monthlyRevenue)}</span>}
              </span>
              <span className="lead-row-line lead-row-sub">
                <span className="truncate">{getOwnerFullName(lead.ownerFirstName, lead.ownerLastName)}</span>
                <span className="num shrink-0">{lead.lastActivityTime}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
