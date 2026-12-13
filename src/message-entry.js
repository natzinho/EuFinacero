import { monthOf, occurrenceKey } from './domain.js';
import { parseLoanDate } from './loans.js';
import { recordSalaryReceipt } from './salaries.js';

export const messageExamples = ['conta; Luz; 180,50; 15/11/2026', 'salario; 2500,00; 05/11/2026'];

function parseAmount(text) {
  const raw = text.replace(/^R\$\s*/i, '').trim();
  if (!/^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?$/.test(raw)) throw new Error('Use valor em reais, por exemplo 180,50 ou 2.500,00.');
  const amount = Math.round(Number(raw.replaceAll('.', '').replace(',', '.')) * 100);
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 99999999999) throw new Error('O valor deve ser maior que zero e de até R$ 999.999.999,99.');
  return amount;
}

export function parseEntryMessage(text) {
  if (typeof text !== 'string' || text.length > 2000) throw new Error('Envie uma mensagem de texto de até 2000 caracteres.');
  const parts = text.split(';').map(part => part.trim());
  const kind = parts[0].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (kind === 'salario' && parts.length === 3) parts.splice(1, 0, 'Salário');
  if (!['conta', 'salario'].includes(kind) || parts.length !== 4) throw new Error('Use: conta; descrição; valor; DD/MM/AAAA ou salario; valor; DD/MM/AAAA.');
  const title = parts[1];
  if (!title || title.length > 80) throw new Error('Informe uma descrição de 1 a 80 caracteres.');
  const amount = parseAmount(parts[2]);
  const date = parseLoanDate(parts[3]);
  if (!date) throw new Error('Informe uma data válida em DD/MM/AAAA.');
  return { kind: kind === 'conta' ? 'bill' : 'salary', title, amount, date };
}

export function importEntryMessage(state, message, today, existingSalaryId = '') {
  if (!message || typeof message.id !== 'string' || !message.id) throw new Error('Mensagem sem identificação.');
  if (state.whatsappImports?.includes(message.id)) return false;
  const draft = parseEntryMessage(message.text);
  if (draft.kind === 'salary' && draft.date > today) throw new Error('Salário recebido não pode ter data futura.');
  if (draft.kind === 'bill') {
    state.bills.push({ id: crypto.randomUUID(), title: draft.title, amount: draft.amount, startDate: draft.date, category: 'Outros', incomeId: '', recurring: false, interval: 1 });
  } else {
    const id = existingSalaryId || crypto.randomUUID();
    if (existingSalaryId && state.salaryReceipts?.[occurrenceKey(id, monthOf(draft.date))]) throw new Error('Este salário já tem recebimento confirmado. Revise-o na aba Salários.');
    if (!existingSalaryId) state.incomes.push({ id, title: draft.title, amount: draft.amount, kind: 'salary', recurring: false, date: draft.date });
    recordSalaryReceipt(state, monthOf(draft.date), id, draft.amount, draft.date, today);
  }
  state.whatsappImports ||= [];
  state.whatsappImports.push(message.id);
  return true;
}
