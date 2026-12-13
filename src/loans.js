export const loanTypes = { worker: 'Crédito do trabalhador', fgts: 'Empréstimo FGTS', normal: 'Empréstimo pessoal' };

export const loanInterval = loan => loan.installmentInterval ?? (loan.kind === 'fgts' ? 12 : 1);
export const automaticLoan = loan => loan.kind === 'worker' || loan.kind === 'fgts';
export const loanInstallmentAmount = (loan, index) => loan.payments?.[index + 1]?.amount ?? (loan.kind === 'fgts' && loan.installmentAmounts ? loan.installmentAmounts[index] : loan.installmentAmount);
export const formatLoanDate = value => validLoanDate(value) ? `${value.slice(8)}/${value.slice(5, 7)}/${value.slice(0, 4)}` : '';
export function parseLoanDate(value) {
  const text = String(value || '').trim();
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text) || /^(\d{2})(\d{2})(\d{4})$/.exec(text);
  const date = match ? `${match[3]}-${match[2]}-${match[1]}` : text;
  return validLoanDate(date) ? date : '';
}

function installmentDate(first, offset) {
  const [year, month, day] = first.split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1 + offset, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return `${String(target.getUTCFullYear()).padStart(4, '0')}-${String(target.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(day, last)).padStart(2, '0')}`;
}

export function loanSchedule(loan, today) {
  return Array.from({ length: loan.installmentCount }, (_, index) => {
    const number = index + 1;
    const payment = loan.payments?.[number];
    const dueDate = payment?.dueDate || installmentDate(loan.firstInstallmentDate, index * loanInterval(loan));
    const autoPaid = automaticLoan(loan) && dueDate < today;
    const paid = payment ? payment.paid : number <= (loan.initialPaidCount || 0) || autoPaid;
    return { number, dueDate, amount: loanInstallmentAmount(loan, index), paid, automatic: paid && !payment && autoPaid && number > (loan.initialPaidCount || 0), status: paid ? 'paid' : dueDate < today ? 'overdue' : 'pending' };
  });
}

export function loanProgress(loan, today) {
  const schedule = loanSchedule(loan, today);
  const paid = schedule.filter(item => item.paid);
  const unpaid = schedule.filter(item => !item.paid);
  return { schedule, paidCount: paid.length, remainingCount: unpaid.length, remaining: unpaid.reduce((sum, item) => sum + item.amount, 0), paid: paid.reduce((sum, item) => sum + item.amount, 0), nextDate: unpaid[0]?.dueDate || null };
}

export function setLoanPayment(state, id, number, paid, today) {
  const loan = (state.loans || []).find(item => item.id === id);
  const installment = loan && loanSchedule(loan, today).find(item => item.number === number);
  if (!installment) throw new Error('Parcela não encontrada.');
  loan.payments ||= {};
  loan.payments[number] = { paid, amount: installment.amount, dueDate: installment.dueDate };
}

// Parcelas pessoais são projeções do contrato; não se criam contas duplicadas no armazenamento.
export function loanBillOccurrences(state, month, today) {
  return (state.loans || []).filter(loan => loan.kind === 'normal').flatMap(loan => loanSchedule(loan, today)
    .filter(item => item.dueDate.slice(0, 7) === month)
    .map(item => ({ id: `loan:${loan.id}:${item.number}`, loanId: loan.id, installmentNumber: item.number, title: `${loan.institution} · parcela ${item.number}/${loan.installmentCount}`, amount: item.amount, dueDate: item.dueDate, category: 'Empréstimo pessoal', status: item.status, incomeId: loan.incomeId || '', note: 'Parcela vinculada ao cadastro de empréstimos.', recurring: false })));
}

export function validLoanDate(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function loanTotals(loan) {
  const total = loan.kind === 'fgts' ? Array.from({ length: loan.installmentCount }, (_, index) => loanInstallmentAmount(loan, index)).reduce((sum, amount) => sum + amount, 0) : loan.installmentAmount * loan.installmentCount;
  return { total, difference: total - loan.principal };
}

export function validateLoan(loan) {
  if (!loan || typeof loan.id !== 'string' || !loan.id || typeof loan.institution !== 'string' || !loan.institution.trim() || loan.institution.length > 80) throw new Error('Informe a instituição (até 80 caracteres).');
  if (!Object.hasOwn(loanTypes, loan.kind)) throw new Error('Selecione o tipo de empréstimo.');
  for (const amount of [loan.principal, ...(loan.kind === 'fgts' && loan.installmentAmounts !== undefined ? [] : [loan.installmentAmount])]) {
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 99999999999) throw new Error('Informe valores maiores que zero e de até R$ 999.999.999,99.');
  }
  if (!Number.isInteger(loan.installmentCount) || loan.installmentCount < 1 || loan.installmentCount > 1200) throw new Error('Informe uma quantidade inteira de 1 a 1200 parcelas.');
  if (loan.installmentAmounts !== undefined && (!Array.isArray(loan.installmentAmounts) || loan.installmentAmounts.length !== loan.installmentCount || !Array.from(loan.installmentAmounts).every(amount => Number.isSafeInteger(amount) && amount > 0 && amount <= 99999999999))) throw new Error('Informe um valor maior que zero e de até R$ 999.999.999,99 para cada parcela do FGTS.');
  if (![loan.contractedDate, loan.firstInstallmentDate].every(validLoanDate) || loan.nextInstallmentDate !== undefined && !validLoanDate(loan.nextInstallmentDate)) throw new Error('Informe datas válidas para a contratação e as parcelas.');
  if (loan.firstInstallmentDate < loan.contractedDate) throw new Error('A primeira parcela deve ser igual ou posterior à contratação.');
  if (loan.nextInstallmentDate < loan.firstInstallmentDate) throw new Error('A próxima parcela deve ser igual ou posterior à primeira parcela.');
  if (loan.interestRate !== null && (!Number.isFinite(loan.interestRate) || loan.interestRate < 0 || loan.interestRate > 1000)) throw new Error('Informe juros entre 0 e 1000% ou deixe o campo vazio.');
  if (!['monthly', 'yearly'].includes(loan.interestPeriod)) throw new Error('Selecione o período da taxa de juros.');
  if (![1, 12].includes(loanInterval(loan))) throw new Error('Selecione uma frequência mensal ou anual.');
  if (loan.initialPaidCount !== undefined && (!Number.isInteger(loan.initialPaidCount) || loan.initialPaidCount < 0 || loan.initialPaidCount > loan.installmentCount)) throw new Error('As parcelas já pagas devem estar entre zero e a quantidade total.');
  if (!validLoanDate(installmentDate(loan.firstInstallmentDate, (loan.installmentCount - 1) * loanInterval(loan)))) throw new Error('A última parcela deve ocorrer até o ano 9999.');
  if (loan.payments !== undefined) {
    if (!loan.payments || typeof loan.payments !== 'object' || Array.isArray(loan.payments)) throw new Error('Histórico de parcelas inválido.');
    for (const [number, payment] of Object.entries(loan.payments)) {
      if (!/^[1-9]\d*$/.test(number) || Number(number) > loan.installmentCount || !payment || typeof payment.paid !== 'boolean' || !Number.isSafeInteger(payment.amount) || payment.amount <= 0 || !validLoanDate(payment.dueDate)) throw new Error('Histórico de parcelas inválido. Preserve as parcelas registradas ao editar o contrato.');
    }
  }
  return loan;
}
