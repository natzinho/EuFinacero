import { loanBillOccurrences } from './loans.js';
// Valores monetários são inteiros em centavos; datas são civis locais (AAAA-MM-DD).
export const money = value => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value / 100);
export const localDate = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export const monthOf = date => date.slice(0, 7);
export function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const date = new Date(y, m - 1 + delta, 1);
  return monthOf(localDate(date));
}
export function dateInMonth(month, day) {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${String(Math.min(day, new Date(y, m, 0).getDate())).padStart(2, '0')}`;
}
export const monthDistance = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
export const occurrenceKey = (id, month) => `${id}:${month}`;
// Congela os dados financeiros da competência ao registrar/desmarcar um pagamento.
export const billSnapshot = (bill, status = bill.status) => ({
  title: bill.title, amount: bill.amount, dueDate: bill.dueDate, category: bill.category,
  incomeId: bill.incomeId, note: bill.note || '', status
});
export function incomeOccurrences(state, month) {
  return state.incomes.filter(i => i.recurring ? month >= i.startMonth : monthOf(i.date) === month)
    .map(i => ({ ...i, date: i.recurring ? dateInMonth(month, i.day) : i.date, cash: i.kind !== 'benefit' || i.cashable }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}
export function billOccurrences(state, month, today = localDate()) {
  return state.bills.filter(b => {
    const diff = monthDistance(monthOf(b.startDate), month);
    // Ao encurtar uma série, mantém pagamentos já registrados, mas não novas cobranças fora do prazo.
    if (b.recurring && (diff < 0 || b.durationMonths && diff >= b.durationMonths)) return state.overrides[occurrenceKey(b.id, month)]?.status === 'paid';
    // Mantém competências já ajustadas/pagas mesmo ao editar a frequência da série.
    if (state.overrides[occurrenceKey(b.id, month)]) return true;
    return b.recurring ? diff >= 0 && diff % b.interval === 0 : diff === 0;
  }).flatMap(b => {
    const key = occurrenceKey(b.id, month);
    const override = state.overrides[key] || {};
    if (override.deleted) return [];
    const item = { ...b, dueDate: dateInMonth(month, b.dueDay || Number(b.startDate.slice(8))), ...override, key, month };
    item.status = item.status === 'paid' ? 'paid' : item.dueDate < today ? 'overdue' : item.status === 'overdue' ? 'overdue' : 'pending';
    return [item];
  }).concat(loanBillOccurrences(state, month, today)).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title));
}
export function dashboard(state, month, today = localDate()) {
  const incomes = incomeOccurrences(state, month);
  const bills = billOccurrences(state, month, today);
  const sum = arr => arr.reduce((total, item) => total + item.amount, 0);
  const cashIncomes = incomes.filter(i => i.cash);
  const groups = cashIncomes.map(i => {
    const linked = bills.filter(b => b.incomeId === i.id);
    return { income: i, bills: linked, total: sum(linked), balance: i.amount - sum(linked) };
  });
  const unassigned = bills.filter(b => !cashIncomes.some(i => i.id === b.incomeId));
  const received = sum(cashIncomes), total = sum(bills), paid = sum(bills.filter(b => b.status === 'paid'));
  return { incomes, bills, groups, unassigned, received, total, paid, pending: total - paid, balance: received - total,
    benefits: incomes.filter(i => i.kind === 'benefit'), benefitTotal: sum(incomes.filter(i => i.kind === 'benefit' && !i.cash)) };
}
export function validateMonthRange(from, to) {
  const valid = value => /^\d{4}-(0[1-9]|1[0-2])$/.test(value) && Number(value.slice(0, 4)) >= 1000;
  if (!valid(from) || !valid(to)) throw new Error('Informe os meses inicial e final.');
  const distance = monthDistance(from, to);
  if (distance < 0) throw new Error('O mês final deve ser igual ou posterior ao inicial.');
  if (distance >= 1200) throw new Error('Selecione um período de até 1200 meses.');
  return distance;
}
export function setBillPeriod(state, id, from, to) {
  validateMonthRange(from, to || from);
  const b = state.bills.find(b => b.id === id && b.recurring);
  if (!b) throw new Error('Conta recorrente não encontrada.');
  b.dueDay = b.dueDay || Number(b.startDate.slice(8));
  b.startDate = dateInMonth(from, b.dueDay);
  b.durationMonths = to ? monthDistance(from, to) + 1 : null;
}
export function billRangePreview(state, id, from, to, mode = 'remove', includePaid = false) {
  const distance = validateMonthRange(from, to);
  const b = state.bills.find(b => b.id === id && b.recurring);
  if (!b) throw new Error('Conta recorrente não encontrada.');
  const items = [];
  for (let n = 0; n <= distance; n++) {
    const m = shiftMonth(from, n), key = occurrenceKey(id, m);
    if (mode === 'restore') {
      if (state.overrides[key]?.deleted) items.push({ key, amount: state.overrides[key].amount || b.amount });
    } else {
      const occurrence = billOccurrences(state, m).find(item => item.id === id);
      if (occurrence && (includePaid || occurrence.status !== 'paid')) items.push(occurrence);
    }
  }
  return items;
}
export function changeBillRange(state, id, from, to, mode = 'remove', includePaid = false) {
  const items = billRangePreview(state, id, from, to, mode, includePaid);
  for (const item of items) {
    if (mode === 'restore') {
      delete state.overrides[item.key].deleted;
      if (!Object.keys(state.overrides[item.key]).length) delete state.overrides[item.key];
    } else state.overrides[item.key] = { ...state.overrides[item.key], ...billSnapshot(item), deleted: true };
  }
  return items.length;
}
export function removeBillSeries(state, id) {
  state.bills = state.bills.filter(b => b.id !== id);
  Object.keys(state.overrides).filter(key => key.startsWith(id + ':')).forEach(key => delete state.overrides[key]);
}
export function demoState(month = monthOf(localDate())) {
  const state = {
    version: 1,
    incomes: [
      { id: 'demo-i1', title: 'Adiantamento', amount: 220000, day: 5, startMonth: month, recurring: true, kind: 'salary', demo: true },
      { id: 'demo-i2', title: 'Salário', amount: 310000, day: 20, startMonth: month, recurring: true, kind: 'salary', demo: true },
      { id: 'demo-i3', title: 'Vale-alimentação', amount: 75000, day: 5, startMonth: month, recurring: true, kind: 'benefit', cashable: false, demo: true },
      { id: 'demo-i4', title: 'Projeto freelance', amount: 60000, date: dateInMonth(month, 28), recurring: false, kind: 'extra', demo: true }
    ],
    bills: [
      { id: 'demo-b1', title: 'Aluguel', amount: 135000, startDate: dateInMonth(month, 10), incomeId: 'demo-i1', category: 'Moradia', recurring: true, interval: 1, variable: false, demo: true },
      { id: 'demo-b2', title: 'Internet', amount: 11990, startDate: dateInMonth(month, 12), incomeId: 'demo-i1', category: 'Casa e serviços', recurring: true, interval: 1, variable: false, demo: true },
      { id: 'demo-b3', title: 'Energia elétrica', amount: 18500, startDate: dateInMonth(month, 15), incomeId: 'demo-i1', category: 'Casa e serviços', recurring: true, interval: 1, variable: true, demo: true },
      { id: 'demo-b4', title: 'Cartão de crédito', amount: 145000, startDate: dateInMonth(month, 25), incomeId: 'demo-i2', category: 'Cartão e dívidas', recurring: true, interval: 1, variable: true, demo: true },
      { id: 'demo-b5', title: 'Curso de inglês', amount: 32000, startDate: dateInMonth(month, 22), incomeId: 'demo-i2', category: 'Educação', recurring: true, interval: 1, variable: false, demo: true },
      { id: 'demo-b6', title: 'Consulta odontológica', amount: 25000, startDate: dateInMonth(month, 29), incomeId: 'demo-i4', category: 'Saúde', recurring: false, interval: 1, demo: true }
    ],
    overrides: {}
  };
  state.bills.slice(0, 2).forEach(b => { state.overrides[occurrenceKey(b.id, month)] = billSnapshot({ ...b, dueDate: b.startDate }, 'paid'); });
  return state;
}
