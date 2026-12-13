import test from 'node:test';
import assert from 'node:assert/strict';
import { dateInMonth, shiftMonth, incomeOccurrences, billOccurrences, billSnapshot, dashboard, demoState, money, setBillPeriod, billRangePreview, changeBillRange, removeBillSeries, validateMonthRange } from '../src/domain.js';
import { emptyState, repository, STORAGE_KEY } from '../src/storage.js';

const income = (props = {}) => ({ id: 'i1', title: 'Salário', amount: 100000, kind: 'salary', recurring: true, day: 5, startMonth: '2026-01', ...props });
const bill = (props = {}) => ({ id: 'b1', title: 'Aluguel', amount: 60000, category: 'Moradia', recurring: true, interval: 1, startDate: '2026-01-10', incomeId: 'i1', ...props });
const fixture = () => ({ ...emptyState(), incomes: [income()], bills: [bill()] });

test('dia 31 usa o último dia em fevereiro comum e bissexto', () => {
  assert.equal(dateInMonth('2026-02', 31), '2026-02-28');
  assert.equal(dateInMonth('2028-02', 31), '2028-02-29');
  assert.equal(dateInMonth('2026-04', 31), '2026-04-30');
  assert.equal(dateInMonth('2026-03', 31), '2026-03-31');
});
test('navegação cruza os limites do ano', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
});
test('recebimento no dia 31 preserva a configuração nos meses seguintes', () => {
  const s = fixture(); s.incomes[0].day = 31;
  assert.equal(incomeOccurrences(s, '2026-02')[0].date, '2026-02-28');
  assert.equal(incomeOccurrences(s, '2026-03')[0].date, '2026-03-31');
});
test('não gera recebimentos antes do início ou extras em outro mês', () => {
  const s = fixture(); s.incomes.push(income({ id: 'extra', recurring: false, date: '2026-02-15', kind: 'extra' }));
  assert.equal(incomeOccurrences(s, '2025-12').length, 0);
  assert.equal(incomeOccurrences(s, '2026-02').length, 2);
  assert.equal(incomeOccurrences(s, '2026-03').length, 1);
});
test('suporta quatro recebimentos e agrupamentos independentes', () => {
  const s = fixture(); s.incomes = [5, 10, 20, 30].map((day, n) => income({ id: 'i' + n, day }));
  s.bills[0].incomeId = 'i2';
  const d = dashboard(s, '2026-02', '2026-02-01');
  assert.equal(d.groups.length, 4); assert.equal(d.received, 400000);
  assert.equal(d.groups[2].total, 60000); assert.equal(d.groups[3].income.date, '2026-02-28');
});
test('benefício separado não financia contas nem compõe saldo', () => {
  const s = fixture(); s.incomes.push(income({ id: 'food', kind: 'benefit', amount: 70000, cashable: false }));
  s.bills.push(bill({ id: 'b2', incomeId: 'food', amount: 10000 }));
  const d = dashboard(s, '2026-02', '2026-02-01');
  assert.equal(d.received, 100000); assert.equal(d.benefitTotal, 70000);
  assert.equal(d.balance, 30000); assert.equal(d.groups.length, 1); assert.equal(d.unassigned.length, 1);
});
test('benefício só compõe saldo por opção explícita, sem contar duas vezes', () => {
  const s = fixture(); s.incomes.push(income({ id: 'benefit', kind: 'benefit', amount: 70000, cashable: true }));
  const d = dashboard(s, '2026-02');
  assert.equal(d.received, 170000); assert.equal(d.benefitTotal, 0); assert.equal(d.groups.length, 2);
});
test('vincular recebimento não altera vencimento real', () => {
  const s = fixture(); s.incomes[0].day = 20;
  const d = dashboard(s, '2026-02', '2026-02-01');
  assert.equal(d.groups[0].income.date, '2026-02-20');
  assert.equal(d.groups[0].bills[0].dueDate, '2026-02-10');
});
test('pagamento pertence à competência e não se duplica', () => {
  const s = fixture(); s.overrides['b1:2026-02'] = { status: 'paid' };
  s.overrides['b1:2026-02'] = { ...s.overrides['b1:2026-02'], status: 'paid' };
  assert.equal(dashboard(s, '2026-02').paid, 60000);
  assert.equal(dashboard(s, '2026-03').paid, 0);
  assert.equal(billOccurrences(s, '2026-02').length, 1);
});
test('conta vence após a data, não no próprio dia; pagas não vencem', () => {
  const s = fixture();
  assert.equal(billOccurrences(s, '2026-02', '2026-02-10')[0].status, 'pending');
  assert.equal(billOccurrences(s, '2026-02', '2026-02-11')[0].status, 'overdue');
  s.overrides['b1:2026-02'] = { status: 'paid' };
  assert.equal(billOccurrences(s, '2026-02', '2026-02-11')[0].status, 'paid');
});
test('recorrência trimestral respeita mês inicial, inclusive outro ano', () => {
  const s = fixture(); s.bills[0].interval = 3;
  assert.equal(billOccurrences(s, '2025-10').length, 0);
  assert.equal(billOccurrences(s, '2026-02').length, 0);
  assert.equal(billOccurrences(s, '2026-04').length, 1);
  assert.equal(billOccurrences(s, '2027-01').length, 1);
});
test('contas eventuais não se repetem', () => {
  const s = fixture(); s.bills[0].recurring = false;
  assert.equal(billOccurrences(s, '2026-01').length, 1);
  assert.equal(billOccurrences(s, '2026-02').length, 0);
});
test('duração mensal conta o primeiro mês e encerra a conta e seus totais', () => {
  const s = fixture(); s.bills[0].durationMonths = 3;
  assert.equal(dashboard(s, '2026-01').total, 60000);
  assert.equal(dashboard(s, '2026-03').total, 60000);
  assert.equal(dashboard(s, '2026-04').total, 0);
  assert.equal(dashboard(s, '2026-04').balance, 100000);
});
test('duração de um mês e duração cruzando o ano respeitam os limites', () => {
  const s = fixture(); s.bills[0].durationMonths = 1;
  assert.equal(billOccurrences(s, '2026-01').length, 1);
  assert.equal(billOccurrences(s, '2026-02').length, 0);
  s.bills[0].startDate = '2026-11-30'; s.bills[0].durationMonths = 4;
  assert.equal(billOccurrences(s, '2027-02')[0].dueDate, '2027-02-28');
  assert.equal(billOccurrences(s, '2027-03').length, 0);
});
test('duração limita meses corridos e respeita a frequência escolhida', () => {
  const s = fixture(); s.bills[0].durationMonths = 6; s.bills[0].interval = 3;
  assert.equal(billOccurrences(s, '2026-01').length, 1);
  assert.equal(billOccurrences(s, '2026-02').length, 0);
  assert.equal(billOccurrences(s, '2026-04').length, 1);
  assert.equal(billOccurrences(s, '2026-07').length, 0);
});
test('encurtar duração remove ajustes pendentes fora do prazo e preserva pagamentos', () => {
  const s = fixture();
  s.overrides['b1:2026-04'] = { amount: 75000, status: 'pending' };
  s.overrides['b1:2026-05'] = { amount: 55000, status: 'paid' };
  s.bills[0].durationMonths = 2;
  assert.equal(billOccurrences(s, '2026-04').length, 0);
  assert.equal(dashboard(s, '2026-05').paid, 55000);
  s.bills[0].durationMonths = null;
  assert.equal(dashboard(s, '2026-04').total, 75000);
  delete s.bills[0].durationMonths;
  assert.equal(billOccurrences(s, '2028-12').length, 1);
});
test('valor variável e vencimento ajustados valem só para uma competência', () => {
  const s = fixture(); s.overrides['b1:2026-02'] = { amount: 75123, dueDate: '2026-02-14' };
  assert.equal(dashboard(s, '2026-02').total, 75123);
  assert.equal(dashboard(s, '2026-03').total, 60000);
  assert.equal(billOccurrences(s, '2026-02')[0].dueDate, '2026-02-14');
});
test('gerenciar período corrige série antiga infinita sem recriar as contas', () => {
  const s = fixture();
  s.overrides['b1:2026-01'] = { amount: 65000, status: 'pending' };
  s.overrides['b1:2026-02'] = { amount: 55000, status: 'paid' };
  setBillPeriod(s, 'b1', '2026-03', '2026-05');
  assert.equal(billOccurrences(s, '2026-01').length, 0);
  assert.equal(dashboard(s, '2026-02').paid, 55000);
  assert.equal(dashboard(s, '2026-03').total, 60000);
  assert.equal(billOccurrences(s, '2026-05').length, 1);
  assert.equal(billOccurrences(s, '2026-06').length, 0);
  assert.equal(billOccurrences(s, '2099-01').length, 0);
  assert.equal(s.bills.length, 1);
});
test('gerenciador preserva o dia 31 ao mover primeiro mês para fevereiro', () => {
  const s = fixture(); s.bills[0].startDate = '2026-01-31';
  setBillPeriod(s, 'b1', '2026-02', '2026-04');
  assert.equal(billOccurrences(s, '2026-02')[0].dueDate, '2026-02-28');
  assert.equal(billOccurrences(s, '2026-03')[0].dueDate, '2026-03-31');
});
test('remoção em lote inclui limites e preserva pagos e contas de outros credores', () => {
  const s = fixture(); s.bills.push(bill({ id: 'b2', title: 'Internet', amount: 10000 }));
  s.overrides['b1:2026-02'] = { status: 'paid', amount: 50000 };
  const preview = billRangePreview(s, 'b1', '2026-01', '2026-03');
  assert.equal(preview.length, 2);
  assert.equal(changeBillRange(s, 'b1', '2026-01', '2026-03'), 2);
  assert.equal(dashboard(s, '2026-01').total, 10000);
  assert.equal(dashboard(s, '2026-02').paid, 50000);
  assert.equal(dashboard(s, '2026-03').total, 10000);
  assert.equal(dashboard(s, '2026-04').total, 70000);
});
test('remover e restaurar intervalo recupera pagamentos, notas e valores originais', () => {
  const s = fixture();
  s.overrides['b1:2026-02'] = { status: 'paid', amount: 75000, dueDate: '2026-02-15', note: 'Valor corrigido' };
  assert.equal(changeBillRange(s, 'b1', '2026-01', '2026-02', 'remove', true), 2);
  assert.equal(dashboard(s, '2026-02').paid, 0);
  assert.equal(changeBillRange(s, 'b1', '2026-01', '2026-02', 'remove', true), 0);
  assert.equal(billRangePreview(s, 'b1', '2026-01', '2026-02', 'restore').length, 2);
  assert.equal(changeBillRange(s, 'b1', '2026-01', '2026-02', 'restore'), 2);
  assert.equal(dashboard(s, '2026-02').paid, 75000);
  const b = billOccurrences(s, '2026-02')[0];
  assert.equal(b.dueDate, '2026-02-15'); assert.equal(b.note, 'Valor corrigido');
  assert.equal(changeBillRange(s, 'b1', '2026-01', '2026-02', 'restore'), 0);
});
test('remoção em lote respeita frequência e restauração respeita novo prazo', () => {
  const s = fixture(); s.bills[0].interval = 3;
  assert.equal(changeBillRange(s, 'b1', '2026-01', '2026-06'), 2);
  assert.equal(billOccurrences(s, '2026-07').length, 1);
  setBillPeriod(s, 'b1', '2026-01', '2026-02');
  changeBillRange(s, 'b1', '2026-01', '2026-06', 'restore');
  assert.equal(billOccurrences(s, '2026-01').length, 1);
  assert.equal(billOccurrences(s, '2026-04').length, 0);
});
test('excluir série remove todos os anos e ajustes apenas da conta escolhida', () => {
  const s = fixture(); s.bills.push(bill({ id: 'b10' }));
  s.overrides['b1:2026-02'] = { status: 'paid' };
  s.overrides['b1:2027-01'] = { deleted: true };
  s.overrides['b10:2026-02'] = { amount: 12345 };
  removeBillSeries(s, 'b1');
  assert.equal(s.bills.length, 1);
  assert.deepEqual(Object.keys(s.overrides), ['b10:2026-02']);
  assert.equal(billOccurrences(s, '2099-01').some(b => b.id === 'b1'), false);
});
test('períodos inválidos são rejeitados antes de alterar o estado', () => {
  const s = fixture(), before = JSON.stringify(s);
  for (const [from, to] of [['', '2026-01'], ['2026-13', '2026-14'], ['2026-05', '2026-04'], ['2026-01', '2126-01']]) {
    assert.throws(() => setBillPeriod(s, 'b1', from, to));
    assert.throws(() => changeBillRange(s, 'b1', from, to));
  }
  assert.equal(JSON.stringify(s), before);
  assert.equal(validateMonthRange('2026-01', '2125-12'), 1199);
  assert.throws(() => setBillPeriod(s, 'inexistente', '2026-01', '2026-02'));
});
test('remover ocorrência não remove a série', () => {
  const s = fixture(); s.overrides['b1:2026-02'] = { deleted: true };
  assert.equal(billOccurrences(s, '2026-02').length, 0);
  assert.equal(billOccurrences(s, '2026-03').length, 1);
});
test('pagamentos antigos são preservados ao mudar frequência da série', () => {
  const s = fixture(); s.overrides['b1:2026-02'] = { status: 'paid', amount: 60000 }; s.bills[0].interval = 3;
  assert.equal(dashboard(s, '2026-02').paid, 60000);
  assert.equal(billOccurrences(s, '2026-03').length, 0);
});
test('registrar pagamento preserva valor e vencimento ao alterar a série depois', () => {
  const s = fixture(); const b = billOccurrences(s, '2026-02', '2026-02-01')[0];
  s.overrides[b.key] = billSnapshot(b, 'paid');
  s.bills[0].amount = 95000; s.bills[0].title = 'Aluguel reajustado'; s.bills[0].startDate = '2026-01-15';
  const historic = dashboard(s, '2026-02');
  assert.equal(historic.paid, 60000); assert.equal(historic.bills[0].title, 'Aluguel');
  assert.equal(historic.bills[0].dueDate, '2026-02-10');
  assert.equal(dashboard(s, '2026-03').total, 95000);
});
test('recebimento removido ou de outro mês deixa conta sem vínculo disponível', () => {
  const s = fixture(); s.incomes = [income({ recurring: false, date: '2026-01-05' })];
  assert.equal(dashboard(s, '2026-02').unassigned.length, 1);
  s.incomes = [];
  assert.equal(dashboard(s, '2026-01').unassigned.length, 1);
});
test('estouro de orçamento, valores pagos, pendentes e saldo fecham em centavos', () => {
  const s = fixture(); s.bills = [bill({ amount: 100001 }), bill({ id: 'b2', amount: 19999 })];
  s.overrides['b2:2026-02'] = { status: 'paid' };
  const d = dashboard(s, '2026-02');
  assert.equal(d.total, 120000); assert.equal(d.balance, -20000);
  assert.equal(d.groups[0].balance, -20000); assert.equal(d.paid, 19999); assert.equal(d.pending, 100001);
});
test('dados demo são identificados e não sofrem mutação pelos cálculos', () => {
  const s = demoState('2026-11'); const before = JSON.stringify(s);
  assert.ok([...s.incomes, ...s.bills].every(i => i.demo));
  dashboard(s, '2026-11'); dashboard(s, '2026-12');
  assert.equal(JSON.stringify(s), before);
});
test('formatação brasileira mantém os centavos', () => {
  assert.equal(money(123456).replace(/\s/g, ' '), 'R$ 1.234,56');
});
test('adaptador salva, restaura e preserva dados em caso de leitura inválida', () => {
  const items = new Map();
  globalThis.localStorage = { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
  assert.equal(repository.load(), null);
  const s = demoState('2026-11'); repository.save(s); assert.deepEqual(repository.load(), s);
  s.bills[0].durationMonths = 12; repository.save(s); assert.equal(repository.load().bills[0].durationMonths, 12);
  items.set(STORAGE_KEY, JSON.stringify({ ...s, bills: [bill({ durationMonths: 1.5 })] })); assert.throws(() => repository.load());
  items.set(STORAGE_KEY, '{inválido'); assert.throws(() => repository.load()); assert.equal(items.get(STORAGE_KEY), '{inválido');
  items.set(STORAGE_KEY, JSON.stringify({ version: 2 })); assert.throws(() => repository.load());
  items.set(STORAGE_KEY, JSON.stringify({ ...s, incomes: [null] })); assert.throws(() => repository.load());
  items.set(STORAGE_KEY, JSON.stringify({ ...s, overrides: { 'b1:2026-11': null } })); assert.throws(() => repository.load());
  globalThis.localStorage = { getItem: () => { throw new Error('Bloqueado'); }, setItem: () => { throw new Error('Sem espaço'); } };
  assert.throws(() => repository.load()); assert.throws(() => repository.save(s));
  delete globalThis.localStorage;
});
