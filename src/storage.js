import { validateLoan } from './loans.js';
import { validateSalaryReceipts } from './salaries.js';
export const STORAGE_KEY = 'meu-fluxo:v1';
export const emptyState = () => ({ version: 1, incomes: [], bills: [], overrides: {}, loans: [], plans: [], savingsGoals: [], savingsDeposits: [], serasaDebts: [] });
const validAmount = amount => Number.isSafeInteger(amount) && amount > 0;
const validMonth = value => typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
const validDate = value => typeof value === 'string' && validMonth(value.slice(0, 7)) && /^\d{4}-\d{2}-(0[1-9]|[12]\d|3[01])$/.test(value);
function validState(state) {
  if (!state || state.version !== 1 || !Array.isArray(state.incomes) || !Array.isArray(state.bills) || !state.overrides || typeof state.overrides !== 'object' || Array.isArray(state.overrides)) return false;
  const base = item => item && typeof item.id === 'string' && typeof item.title === 'string' && validAmount(item.amount);
  if (!state.incomes.every(i => base(i) && ['salary', 'benefit', 'extra'].includes(i.kind) && (i.recurring ? validMonth(i.startMonth) && Number.isInteger(i.day) && i.day >= 1 && i.day <= 31 : validDate(i.date)))) return false;
  if (!state.bills.every(b => base(b) && validDate(b.startDate) && typeof b.category === 'string' && (!b.recurring || [1, 2, 3, 6, 12].includes(b.interval)) && (b.durationMonths == null || Number.isInteger(b.durationMonths) && b.durationMonths >= 1 && b.durationMonths <= 1200))) return false;
  if ([state.incomes, state.bills].some(items => new Set(items.map(i => i.id)).size !== items.length)) return false;
  if (state.loans !== undefined) {
    if (!Array.isArray(state.loans)) return false;
    try { state.loans.forEach(validateLoan); } catch { return false; }
    if (new Set(state.loans.map(loan => loan.id)).size !== state.loans.length) return false;
  }
  if (state.salaryReceipts !== undefined) {
    try { validateSalaryReceipts(state.salaryReceipts); } catch { return false; }
  }
  if (state.whatsappImports !== undefined && (!Array.isArray(state.whatsappImports) || state.whatsappImports.some(id => typeof id !== 'string' || !id) || new Set(state.whatsappImports).size !== state.whatsappImports.length)) return false;
  if (state.plans !== undefined) {
    if (!Array.isArray(state.plans) || new Set(state.plans.map(item => item?.id)).size !== state.plans.length) return false;
    if (!state.plans.every(item => item && typeof item.id === 'string' && item.id && typeof item.title === 'string' && item.title.trim() && ['purchase', 'task'].includes(item.kind) && ['high', 'medium', 'low'].includes(item.priority) && (item.amount === null || item.amount === undefined || validAmount(item.amount)) && (item.plannedFor === null || item.plannedFor === undefined || validDate(item.plannedFor)) && typeof item.done === 'boolean')) return false;
  }
  if (state.savingsGoals !== undefined || state.savingsDeposits !== undefined) {
    if (!Array.isArray(state.savingsGoals) || !Array.isArray(state.savingsDeposits)) return false;
    if (new Set(state.savingsGoals.map(goal => goal?.id)).size !== state.savingsGoals.length || new Set(state.savingsDeposits.map(deposit => deposit?.id)).size !== state.savingsDeposits.length) return false;
    const goalIds = new Set(state.savingsGoals.map(goal => goal?.id));
    if (!state.savingsGoals.every(goal => goal && typeof goal.id === 'string' && goal.id && typeof goal.title === 'string' && goal.title.trim() && typeof goal.institution === 'string' && goal.institution.trim() && (goal.targetAmount === null || goal.targetAmount === undefined || validAmount(goal.targetAmount)) && (goal.yieldAnnualRate === null || goal.yieldAnnualRate === undefined || typeof goal.yieldAnnualRate === 'number' && Number.isFinite(goal.yieldAnnualRate) && goal.yieldAnnualRate >= 0 && goal.yieldAnnualRate <= 1000))) return false;
    if (!state.savingsDeposits.every(deposit => deposit && typeof deposit.id === 'string' && deposit.id && goalIds.has(deposit.goalId) && validAmount(deposit.amount) && validDate(deposit.date) && (deposit.incomeId === null || deposit.incomeId === undefined || typeof deposit.incomeId === 'string'))) return false;
  }
  if (state.serasaDebts !== undefined) {
    if (!Array.isArray(state.serasaDebts) || new Set(state.serasaDebts.map(debt => debt?.id)).size !== state.serasaDebts.length) return false;
    if (!state.serasaDebts.every(debt => debt && typeof debt.id === 'string' && debt.id && typeof debt.creditor === 'string' && debt.creditor.trim() && validAmount(debt.amount) && ['open', 'negotiating', 'settled'].includes(debt.status) && (debt.dueDate === null || debt.dueDate === undefined || validDate(debt.dueDate)) && (debt.note === null || debt.note === undefined || typeof debt.note === 'string'))) return false;
  }
  return Object.values(state.overrides).every(o => o && typeof o === 'object' && !Array.isArray(o) && (o.amount === undefined || validAmount(o.amount)) && (o.dueDate === undefined || validDate(o.dueDate)) && (o.status === undefined || ['paid', 'pending', 'overdue'].includes(o.status)));
}
// Único ponto de persistência: pode ser substituído por um adaptador de API no futuro.
export const repository = {
  load() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const state = JSON.parse(raw);
    if (!validState(state)) {
      throw new Error('Formato de dados não reconhecido.');
    }
    return state;
  },
  save(state) { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
};
