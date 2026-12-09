import { useRememberedScroll } from "../../components/useRememberedScroll";
import React, { useMemo, useRef, useState } from 'react';
import { ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, Mail, MessageCircle, MessageSquare, Pencil, Phone, Plus } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCrm } from '../../app/store';
import type { ActivityType, LeadStatus } from '../../types/crm';
import { copyTextToClipboard, formatCurrency, getOwnerFullName } from '../../utils/formatters';
import { Popover, MenuList, Tabs } from '../../ui';

const LEAD_STATUSES: LeadStatus[] = ['New', 'Contacted', 'Underwriting', 'Approved', 'Follow-Up', 'Archived'];
const STATUS_TONE: Record<string, string> = { New: 'info', Contacted: 'info', Underwriting: 'warning', Approved: 'success', 'Follow-Up': 'warning', Archived: 'neutral' };
type ActivityFilter = 'all' | 'call' | 'message' | 'email';

export function CompanyProfilePanel({ focusAction }: { focusAction?: React.ReactNode } = {}) {
  const { leads, selectedLead, navigateLead, populateDialer, openOrStartMessageThread, openComposeDraft, setActiveModal, updateLeadStatus, showToast, settings } = useCrm();
  const profileScroll = useRememberedScroll(`lead-profile:${selectedLead?.id ?? "none"}`);
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('all');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [statusOpen, setStatusOpen] = useState(false);
  const statusRef = useRef<HTMLButtonElement>(null);

  const currentIdx = useMemo(() => (selectedLead ? leads.findIndex(l => l.id === selectedLead.id) : -1), [leads, selectedLead]);

  const copy = async (key: string, label: string, value: string) => {
    if (await copyTextToClipboard(value)) {
      setCopiedKey(key); showToast(`Copied ${label}`);
      window.setTimeout(() => setCopiedKey(p => (p === key ? null : p)), 1500);
    }
  };

  if (!selectedLead) {
    return (
      <div className="empty h-full">
        {focusAction}<strong>No lead selected</strong>
        Choose a company from the list or add a new lead to see its profile.
        <button type="button" className="btn btn-primary mt-3" onClick={() => setActiveModal('addLead')}><Plus />Add lead</button>
      </div>
    );
  }

  const lead = selectedLead;
  const owner = getOwnerFullName(lead.ownerFirstName, lead.ownerLastName);
  const info: Array<{ label: string; value?: string; num?: boolean }> = [
    { label: 'Company', value: lead.company }, { label: 'DBA', value: lead.dba }, { label: 'Owner', value: owner },
    { label: 'Industry', value: lead.industry }, { label: 'Founded', value: lead.founded, num: true }, { label: 'Applied', value: lead.applied, num: true },
    { label: 'EIN', value: lead.ein, num: true }, { label: 'SSN', value: lead.ssn, num: true }, { label: 'Birth Date', value: lead.birthDate, num: true }, { label: 'Address', value: lead.address },
    { label: 'Assigned rep', value: lead.assignedRep }, { label: 'Last contact', value: lead.lastContact, num: true }, { label: 'Next follow-up', value: lead.nextFollowUp, num: true },
  ].filter(r => !!r.value);
  const activities = lead.activities.filter(a => activityFilter === 'all' || a.type === (activityFilter as ActivityType));
  const copyable = (key: string, label: string, value: string, children: React.ReactNode, className = '') => (
    <span className={`copyable ${className}`} title="Double-click to copy" onDoubleClick={() => copy(key, label, value)}>
      {copiedKey === key ? <span className="text-[var(--emerald-600)] font-medium">Copied</span> : children}
    </span>
  );

  return (
    <div className="flex h-full flex-col">
      <header className="profile-hero">
        <div className="profile-title-row">
          <h1 className="profile-name">{lead.company}</h1>
          <div className="profile-hero-tools">{focusAction}
          <button type="button" className="profile-edit-btn" aria-label="Edit lead" title="Edit lead" onClick={() => setActiveModal('editLead')}>
            <Pencil />
          </button>
          <span className="profile-hero-sep" aria-hidden="true" />
          <div className="stepper">
            <button type="button" className="icon-btn icon-btn-sm" onClick={() => navigateLead(-1)} disabled={leads.length <= 1} aria-label="Previous lead" title="Previous lead"><ChevronLeft /></button>
            <span className="num">{currentIdx + 1}<em>/</em>{leads.length}</span>
            <button type="button" className="icon-btn icon-btn-sm" onClick={() => navigateLead(1)} disabled={leads.length <= 1} aria-label="Next lead" title="Next lead"><ChevronRight /></button>
          </div>
          </div>
        </div>
        <div className="profile-sub-row">
          <div className="profile-sub">
            <span className="truncate">{owner}</span>
            {lead.localTime && <><i aria-hidden="true" /><span className="num shrink-0">{lead.localTime} local</span></>}
          </div>
          <button ref={statusRef} type="button" className="status-trigger" aria-haspopup="menu" aria-expanded={statusOpen} onClick={() => setStatusOpen(o => !o)}>
            <span className="status" data-tone={STATUS_TONE[lead.status] ?? 'neutral'}>{lead.status}</span><ChevronDown />
          </button>
          <Popover open={statusOpen} onClose={() => setStatusOpen(false)} anchor={statusRef} align="end" className="menu" style={{ width: 220 }} label="Lead status">
            <div className="menu-label">Lead status</div>
            <MenuList onDone={() => setStatusOpen(false)} items={LEAD_STATUSES.map(s => ({ label: s, checked: lead.status === s, onSelect: () => updateLeadStatus(lead.id, s) }))} />
          </Popover>
        </div>
      </header>

      <div ref={profileScroll} className="scroll flex-1">
        <AnimatePresence mode="wait">
          <motion.div key={lead.id} initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -3 }} transition={{ duration: 0.16 * settings.animationSpeed / 100, ease: [0.22, 1, 0.36, 1] }} className="profile-body">
            {/* Contacts */}
            <section aria-label="Contacts" className="profile-section">
              <div className="contact-lanes">
                <ContactLane label="Mobile" icon={<Phone />} count={lead.mobiles.length}>
                  {lead.mobiles.map((p, i) => (
                    <div key={`${p}-${i}`} className="contact-line">
                      {copyable(`mob-${i}`, 'mobile number', p, <span className="num">{p}</span>)}
                      <span className="contact-acts">
                        <button type="button" data-tone="call" onClick={() => populateDialer(p, true)} aria-label={`Call ${p}`} title="Call"><Phone /></button>
                        <button type="button" data-tone="sms" onClick={() => openOrStartMessageThread(lead.id, owner, p, 'sms')} aria-label={`Send SMS to ${p}`} title="SMS"><MessageSquare /></button>
                        <button type="button" data-tone="wa" onClick={() => openOrStartMessageThread(lead.id, owner, p, 'whatsapp')} aria-label={`Send WhatsApp to ${p}`} title="WhatsApp"><MessageCircle /></button>
                      </span>
                    </div>
                  ))}
                </ContactLane>
                <ContactLane label="Landline" icon={<Phone />} count={lead.landlines.length}>
                  {lead.landlines.map((p, i) => (
                    <div key={`${p}-${i}`} className="contact-line">
                      {copyable(`land-${i}`, 'landline number', p, <span className="num">{p}</span>)}
                      <span className="contact-acts"><button type="button" data-tone="call" onClick={() => populateDialer(p, true)} aria-label={`Call ${p}`} title="Call"><Phone /></button></span>
                    </div>
                  ))}
                </ContactLane>
                <ContactLane label="Email" icon={<Mail />} count={lead.emails.length} action={lead.emails.length > 0 && (
                  <button type="button" className="icon-btn icon-btn-sm" aria-label="Email all contacts for this lead" title="Email all contacts for this lead" onClick={() => openComposeDraft({ leadId: lead.id, to: lead.emails, subject: `${lead.company} Funding Review`, windowState: 'floating', sendAllConfirmationRequired: lead.emails.length > 1 })}><Mail /></button>
                )}>
                  {lead.emails.map((e, i) => (
                    <div key={`${e}-${i}`} className="contact-line">
                      {copyable(`em-${i}`, 'email', e, <span className="truncate">{e}</span>, 'min-w-0')}
                      <span className="contact-acts"><button type="button" data-tone="mail" onClick={() => openComposeDraft({ leadId: lead.id, to: [e], subject: `${lead.company} Funding Update`, windowState: 'floating' })} aria-label={`Email ${e}`} title="Email"><Mail /></button></span>
                    </div>
                  ))}
                </ContactLane>
              </div>
              {!!lead.unclassifiedPhones?.length && (
                <div className="unclassified">
                  <span className="label">Unclassified numbers</span>
                  {lead.unclassifiedPhones.map((p, i) => <button key={i} type="button" className="num" title={`Call ${p}`} onClick={() => populateDialer(p)}>{p}</button>)}
                </div>
              )}
            </section>

            {/* Bank and statements */}
            <section aria-label="Bank and statements" className="profile-section">
              <div className="ledger">
                <header className="ledger-head">
                  <div className="ledger-id">
                    <span className="ledger-bank">{lead.bankName ? lead.bankName.toUpperCase() : 'Bank statements'}</span>
                    {lead.accountNumber && copyable('acct', 'account number', lead.accountNumber, <span className="num">#{lead.accountNumber}</span>, 'ledger-acct')}
                  </div>
                  <button type="button" className="ledger-link" onClick={() => setActiveModal('financials')}>Financials<ArrowUpRight /></button>
                </header>
                {lead.statements.length === 0 ? (
                  lead.scannerStatements?.length ? (
                    <div className="ledger-extracted">
                      <p>Extracted statement figures. Opening balances not verified.</p>
                      {lead.scannerStatements.map((st, i) => (
                        <div key={i}><strong>{st.month}</strong>
                          {st.deposits != null && <span>Deposits <b className="num">{formatCurrency(st.deposits)}</b></span>}
                          {st.withdrawals != null && <span>Withdrawals <b className="num">{formatCurrency(st.withdrawals)}</b></span>}
                          {st.endingBalance != null && <span>Balance <b className="num">{formatCurrency(st.endingBalance)}</b></span>}
                        </div>
                      ))}
                    </div>
                  ) : <p className="empty-inline px-[22px] py-5 border-t border-[var(--line)]">No bank statements available.</p>
                ) : (
                  <div className="ledger-table">
                    <div className="ledger-row ledger-cols"><span>Statement</span><span className="text-right">Deposits</span><span className="text-right">Ending balance</span></div>
                    {[...lead.statements].sort((a, b) => Number(Boolean(a.isMtd)) - Number(Boolean(b.isMtd))).map(st => {
                      const tone = st.endingBalance < 0 ? 'neg' : st.endingBalance > 10000 ? 'pos' : '';
                      return (
                        <div key={st.id} className="ledger-row" data-mtd={st.isMtd}>
                          <span className="flex items-baseline gap-2"><span className="font-medium text-[var(--ink-1)]">{st.month}</span>{st.isMtd && st.asOfDate && <span className="num text-[var(--ink-3)]">as of {st.asOfDate}</span>}</span>
                          <span className="num text-right">{formatCurrency(st.deposits)}</span>
                          <span className="num text-right font-medium" data-tone={tone}>{formatCurrency(st.endingBalance)}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* Company information */}
            <section aria-label="Company information" className="profile-section">
              <h3 className="profile-h">Company information</h3>
              <dl className="info-grid">
                {info.map(r => (
                  <div key={r.label} onDoubleClick={() => copy(`info-${r.label}`, r.label, r.value!)} title="Double-click to copy">
                    <dt>{r.label}</dt>
                    <dd className={r.num ? 'num' : ''} data-copied={copiedKey === `info-${r.label}`}>{copiedKey === `info-${r.label}` ? 'Copied' : r.value}</dd>
                  </div>
                ))}
              </dl>
            </section>

            {/* Sales pitch */}
            {lead.salesPitch && (
              <section aria-label="Sales pitch" className="profile-section">
                <h3 className="profile-h">Sales pitch</h3>
                <blockquote className="pitch">{lead.salesPitch}</blockquote>
              </section>
            )}

            {/* Activity */}
            <section aria-label="Activity" className="profile-section activity">
              <div className="activity-head">
                <h3 className="profile-h">Activity</h3>
                <Tabs label="Filter activity" value={activityFilter} onChange={id => setActivityFilter(id as ActivityFilter)} items={[{ id: 'all', label: 'All' }, { id: 'call', label: 'Calls' }, { id: 'message', label: 'Messages' }, { id: 'email', label: 'Email' }]} />
              </div>
              {activities.length === 0 ? <p className="empty-inline py-3">No activity recorded for this filter.</p> : (
                <ol className="timeline">
                  {activities.map(a => (
                    <li key={a.id} data-type={a.type}>
                      <div className="flex items-baseline justify-between gap-4"><span className="text-[var(--ink-1)]">{a.summary}</span><span className="num shrink-0 text-[var(--ink-3)]">{a.timestamp}</span></div>
                      {a.detail && <p>{a.detail}</p>}
                    </li>
                  ))}
                </ol>
              )}
            </section>

          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

function ContactLane({ label, icon, count, action, children }: { label: string; icon?: React.ReactNode; count: number; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="contact-lane">
      <div className="contact-lane-head"><span className="contact-lane-label">{icon}<span>{label}</span></span><span className="contact-count-actions">{count > 0 && <span className="num">{count}</span>}{action}</span></div>
      {count === 0 ? <span className="empty-inline">None listed</span> : children}
    </div>
  );
}
