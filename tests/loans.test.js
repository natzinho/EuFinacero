import test from 'node:test';
import assert from 'node:assert/strict';
import { loanTotals, validateLoan, loanSchedule, loanProgress, loanBillOccurrences, setLoanPayment, parseLoanDate, formatLoanDate } from '../src/loans.js';
import { dashboard } from '../src/domain.js';
import { emptyState, repository, STORAGE_KEY } from '../src/storage.js';

const fixture = () => ({ id: 'loan-1', institution: 'Banco exemplo', kind: 'worker', contractedDate: '2026-01-10', firstInstallmentDate: '2026-02-28', nextInstallmentDate: '2026-03-31', principal: 100000, installmentAmount: 10001, installmentCount: 12, interestRate: 1.75, interestPeriod: 'monthly' });

test('total das parcelas mantém centavos e não reaplica a taxa contratada', () => {
  const loan = fixture();
  assert.deepEqual(loanTotals(loan), { total: 120012, difference: 20012 });
  loan.interestRate = 10;
  assert.equal(loanTotals(loan).total, 120012);
  loan.principal = 150000;
  assert.equal(loanTotals(loan).difference, -29988);
});

test('valida tipos, juros opcionais e datas fora do padrão mensal', () => {
  for (const kind of ['worker', 'fgts', 'normal']) assert.doesNotThrow(() => validateLoan({ ...fixture(), kind, interestRate: null, nextInstallmentDate: '2027-02-28' }));
  assert.doesNotThrow(() => validateLoan({ ...fixture(), interestRate: 0 }));
  for (const patch of [{ institution: ' ' }, { kind: 'outro' }, { installmentCount: 1.5 }, { installmentCount: 0 }, { installmentCount: 1201 }, { principal: 0 }, { installmentAmount: NaN }, { interestRate: -1 }, { interestRate: Infinity }, { interestPeriod: 'daily' }, { contractedDate: '2026-02-30' }, { firstInstallmentDate: '2026-01-01' }, { nextInstallmentDate: '2026-02-01' }]) assert.throws(() => validateLoan({ ...fixture(), ...patch }));
});

test('preserva cadastros antigos e persiste empréstimos com validação', () => {
  const items = new Map();
  globalThis.localStorage = { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
  try {
    const old = { version: 1, incomes: [], bills: [], overrides: {} };
    repository.save(old);
    assert.deepEqual(repository.load(), old);
    const state = { ...emptyState(), loans: [fixture()] };
    repository.save(state);
    assert.deepEqual(repository.load(), state);
    const fgts = { ...fixture(), kind: 'fgts', installmentCount: 3, installmentAmounts: [50001, 30002, 10003] };
    delete fgts.installmentAmount;
    repository.save({ ...state, loans: [fgts] });
    const restored = repository.load().loans[0];
    assert.deepEqual(restored.installmentAmounts, [50001, 30002, 10003]);
    assert.equal(loanProgress(restored, '2026-03-01').remaining, 40005);
    for (const loans of [null, [null], [fixture(), fixture()], [{ ...fixture(), installmentCount: -1 }]]) {
      const raw = JSON.stringify({ ...state, loans });
      items.set(STORAGE_KEY, raw);
      assert.throws(() => repository.load());
      assert.equal(items.get(STORAGE_KEY), raw);
    }
  } finally { delete globalThis.localStorage; }
});

test('datas aceitam formato brasileiro, oito dígitos e rejeitam digitação parcial e dias inexistentes', () => {
  assert.equal(parseLoanDate('28022026'), '2026-02-28');
  assert.equal(parseLoanDate('28/02/2026'), '2026-02-28');
  assert.equal(formatLoanDate('2026-02-28'), '28/02/2026');
  for (const text of ['28/02/20', '31/02/2026', '29022026', '32/01/2026', '']) assert.equal(parseLoanDate(text), '');
  assert.equal(parseLoanDate('29022028'), '2028-02-29');
});

test('cronograma mensal ajusta fim de mês sem perder dia 31 e termina na última parcela', () => {
  const loan = { ...fixture(), kind: 'normal', firstInstallmentDate: '2028-01-31', installmentCount: 3 };
  assert.deepEqual(loanSchedule(loan, '2028-02-01').map(item => item.dueDate), ['2028-01-31', '2028-02-29', '2028-03-31']);
  const state = { ...emptyState(), loans: [loan] };
  assert.equal(loanBillOccurrences(state, '2028-01', '2028-01-01').length, 1);
  assert.equal(loanBillOccurrences(state, '2028-04', '2028-04-01').length, 0);
});

test('baixa automática recupera meses sem abrir o app, sem antecipar parcelas do dia', () => {
  const loan = { ...fixture(), firstInstallmentDate: '2026-01-31', installmentCount: 4 };
  const progress = loanProgress(loan, '2026-03-31');
  assert.equal(progress.paidCount, 2);
  assert.equal(progress.remaining, 20002);
  assert.equal(progress.nextDate, '2026-03-31');
  assert.equal(loanProgress(loan, '2026-04-01').paidCount, 3);
  assert.equal(loanProgress(loan, '2027-01-01').remaining, 0);
  assert.equal(loanProgress(loan, '2027-01-01').nextDate, null);
});

test('FGTS anual e frequência mensal configurável não presumem desconto em meses intermediários', () => {
  const loan = { ...fixture(), kind: 'fgts', firstInstallmentDate: '2024-02-29', installmentCount: 4 };
  assert.deepEqual(loanSchedule(loan, '2026-03-01').map(item => item.dueDate), ['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28']);
  assert.equal(loanProgress(loan, '2025-01-01').paidCount, 1);
  assert.equal(loanProgress({ ...loan, installmentInterval: 1 }, '2025-01-01').paidCount, 4);
});

test('correção manual de baixa automática persiste e tem prioridade em reaberturas', () => {
  const state = { ...emptyState(), loans: [{ ...fixture(), installmentCount: 3 }] };
  setLoanPayment(state, 'loan-1', 1, false, '2027-01-01');
  let loan = JSON.parse(JSON.stringify(state)).loans[0];
  assert.equal(loanProgress(loan, '2028-01-01').remaining, 10001);
  assert.equal(loanProgress(loan, '2028-01-01').nextDate, '2026-02-28');
  setLoanPayment(state, 'loan-1', 1, true, '2028-01-01');
  loan = state.loans[0];
  assert.equal(loanProgress(loan, '2028-01-01').remaining, 0);
});

test('parcela pessoal entra no painel uma vez e pagamento atualiza painel e saldo do contrato', () => {
  const loan = { ...fixture(), kind: 'normal', installmentCount: 3, incomeId: 'salary' };
  const state = { ...emptyState(), incomes: [{ id: 'salary', title: 'Salário', amount: 200000, day: 5, recurring: true, kind: 'salary', startMonth: '2026-01' }], loans: [loan, { ...fixture(), id: 'auto-worker' }, { ...fixture(), id: 'auto-fgts', kind: 'fgts' }] };
  const d = dashboard(state, '2026-02', '2026-03-01');
  assert.equal(d.bills.length, 1);
  assert.equal(d.total, 10001);
  assert.equal(d.paid, 0);
  assert.equal(d.groups[0].total, 10001);
  assert.equal(d.balance, 189999);
  assert.equal(d.bills[0].status, 'overdue');
  assert.equal(loanProgress(loan, '2027-01-01').remaining, 30003);
  setLoanPayment(state, loan.id, 1, true, '2026-03-01');
  setLoanPayment(state, loan.id, 1, true, '2026-03-01');
  assert.equal(dashboard(state, '2026-02', '2026-03-01').paid, 10001);
  assert.equal(loanProgress(loan, '2026-03-01').remaining, 20002);
  assert.equal(loanProgress(loan, '2026-03-01').nextDate, '2026-03-28');
  setLoanPayment(state, loan.id, 1, false, '2026-03-01');
  assert.equal(dashboard(state, '2026-02', '2026-03-01').paid, 0);
  assert.equal(loanProgress(loan, '2026-03-01').remaining, 30003);
});

test('parcelas iniciais e histórico individual compõem saldo sem duplicar pagamentos', () => {
  const loan = { ...fixture(), kind: 'normal', initialPaidCount: 2, installmentCount: 4 };
  const state = { ...emptyState(), loans: [loan] };
  assert.equal(loanProgress(loan, '2026-06-01').remaining, 20002);
  setLoanPayment(state, loan.id, 1, false, '2026-06-01');
  assert.equal(loanProgress(loan, '2026-06-01').remaining, 30003);
  setLoanPayment(state, loan.id, 3, true, '2026-06-01');
  loan.installmentAmount = 20000;
  loan.firstInstallmentDate = '2026-02-15';
  const schedule = loanSchedule(loan, '2026-06-01');
  assert.equal(schedule[2].amount, 10001);
  assert.equal(schedule[2].dueDate, '2026-04-28');
  assert.equal(schedule[3].amount, 20000);
  assert.doesNotThrow(() => validateLoan(loan));
  assert.throws(() => validateLoan({ ...loan, installmentCount: 2 }));
  for (const patch of [{ initialPaidCount: -1 }, { initialPaidCount: 5 }, { installmentInterval: 2 }, { payments: [] }, { payments: { 1: { paid: 'yes', amount: 10, dueDate: '2026-02-01' } } }, { firstInstallmentDate: '9999-12-01' }]) assert.throws(() => validateLoan({ ...loan, ...patch }));
});

test('FGTS soma parcelas diferentes e baixa somente o valor da parcela anual correspondente', () => {
  const loan = { ...fixture(), kind: 'fgts', installmentCount: 3, installmentAmounts: [50001, 30002, 10003], firstInstallmentDate: '2026-02-28' };
  delete loan.installmentAmount;
  assert.doesNotThrow(() => validateLoan(loan));
  assert.deepEqual(loanTotals(loan), { total: 90006, difference: -9994 });
  assert.deepEqual(loanSchedule(loan, '2026-01-01').map(item => item.amount), [50001, 30002, 10003]);
  assert.equal(loanProgress(loan, '2026-03-01').remaining, 40005);
  assert.equal(loanProgress(loan, '2027-03-01').remaining, 10003);
  assert.equal(loanProgress(loan, '2028-03-01').remaining, 0);
  const state = { ...emptyState(), loans: [loan] };
  setLoanPayment(state, loan.id, 1, false, '2028-03-01');
  assert.equal(loanProgress(loan, '2028-03-01').remaining, 50001);
  loan.installmentAmounts[0] = 99999;
  assert.equal(loanProgress(loan, '2028-03-01').remaining, 50001);
  assert.equal(loanTotals(loan).total, 90006);
});

test('FGTS rejeita valores incompletos, inválidos e quantidades divergentes', () => {
  const loan = { ...fixture(), kind: 'fgts', installmentCount: 3 };
  for (const installmentAmounts of [null, {}, [], [100, 200], [100, 200, 300, 400], [100, 0, 300], [100, -1, 300], [100, 1.5, 300], [100, NaN, 300], [100, 100000000000, 300], new Array(3)]) assert.throws(() => validateLoan({ ...loan, installmentAmounts }));
  assert.doesNotThrow(() => validateLoan(loan));
  assert.equal(loanTotals(loan).total, 30003, 'contratos antigos continuam com parcelas iguais até a edição');
});
