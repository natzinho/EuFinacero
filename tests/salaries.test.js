import test from 'node:test';
import assert from 'node:assert/strict';
import { salarySummary, salaryTimeline, salaryPeriod, recordSalaryReceipt, validateSalaryReceipts } from '../src/salaries.js';
import { repository, STORAGE_KEY, emptyState } from '../src/storage.js';

const fixture = () => ({ ...emptyState(), incomes: [
  { id: 'advance', title: 'Adiantamento', amount: 100001, kind: 'salary', recurring: true, startMonth: '2026-01', day: 5 },
  { id: 'salary', title: 'Salário', amount: 200002, kind: 'salary', recurring: true, startMonth: '2026-01', day: 20 },
  { id: 'benefit', title: 'Benefício', amount: 30000, kind: 'benefit', cashable: true, recurring: true, startMonth: '2026-01', day: 5 },
  { id: 'extra', title: 'Bônus', amount: 50000, kind: 'extra', recurring: false, date: '2026-01-10' }
] });

test('salários somam salário e adiantamento, excluem benefícios e não presumem recebimento', () => {
  const summary = salarySummary(fixture(), '2026-01');
  assert.equal(summary.expected, 300003);
  assert.equal(summary.received, 0);
  assert.equal(summary.unconfirmedAmount, 300003);
  assert.equal(summary.items.length, 2);
  assert.equal(salarySummary(fixture(), '2025-12').expected, 0);
});

test('confirmação e edição são por mês, mantêm centavos e não duplicam salário', () => {
  const state = fixture();
  recordSalaryReceipt(state, '2026-01', 'advance', 90001, '2026-01-06', '2026-02-01');
  assert.equal(salarySummary(state, '2026-01').received, 90001);
  assert.equal(salarySummary(state, '2026-01').unconfirmedAmount, 200002);
  recordSalaryReceipt(state, '2026-01', 'advance', 95001, '2026-01-06', '2026-02-01');
  assert.equal(salarySummary(state, '2026-01').received, 95001);
  assert.equal(salarySummary(state, '2026-01').confirmedCount, 1);
  assert.equal(salarySummary(state, '2026-02').received, 0);
  delete state.salaryReceipts['advance:2026-01'];
  assert.equal(salarySummary(state, '2026-01').received, 0);
});

test('histórico confirmado preserva valor, nome e previsão após edição e exclusão da origem', () => {
  const state = fixture();
  recordSalaryReceipt(state, '2026-01', 'salary', 190002, '2026-02-01', '2026-02-01');
  state.incomes[1].amount = 400000;
  state.incomes[1].title = 'Salário reajustado';
  assert.equal(salarySummary(state, '2026-01').expected, 300003);
  assert.equal(salarySummary(state, '2026-02').expected, 500001);
  state.incomes = state.incomes.filter(item => item.id !== 'salary');
  const summary = salarySummary(state, '2026-01');
  assert.equal(summary.received, 190002);
  assert.equal(summary.items.find(item => item.id === 'salary').title, 'Salário');
  assert.equal(summary.items.find(item => item.id === 'salary').archived, true);
  recordSalaryReceipt(state, '2026-01', 'salary', 180002, '2026-02-01', '2026-02-01');
  assert.equal(salarySummary(state, '2026-01').received, 180002);
});

test('gráfico contém 12 competências, cruza anos e usa apenas recebimentos confirmados', () => {
  const state = fixture();
  recordSalaryReceipt(state, '2026-01', 'advance', 100001, '2026-01-05', '2026-02-01');
  const before = JSON.stringify(state);
  const timeline = salaryTimeline(state, '2026-02');
  assert.equal(timeline.length, 12);
  assert.equal(timeline[0].month, '2025-03');
  assert.equal(timeline[11].month, '2026-02');
  assert.equal(timeline.reduce((sum, item) => sum + item.received, 0), 100001);
  assert.equal(JSON.stringify(state), before);
});

test('período inclui os meses inicial e final e soma apenas o recebido das competências escolhidas', () => {
  const state = fixture();
  recordSalaryReceipt(state, '2026-01', 'salary', 123456, '2026-02-01', '2026-03-01');
  recordSalaryReceipt(state, '2026-02', 'salary', 234567, '2026-02-20', '2026-03-01');
  const before = JSON.stringify(state);
  const period = salaryPeriod(state, '2025-12', '2026-02');
  assert.deepEqual(period.timeline.map(item => item.month), ['2025-12', '2026-01', '2026-02']);
  assert.equal(period.received, 358023);
  assert.equal(period.expected, 600006);
  assert.equal(salaryPeriod(state, '2026-01', '2026-01').received, 123456);
  assert.equal(salaryPeriod(state, '2026-02', '2026-02').received, 234567);
  const empty = salaryPeriod(state, '2025-10', '2025-12');
  assert.equal(empty.received, 0);
  assert.equal(empty.timeline.length, 3);
  assert.equal(JSON.stringify(state), before);
});

test('períodos inválidos e invertidos são rejeitados', () => {
  for (const [from, to] of [['', '2026-01'], ['2026-01', ''], ['2026-13', '2027-01'], ['2026-02', '2026-01'], ['2026-01', '2126-01']]) assert.throws(() => salaryPeriod(fixture(), from, to));
});

test('valida registros, permite zero recebido e rejeita datas futuras antes de alterar dados', () => {
  const state = fixture(), before = JSON.stringify(state);
  for (const [id, amount, date] of [['benefit', 100, '2026-01-01'], ['absent', 100, '2026-01-01'], ['salary', -1, '2026-01-01'], ['salary', 0.5, '2026-01-01'], ['salary', 100, '2026-02-30'], ['salary', 100, '2026-03-01']]) assert.throws(() => recordSalaryReceipt(state, '2026-01', id, amount, date, '2026-02-01'));
  assert.equal(JSON.stringify(state), before);
  recordSalaryReceipt(state, '2026-01', 'salary', 0, '2026-01-20', '2026-02-01');
  assert.equal(salarySummary(state, '2026-01').confirmedCount, 1);
  const receipt = state.salaryReceipts['salary:2026-01'];
  assert.throws(() => validateSalaryReceipts({ wrongKey: receipt }));
  for (const receipts of [null, [], { invalid: null }]) assert.throws(() => validateSalaryReceipts(receipts));
});

test('persistência aceita dados antigos e restaura confirmações sem perder registros inválidos', () => {
  const items = new Map();
  globalThis.localStorage = { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
  try {
    const state = fixture();
    repository.save(state);
    assert.deepEqual(repository.load(), state);
    recordSalaryReceipt(state, '2026-01', 'salary', 200002, '2026-01-20', '2026-02-01');
    repository.save(state);
    assert.equal(salarySummary(repository.load(), '2026-01').received, 200002);
    const invalid = JSON.stringify({ ...state, salaryReceipts: { invalid: null } });
    items.set(STORAGE_KEY, invalid);
    assert.throws(() => repository.load());
    assert.equal(items.get(STORAGE_KEY), invalid);
  } finally { delete globalThis.localStorage; }
});
