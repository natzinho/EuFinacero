import { incomeOccurrences, shiftMonth, occurrenceKey, validateMonthRange } from './domain.js';
import { validLoanDate } from './loans.js';

export function validateSalaryReceipts(receipts) {
  if (!receipts || typeof receipts !== 'object' || Array.isArray(receipts)) throw new Error('Histórico de salários inválido.');
  for (const [key, receipt] of Object.entries(receipts)) {
    if (!receipt || typeof receipt.incomeId !== 'string' || !receipt.incomeId || !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(receipt.month) || key !== occurrenceKey(receipt.incomeId, receipt.month) || typeof receipt.title !== 'string' || !receipt.title.trim() || receipt.title.length > 80 || !Number.isSafeInteger(receipt.amount) || receipt.amount < 0 || receipt.amount > 99999999999 || !Number.isSafeInteger(receipt.expectedAmount) || receipt.expectedAmount <= 0 || !validLoanDate(receipt.date) || (receipt.demo !== undefined && typeof receipt.demo !== 'boolean')) throw new Error('Registro de salário inválido.');
  }
}

export function salarySummary(state, month) {
  const receipts = Object.values(state.salaryReceipts || {}).filter(item => item.month === month);
  const planned = incomeOccurrences(state, month).filter(item => item.kind === 'salary');
  const items = planned.map(item => {
    const receipt = receipts.find(receipt => receipt.incomeId === item.id);
    return { id: item.id, title: receipt?.title ?? item.title, expectedAmount: receipt?.expectedAmount ?? item.amount, expectedDate: item.date, demo: item.demo, receipt };
  });
  for (const receipt of receipts) if (!items.some(item => item.id === receipt.incomeId)) items.push({ id: receipt.incomeId, title: receipt.title, expectedAmount: receipt.expectedAmount, demo: receipt.demo, receipt, archived: true });
  const expected = items.reduce((sum, item) => sum + item.expectedAmount, 0);
  const received = receipts.reduce((sum, item) => sum + item.amount, 0);
  const unconfirmed = items.filter(item => !item.receipt);
  return { month, items, expected, received, confirmedCount: receipts.length, unconfirmedCount: unconfirmed.length, unconfirmedAmount: unconfirmed.reduce((sum, item) => sum + item.expectedAmount, 0) };
}

export function salaryPeriod(state, from, to) {
  const distance = validateMonthRange(from, to);
  const timeline = Array.from({ length: distance + 1 }, (_, index) => salarySummary(state, shiftMonth(from, index)));
  return { timeline, received: timeline.reduce((sum, item) => sum + item.received, 0), expected: timeline.reduce((sum, item) => sum + item.expected, 0) };
}
export const salaryTimeline = (state, month) => salaryPeriod(state, shiftMonth(month, -11), month).timeline;

export function recordSalaryReceipt(state, month, incomeId, amount, date, today) {
  const item = salarySummary(state, month).items.find(item => item.id === incomeId);
  if (!item) throw new Error('Salário não encontrado nesta competência.');
  if (!validLoanDate(date) || date > today) throw new Error('Informe uma data de recebimento válida, até hoje.');
  const receipt = { incomeId, month, title: item.title, expectedAmount: item.expectedAmount, amount, date, demo: Boolean(item.demo) };
  validateSalaryReceipts({ [occurrenceKey(incomeId, month)]: receipt });
  state.salaryReceipts ||= {};
  state.salaryReceipts[occurrenceKey(incomeId, month)] = receipt;
}
