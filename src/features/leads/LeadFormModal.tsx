import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { useCrm } from '../../app/store';
import { Modal } from '../../components/Modal';
import type { LeadStatus } from '../../types/crm';
import { formatPhoneUS } from '../../utils/formatters';

const STATUS_OPTIONS: LeadStatus[] = [
  'New',
  'Contacted',
  'Underwriting',
  'Approved',
  'Follow-Up',
  'Archived',
];

export function LeadFormModal() {
  const { activeModal, setActiveModal, selectedLead, addLead, updateLead } = useCrm();
  const isEdit = activeModal === 'editLead';
  const isOpen = activeModal === 'addLead' || activeModal === 'editLead';

  const initialValues = useMemo(() => {
    if (isEdit && selectedLead) {
      return {
        company: selectedLead.company,
        dba: selectedLead.dba ?? '',
        ownerFirstName: selectedLead.ownerFirstName,
        ownerLastName: selectedLead.ownerLastName,
        monthlyRevenue: selectedLead.monthlyRevenue === null ? '' : String(selectedLead.monthlyRevenue),
        status: selectedLead.status,
        localTime: selectedLead.localTime,
        mobiles: selectedLead.mobiles.join(', '),
        landlines: selectedLead.landlines.join(', '),
        emails: selectedLead.emails.join(', '),
        bankName: selectedLead.bankName,
        accountNumber: selectedLead.accountNumber,
        industry: selectedLead.industry ?? '',
        founded: selectedLead.founded ?? '',
        applied: selectedLead.applied ?? '',
        ein: selectedLead.ein ?? '',
        ssn: selectedLead.ssn ?? '',
        birthDate: selectedLead.birthDate ?? '',
        address: selectedLead.address ?? '',
        assignedRep: selectedLead.assignedRep,
        salesPitch: selectedLead.salesPitch,
        notes: selectedLead.notes,
      };
    }
    return {
      company: '',
      dba: '',
      ownerFirstName: '',
      ownerLastName: '',
      monthlyRevenue: '',
      status: 'New' as LeadStatus,
      localTime: '',
      mobiles: '',
      landlines: '',
      emails: '',
      bankName: '',
      accountNumber: '',
      industry: '',
      founded: '',
      applied: '',
      ein: '',
      ssn: '',
      birthDate: '',
      address: '',
      assignedRep: '',
      salesPitch: '',
      notes: '',
    };
  }, [isEdit, selectedLead]);

  const [form, setForm] = useState(initialValues);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setForm(initialValues);
      setError('');
    }
  }, [isOpen, initialValues]);

  if (!isOpen) return null;

  const isDirty = JSON.stringify(form) !== JSON.stringify(initialValues);

  const handleField = (key: keyof typeof form, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (error) setError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.company.trim() || !form.ownerFirstName.trim() || !form.ownerLastName.trim()) {
      setError('Company name, owner first name, and owner last name are required.');
      return;
    }

    const revenueText = form.monthlyRevenue.trim().replace(/[$,]/g, '');
    const revNum = revenueText === '' ? null : Number(revenueText);
    if (revNum !== null && (!/^\d+(\.\d+)?$/.test(revenueText) || !Number.isFinite(revNum) || revNum < 0)) {
      setError('Enter a valid non-negative monthly revenue or leave it blank if unknown.');
      return;
    }
    const mobiles = form.mobiles
      .split(',')
      .map((s) => formatPhoneUS(s.trim()) || s.trim())
      .filter(Boolean);
    const landlines = form.landlines
      .split(',')
      .map((s) => formatPhoneUS(s.trim()) || s.trim())
      .filter(Boolean);
    const emails = form.emails
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (isEdit && selectedLead) {
      updateLead(selectedLead.id, {
        company: form.company.trim(),
        dba: form.dba.trim() || undefined,
        ownerFirstName: form.ownerFirstName.trim(),
        ownerLastName: form.ownerLastName.trim(),
        monthlyRevenue: revNum,
        status: form.status,
        localTime: form.localTime.trim() || selectedLead.localTime,
        mobiles,
        landlines,
        emails,
        bankName: form.bankName.trim(),
        accountNumber: form.accountNumber.trim(),
        industry: form.industry.trim() || undefined,
        founded: form.founded.trim() || undefined,
        applied: form.applied.trim() || undefined,
        ein: form.ein.trim() || undefined,
        ssn: form.ssn.trim() || undefined,
        birthDate: form.birthDate.trim() || undefined,
        address: form.address.trim() || undefined,
        assignedRep: form.assignedRep.trim(),
        salesPitch: form.salesPitch.trim(),
        notes: form.notes,
      });
    } else {
      addLead({
        company: form.company.trim(),
        dba: form.dba.trim() || undefined,
        ownerFirstName: form.ownerFirstName.trim(),
        ownerLastName: form.ownerLastName.trim(),
        monthlyRevenue: revNum,
        status: form.status,
        localTime: form.localTime.trim(),
        mobiles,
        landlines,
        emails,
        bankName: form.bankName.trim(),
        accountNumber: form.accountNumber.trim(),
        statements: [],
        industry: form.industry.trim() || undefined,
        founded: form.founded.trim() || undefined,
        applied: form.applied.trim() || undefined,
        ein: form.ein.trim() || undefined,
        ssn: form.ssn.trim() || undefined,
        birthDate: form.birthDate.trim() || undefined,
        address: form.address.trim() || undefined,
        assignedRep: form.assignedRep.trim(),
        lastContact: 'Just added',
        nextFollowUp: '',
        salesPitch: form.salesPitch.trim(),
        notes: form.notes,
      });
    }

    setActiveModal(null);
  };

  type FieldKey = keyof typeof form;
  const SECTIONS: Array<{ title: string; fields: Array<{ key: FieldKey; label: string; placeholder?: string; mono?: boolean; wide?: boolean; required?: boolean; select?: boolean; area?: boolean }> }> = [
    {
      title: 'Business',
      fields: [
        { key: 'company', label: 'Company', placeholder: 'Apex Freight Logistics LLC', required: true, wide: true },
        { key: 'dba', label: 'DBA', placeholder: 'Optional' },
        { key: 'industry', label: 'Industry' },
        { key: 'founded', label: 'Founded', placeholder: 'Mar 2018' },
        { key: 'ein', label: 'EIN', placeholder: '46-8192045', mono: true },
        { key: 'monthlyRevenue', label: 'Monthly revenue', placeholder: '$', mono: true },
        { key: 'status', label: 'Status', select: true },
        { key: 'address', label: 'Address', wide: true },
      ],
    },
    {
      title: 'Owner',
      fields: [
        { key: 'ownerFirstName', label: 'First name', placeholder: 'Marcus', required: true },
        { key: 'ownerLastName', label: 'Last name', placeholder: 'Bennett', required: true },
        { key: 'ssn', label: 'SSN', placeholder: '900-14-4821', mono: true },
        { key: 'birthDate', label: 'Birth Date', placeholder: '07/14/1981', mono: true },
      ],
    },
    {
      title: 'Contacts',
      fields: [
        { key: 'mobiles', label: 'Mobile numbers', placeholder: '(312) 555-0148, (312) 555-0192', mono: true },
        { key: 'landlines', label: 'Landlines', placeholder: '(312) 555-0110', mono: true },
        { key: 'emails', label: 'Emails', placeholder: 'owner@company.example', wide: true },
      ],
    },
    {
      title: 'Bank',
      fields: [
        { key: 'bankName', label: 'Bank name', placeholder: 'Chase' },
        { key: 'accountNumber', label: 'Account number', placeholder: '482910447218', mono: true },
      ],
    },
  ];

  return (
    <Modal
      open={isOpen}
      title={isEdit ? 'Edit lead' : 'Add lead'}
      subtitle={isEdit ? `Update profile details for ${selectedLead?.company ?? 'this lead'}` : 'Create a new commercial finance lead locally'}
      widthClass="max-w-[760px]"
      hasUnsavedChanges={isDirty}
      onClose={() => setActiveModal(null)}
      footer={
        <>
          <span className="foot-note">Separate multiple phones or emails with commas.</span>
          <span className="flex-1" />
          <button type="button" className="btn btn-ghost" onClick={() => setActiveModal(null)}>Cancel</button>
          <button type="submit" form="lead-form-modal" className="btn btn-primary">{isEdit ? 'Save changes' : 'Create lead'}</button>
        </>
      }
    >
      <form id="lead-form-modal" onSubmit={handleSubmit} className="lead-form" noValidate>
        {error && (
          <div className="callout" data-tone="danger" role="alert">
            <AlertCircle />
            <div>{error}</div>
          </div>
        )}
        {SECTIONS.map((section) => (
          <fieldset key={section.title} className="form-section">
            <legend className="section-label">{section.title}</legend>
            <div className="form-grid">
              {section.fields.map((f) => (
                <label key={f.key} className={`field ${f.wide ? 'col-span-2' : ''}`}>
                  <span className="field-label">{f.label}{f.required && <span className="req" aria-hidden="true"> *</span>}</span>
                  {f.select ? (
                    <select className="select" value={form[f.key]} onChange={(e) => handleField(f.key, e.target.value)}>
                      {STATUS_OPTIONS.map((st) => <option key={st} value={st}>{st}</option>)}
                    </select>
                  ) : (
                    <input
                      className={`input ${f.mono ? 'num' : ''}`}
                      value={form[f.key]}
                      onChange={(e) => handleField(f.key, e.target.value)}
                      placeholder={f.placeholder}
                      required={f.required}
                      aria-invalid={Boolean(error && f.required && !String(form[f.key]).trim()) || undefined}
                    />
                  )}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </form>
    </Modal>
  );
}
