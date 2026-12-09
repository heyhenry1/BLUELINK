import React from 'react';
import { useCrm } from '../../app/store';
import { Modal } from '../../components/Modal';
import { computeFinancialSummary, formatCurrency } from '../../utils/formatters';

export function FinancialsModal() {
  const { activeModal, setActiveModal, selectedLead } = useCrm();

  if (activeModal !== 'financials' || !selectedLead) return null;

  const summary = computeFinancialSummary(selectedLead.statements, selectedLead.monthlyRevenue ?? 0);
  const tone = (v: number) => (v < 0 ? 'negative' : v > 10000 ? 'positive' : undefined);
  const maxDeposit = Math.max(1, ...selectedLead.statements.map((s) => s.deposits));

  return (
    <Modal
      open
      title={`${selectedLead.company} financials`}
      subtitle={[selectedLead.bankName, selectedLead.accountNumber ? `account ${selectedLead.accountNumber}` : ''].filter(Boolean).join(', ') || undefined}
      widthClass="max-w-[820px]"
      onClose={() => setActiveModal(null)}
      footer={<button type="button" className="btn btn-primary" onClick={() => setActiveModal(null)}>Done</button>}
    >
      {selectedLead.statements.length === 0 ? (
        <div className="empty">
          <strong>No bank statements yet</strong>
          {selectedLead.monthlyRevenue != null && <span className="num">Reported monthly revenue {formatCurrency(selectedLead.monthlyRevenue)}</span>}
          <span>No statement-based estimate has been calculated.</span>
        </div>
      ) : (
        <div className="fin-layout">
          <div className="fin-hero">
            <div className="fin-lead">
              <span className="figure-label">Potential approval</span>
              <span className="display-num fin-approval">{formatCurrency(summary.potentialApproval)}</span>
              <span className="muted text-ui-small num">From {summary.completedMonthsCount} completed {summary.completedMonthsCount === 1 ? 'month' : 'months'}</span>
            </div>
            <dl className="fin-figures">
              <div><dt>Monthly revenue</dt><dd className="num">{formatCurrency(summary.monthlyRevenueEstimate)}</dd></div>
              <div><dt>Average deposits</dt><dd className="num">{formatCurrency(summary.averageDeposits)}</dd></div>
              <div><dt>Average withdrawals</dt><dd className="num">{formatCurrency(summary.averageWithdrawals)}</dd></div>
              <div><dt>Average ending balance</dt><dd className="num" data-tone={tone(summary.averageEndingBalance)}>{formatCurrency(summary.averageEndingBalance)}</dd></div>
            </dl>
          </div>

          <div className="ledger-wrap">
            <table className="ledger fin-ledger">
              <thead>
                <tr>
                  <th>Month</th>
                  <th className="text-right">Opening</th>
                  <th className="text-right">Deposits</th>
                  <th className="text-right">Withdrawals</th>
                  <th className="text-right">Ending balance</th>
                </tr>
              </thead>
              <tbody>
                {selectedLead.statements.map((st) => (
                  <tr key={st.id} data-mtd={st.isMtd || undefined}>
                    <td>
                      <span className="strong">{st.month}</span>
                      {st.isMtd && st.asOfDate && <span className="num muted ml-2">as of {st.asOfDate}</span>}
                    </td>
                    <td className="num text-right muted">{formatCurrency(st.openingBalance)}</td>
                    <td className="num text-right">
                      <span className="fin-bar" aria-hidden="true"><span style={{ width: `${(st.deposits / maxDeposit) * 100}%` }} /></span>
                      {formatCurrency(st.deposits)}
                    </td>
                    <td className="num text-right muted">{formatCurrency(st.withdrawals)}</td>
                    <td className="num text-right strong" data-tone={tone(st.endingBalance)}>{formatCurrency(st.endingBalance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Modal>
  );
}
