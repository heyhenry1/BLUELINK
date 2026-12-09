import type { StatementMonth } from '../types/crm';

export function formatPhoneUS(raw: string): string {
  const allDigits = raw.replace(/\D/g, '');
  if (allDigits.length > 10 && !(allDigits.length === 11 && allDigits.startsWith('1'))) return raw.trim();
  const digits = allDigits.length === 11 ? allDigits.slice(1) : allDigits;
  const prefix = allDigits.length === 11 ? '+1 ' : ''; 
  if (digits.length === 0) return '';
  if (digits.length <= 3) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `${prefix}(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

export function formatCurrency(value: number, showNegativeSign = true): string {
  const isNeg = value < 0;
  const abs = Math.abs(Math.round(value));
  const formatted = `$${abs.toLocaleString('en-US')}`;
  return isNeg && showNegativeSign ? `-${formatted}` : formatted;
}

export function formatTimer(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatCurrentTimeShort(): string {
  const now = new Date();
  let hours = now.getHours();
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const suffix = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  if (hours === 0) hours = 12;
  return `${hours}:${minutes}${suffix}`;
}

export function getOwnerFullName(firstName: string, lastName: string): string {
  return `${firstName.trim()} ${lastName.trim()}`.trim();
}

export interface FinancialSummary {
  completedMonthsCount: number;
  averageDeposits: number;
  averageWithdrawals: number;
  averageEndingBalance: number;
  monthlyRevenueEstimate: number;
  potentialApproval: number;
  totalDeposits: number;
  totalWithdrawals: number;
}

export function computeFinancialSummary(
  statements: StatementMonth[],
  monthlyRevenue: number
): FinancialSummary {
  const completed = statements.filter((s) => !s.isMtd);
  const pool = completed.length > 0 ? completed : statements;

  if (pool.length === 0) {
    return {
      completedMonthsCount: 0,
      averageDeposits: 0,
      averageWithdrawals: 0,
      averageEndingBalance: 0,
      monthlyRevenueEstimate: monthlyRevenue,
      potentialApproval: Math.round(monthlyRevenue * 0.85),
      totalDeposits: 0,
      totalWithdrawals: 0,
    };
  }

  const totalDeposits = pool.reduce((sum, s) => sum + s.deposits, 0);
  const totalWithdrawals = pool.reduce((sum, s) => sum + s.withdrawals, 0);
  const totalEnding = pool.reduce((sum, s) => sum + s.endingBalance, 0);

  const averageDeposits = Math.round(totalDeposits / pool.length);
  const averageWithdrawals = Math.round(totalWithdrawals / pool.length);
  const averageEndingBalance = Math.round(totalEnding / pool.length);
  const monthlyRevenueEstimate = averageDeposits > 0 ? averageDeposits : monthlyRevenue;

  // Conservative commercial finance potential approval estimate grounded in completed statements
  const positiveBalanceBoost = averageEndingBalance > 10000 ? 1.1 : averageEndingBalance < 0 ? 0.6 : 0.9;
  const potentialApproval = Math.max(
    0,
    Math.round((monthlyRevenueEstimate * positiveBalanceBoost) / 500) * 500
  );

  return {
    completedMonthsCount: completed.length,
    averageDeposits,
    averageWithdrawals,
    averageEndingBalance,
    monthlyRevenueEstimate,
    potentialApproval,
    totalDeposits,
    totalWithdrawals,
  };
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}
