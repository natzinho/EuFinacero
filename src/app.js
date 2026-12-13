import { money, localDate, monthOf, shiftMonth, dateInMonth, occurrenceKey, billSnapshot, dashboard, demoState, setBillPeriod, billRangePreview, changeBillRange, removeBillSeries } from './domain.js';
import { repository, emptyState, STORAGE_KEY } from './storage.js';
import { loanTypes, loanTotals, validateLoan, loanInterval, automaticLoan, loanProgress, loanSchedule, setLoanPayment, formatLoanDate, parseLoanDate, loanInstallmentAmount } from './loans.js';
import { salarySummary, salaryPeriod, recordSalaryReceipt } from './salaries.js';
import { parseEntryMessage, importEntryMessage } from './message-entry.js';

const app = document.querySelector('#app');
const dialog = document.querySelector('#editor');
let dialogOpener = null;
let today = localDate();
let month = monthOf(today), view = 'overview', query = '', statusFilter = 'all', error = '';
let loanStatusFilter = 'all', loanTypeFilter = 'all';
let salaryRange = null;
const whatsapp = { items: [], loaded: false, loading: false, configured: false, error: '' };
let state;
try {
  state = repository.load();
  if (!state) { state = demoState(month); repository.save(state); }
} catch { state = emptyState(); error = 'Não foi possível ler ou salvar os dados neste navegador. Verifique o armazenamento. Os dados existentes foram preservados.'; }

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const monthLabel = m => new Date(`${m}-01T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
const shortDate = d => new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '');
const kindLabel = { salary: 'Salário', benefit: 'Benefício', extra: 'Entrada eventual' };
const statusLabel = { paid: 'Paga', pending: 'Pendente', overdue: 'Vencida' };
const planKindLabel = { purchase: 'Compra', task: 'Tarefa' };
const planPriorityLabel = { high: 'Alta prioridade', medium: 'Prioridade média', low: 'Baixa prioridade' };
const serasaStatusLabel = { open: 'Em aberto', negotiating: 'Em negociação', settled: 'Quitada' };
const categories = ['Moradia', 'Casa e serviços', 'Cartão e dívidas', 'Alimentação', 'Transporte', 'Saúde', 'Educação', 'Lazer', 'Outros'];
const icon = (name, cls = '') => {
  const paths = {
    grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
    wallet: '<path d="M20 8V5a2 2 0 0 0-2-2H6a3 3 0 0 0 0 6h14v11H6a3 3 0 0 1-3-3V6"/><path d="M20 12h-5v5h5"/>',
    list: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>',
    arrow: '<path d="M7 17 17 7M7 7h10v10"/>',
    chevron: '<path d="m9 5 7 7-7 7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    leaf: '<path d="M20 3C8 2 1 9 6 17c8 5 15-2 14-14Z"/><path d="m4 21 11-11"/>',
    shield: '<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Z"/><path d="m8 12 3 3 5-6"/>',
    edit: '<path d="m15 4 5 5M4 20l5-1L21 7l-5-5L4 14Z"/>',
    trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>',
    search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>'
  };
  return `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.wallet}</svg>`;
};
const btn = (label, action, cls = 'button', attrs = '') => `<button type="button" class="${cls}" data-action="${action}" ${attrs}>${label}</button>`;
const badge = (label, cls = '') => `<span class="badge ${cls}">${label}</span>`;
const demoBadge = item => item.demo ? badge('Demo', 'demo-tag') : '';
const amountInput = amount => ((amount || 0) / 100).toFixed(2);
function toast(message) {
  const el = document.querySelector('#toast'); el.textContent = message; el.classList.add('visible');
  clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove('visible'), 4500);
}
function commit(mutator, message) {
  if (error) { toast('O armazenamento está indisponível. Nenhuma alteração foi salva.'); return false; }
  const next = structuredClone(state); mutator(next);
  try { repository.save(next); state = next; render(); toast(message); return true; }
  catch { toast('Não foi possível salvar. Libere espaço ou habilite o armazenamento do navegador e tente novamente.'); return false; }
}
function billRow(b, compact = false) {
  const income = dashboard(state, month).incomes.find(i => i.id === b.incomeId && i.cash);
  const lateFunding = income && income.date > b.dueDate;
  return `<article class="bill-row ${b.status === 'paid' ? 'is-paid' : ''}">
    <button type="button" class="pay-check ${b.status === 'paid' ? 'checked' : ''}" data-action="toggle-paid" data-id="${esc(b.id)}" aria-label="${b.status === 'paid' ? 'Marcar como pendente' : 'Marcar como paga'}: ${esc(b.title)}" aria-pressed="${b.status === 'paid'}">${b.status === 'paid' ? icon('check') : ''}</button>
    <div class="bill-description"><strong>${esc(b.title)}</strong><div class="bill-meta">Vence ${shortDate(b.dueDate)} <span aria-hidden="true">·</span> ${esc(b.category)} ${b.recurring ? `<span title="Conta recorrente">↻ ${b.variable ? 'Variável' : 'Recorrente'}${b.durationMonths ? ` · por ${b.durationMonths} ${b.durationMonths === 1 ? 'mês' : 'meses'} · até ${monthLabel(shiftMonth(monthOf(b.startDate), Math.floor((b.durationMonths - 1) / b.interval) * b.interval))}` : ''}</span>` : ''} ${demoBadge(b)}</div>
      ${!compact ? `<div class="bill-meta">${income ? `Dinheiro de: ${esc(income.title)} · ${shortDate(income.date)}` : 'Sem recebimento disponível vinculado'}</div>` : ''}
      ${lateFunding ? '<div class="inline-warning">Recebimento após o vencimento</div>' : ''}
      ${b.note ? `<div class="bill-note">${esc(b.note)}</div>` : ''}
    </div><div class="bill-value"><strong>${money(b.amount)}</strong>${badge(statusLabel[b.status], b.status)}</div>
    <div class="row-actions">${b.loanId ? btn(icon('edit'), 'edit-loan', 'icon-button', `data-id="${esc(b.loanId)}" aria-label="Editar contrato de ${esc(b.title)}"`) : `${btn(icon('edit'), 'edit-bill', 'icon-button', `data-id="${esc(b.id)}" aria-label="Editar ${esc(b.title)}"`)}${btn(icon('trash'), 'delete-bill', 'icon-button danger-text', `data-id="${esc(b.id)}" aria-label="Excluir ${esc(b.title)}"`)}`}</div>
  </article>`;
}
function groupCard(group, index) {
  const { income: i, bills, total, balance } = group;
  const paidCount = bills.filter(b => b.status === 'paid').length;
  return `<section class="receipt-card ${balance < 0 ? 'over-budget' : ''}" aria-labelledby="group-${index}">
    <div class="receipt-head"><div class="date-tile"><span>${new Date(`${i.date}T12:00:00`).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}</span><strong>${i.date.slice(8)}</strong></div>
      <div class="receipt-name"><div class="eyebrow">${kindLabel[i.kind]} ${demoBadge(i)}</div><h3 id="group-${index}">${esc(i.title)}</h3></div>
      ${btn(icon('edit'), 'edit-income', 'icon-button', `data-id="${esc(i.id)}" aria-label="Editar ${esc(i.title)}"`)}
    </div>
    <div class="receipt-numbers"><div><span>Entrada prevista</span><strong>${money(i.amount)}</strong></div><div><span>Contas vinculadas</span><strong>${money(total)}</strong></div></div>
    <div class="receipt-balance"><span>${balance < 0 ? 'Faltam para as contas' : 'Sobra prevista'}</span><strong>${money(Math.abs(balance))}</strong></div>
    <div class="group-list">${bills.length ? bills.map(b => billRow(b, true)).join('') : '<p class="small-empty">Nenhuma conta vinculada a este recebimento.</p>'}</div>
    <div class="receipt-footer"><span>${paidCount} de ${bills.length} contas pagas</span>${btn(`${icon('plus')} Vincular conta`, 'add-bill', 'text-button', `data-income="${esc(i.id)}"`)}</div>
  </section>`;
}
function overview(d) {
  const progress = d.total ? Math.round(d.paid / d.total * 100) : 0;
  return `<section class="stats" aria-label="Resumo financeiro mensal">
    <div class="stat"><div class="stat-label">${icon('wallet')} Entradas previstas</div><strong>${money(d.received)}</strong><span>Dinheiro disponível no mês</span></div>
    <div class="stat"><div class="stat-label">${icon('list')} Total de contas</div><strong>${money(d.total)}</strong><span><b>${money(d.paid)}</b> já pagos</span></div>
    <div class="stat"><div class="stat-label">${icon('arrow')} A pagar</div><strong>${money(d.pending)}</strong><span>${d.bills.filter(b => b.status === 'overdue').length} conta(s) vencida(s)</span></div>
    <div class="stat featured ${d.balance < 0 ? 'negative' : ''}"><div class="stat-label">${icon('leaf')} Saldo previsto</div><strong>${money(d.balance)}</strong><span>Entradas menos todas as contas</span></div>
  </section>
  <div class="section-heading"><div><h2>Seu dinheiro, por recebimento</h2><p>Cada entrada tem um destino. Veja o que sobra em cada data.</p></div>${btn(`${icon('plus')} Recebimento`, 'add-income', 'button secondary')}</div>
  ${d.groups.length ? `<div class="receipt-grid">${d.groups.map(groupCard).join('')}</div>` : `<div class="empty-state">${icon('wallet')}<h3>Vamos planejar o mês?</h3><p>Adicione as datas e os valores que você espera receber.</p>${btn('Cadastrar recebimento', 'add-income', 'button primary')}</div>`}
  ${d.unassigned.length ? `<section class="panel unassigned"><div class="section-heading"><div><h2>Contas sem recebimento disponível</h2><p>Escolha uma entrada em dinheiro deste mês para organizar o pagamento.</p></div>${badge(`${d.unassigned.length} conta(s)`, 'pending')}</div>${d.unassigned.map(b => billRow(b)).join('')}</section>` : ''}
  <div class="bottom-grid"><section class="panel benefit-panel"><div class="panel-heading"><span class="section-icon">${icon('leaf')}</span><div><h2>Benefícios, à parte</h2><p>Saldo separado do dinheiro para contas</p></div>${btn(icon('plus'), 'add-benefit', 'icon-button', 'aria-label="Adicionar benefício"')}</div>
    ${d.benefits.length ? d.benefits.map(i => `<div class="benefit-row"><div><strong>${esc(i.title)} ${demoBadge(i)}</strong><span>${shortDate(i.date)} · ${i.cash ? 'Incluído no dinheiro por sua escolha' : 'Uso específico · não soma ao saldo'}</span></div><strong>${money(i.amount)}</strong>${btn(icon('edit'), 'edit-income', 'icon-button', `data-id="${esc(i.id)}" aria-label="Editar ${esc(i.title)}"`)}</div>`).join('') : '<p class="small-empty">Cadastre vale-alimentação e outros benefícios aqui.</p>'}
    <div class="benefit-total"><span>Total separado</span><strong>${money(d.benefitTotal)}</strong></div></section>
    <section class="panel progress-panel"><div class="eyebrow">UM PASSO DE CADA VEZ</div><h2>Seu mês em movimento</h2><div class="progress-value">${progress}<span>%</span></div><progress value="${d.paid}" max="${d.total || 1}" aria-label="Proporção do valor das contas já pago"></progress><p>${money(d.paid)} de ${money(d.total)} em contas pagas.</p><span class="muted">Marque os pagamentos para acompanhar sua organização.</span></section></div>`;
}
function incomeView(d) {
  return `<div class="section-heading"><div><h2>Suas entradas</h2><p>Configure quantas datas precisar. Dias inexistentes usam o último dia do mês.</p></div>${btn(`${icon('plus')} Nova entrada`, 'add-income', 'button primary')}</div>
  <div class="panel">${state.incomes.length ? state.incomes.map(i => {
    const active = d.incomes.find(x => x.id === i.id);
    return `<article class="income-row"><span class="income-symbol ${i.kind}">${icon(i.kind === 'benefit' ? 'leaf' : 'wallet')}</span><div class="income-details"><strong>${esc(i.title)} ${demoBadge(i)}</strong><p>${kindLabel[i.kind]} · ${i.recurring ? `Todo dia ${i.day} · desde ${monthLabel(i.startMonth)}` : shortDate(i.date) + '/' + i.date.slice(0, 4)}</p><span class="muted">${i.kind === 'benefit' && !i.cashable ? 'Separado do dinheiro para contas' : 'Compõe o dinheiro para contas'}${!active ? ' · Fora deste mês' : ''}</span></div><strong>${money(i.amount)}</strong><div class="row-actions">${btn('Guardar', 'deposit-from-income', 'text-button', `data-id="${esc(i.id)}" aria-label="Guardar parte de ${esc(i.title)} em uma caixinha"`)}${btn(icon('edit'), 'edit-income', 'icon-button', `data-id="${esc(i.id)}" aria-label="Editar ${esc(i.title)}"`)}${btn(icon('trash'), 'delete-income', 'icon-button danger-text', `data-id="${esc(i.id)}" aria-label="Excluir ${esc(i.title)}"`)}</div></article>`;
  }).join('') : '<div class="empty-state"><h3>Nenhuma entrada cadastrada</h3><p>Adicione salário, benefício ou uma entrada eventual.</p></div>'}</div><p class="footnote">Alterar uma entrada recorrente atualiza o planejamento de todos os meses em que ela aparece. Pagamentos de contas permanecem registrados por competência.</p>`;
}
function plansView() {
  const items = state.plans || [];
  const pending = items.filter(item => !item.done);
  const purchases = pending.filter(item => item.kind === 'purchase');
  const tasks = pending.filter(item => item.kind === 'task');
  const done = items.filter(item => item.done);
  const plannedAmount = purchases.reduce((total, item) => total + (item.amount || 0), 0);
  const planRow = item => `<article class="plan-row ${item.done ? 'is-done' : ''}">
    <button type="button" class="pay-check ${item.done ? 'checked' : ''}" data-action="toggle-plan" data-id="${esc(item.id)}" aria-label="${item.done ? 'Marcar como pendente' : 'Marcar como concluído'}: ${esc(item.title)}" aria-pressed="${item.done}">${item.done ? icon('check') : ''}</button>
    <div class="plan-details"><div><strong>${esc(item.title)}</strong>${badge(planPriorityLabel[item.priority], `plan-priority ${item.priority}`)}</div><p>${planKindLabel[item.kind]}${item.plannedFor ? ` · Planejado para ${shortDate(item.plannedFor)}/${item.plannedFor.slice(0, 4)}` : ' · Sem data definida'}${item.amount ? ` · ${money(item.amount)}` : ''}</p></div>
    <div class="row-actions">${btn(icon('edit'), 'edit-plan', 'icon-button', `data-id="${esc(item.id)}" aria-label="Editar ${esc(item.title)}"`)}${btn(icon('trash'), 'delete-plan', 'icon-button danger-text', `data-id="${esc(item.id)}" aria-label="Excluir ${esc(item.title)}"`)}</div>
  </article>`;
  const section = (title, description, entries, empty) => `<section class="panel plan-section"><div class="panel-heading"><div><h2>${title}</h2><p>${description}</p></div>${badge(`${entries.length} item(ns)`, entries.length ? 'pending' : '')}</div>${entries.length ? entries.map(planRow).join('') : `<p class="small-empty">${empty}</p>`}</section>`;
  return `<section class="plan-summary"><div><span>Compras planejadas</span><strong>${money(plannedAmount)}</strong><p>Somente itens de compra ainda pendentes que têm valor informado.</p></div><div><span>Próximas ações</span><strong>${pending.length}</strong><p>${purchases.length} compra(s) e ${tasks.length} tarefa(s) para organizar.</p></div></section>
    <div class="section-heading"><div><h2>Organize o que vem pela frente</h2><p>Registre uma compra desejada ou necessária, e também qualquer tarefa que você queira concluir.</p></div>${btn(`${icon('plus')} Novo item`, 'add-plan', 'button primary')}</div>
    <div class="plan-grid">${section('Para comprar', 'Desejos e necessidades, com valor quando você souber.', purchases, 'Nenhuma compra pendente.')}${section('Para fazer', 'Tarefas pessoais ou financeiras que você quer acompanhar.', tasks, 'Nenhuma tarefa pendente.')}</div>
    ${done.length ? `<section class="panel plan-section plan-done"><div class="panel-heading"><div><h2>Concluídos</h2><p>Itens que você já resolveu.</p></div>${badge(`${done.length} item(ns)`, 'paid')}</div>${done.map(planRow).join('')}</section>` : ''}`;
}
const savingsGoals = () => state.savingsGoals || [];
const savingsDeposits = () => state.savingsDeposits || [];
const goalBalance = id => savingsDeposits().filter(deposit => deposit.goalId === id).reduce((total, deposit) => total + deposit.amount, 0);
const monthlyYield = (balance, annualRate) => annualRate === null || annualRate === undefined ? null : Math.round(balance * (Math.pow(1 + annualRate / 100, 1 / 12) - 1));
function savingsView() {
  const goals = savingsGoals();
  const total = goals.reduce((sum, goal) => sum + goalBalance(goal.id), 0);
  const targetTotal = goals.reduce((sum, goal) => sum + (goal.targetAmount || 0), 0);
  const totalYield = goals.reduce((sum, goal) => sum + (monthlyYield(goalBalance(goal.id), goal.yieldAnnualRate) || 0), 0);
  const goalCard = goal => {
    const balance = goalBalance(goal.id), progress = goal.targetAmount ? Math.min(100, Math.round(balance / goal.targetAmount * 100)) : null;
    const yieldEstimate = monthlyYield(balance, goal.yieldAnnualRate);
    return `<article class="panel savings-card"><div class="panel-heading"><div><div class="eyebrow">${esc(goal.institution)}</div><h2>${esc(goal.title)}</h2></div><div class="row-actions">${btn(icon('edit'), 'edit-savings-goal', 'icon-button', `data-id="${esc(goal.id)}" aria-label="Editar caixinha ${esc(goal.title)}"`)}${btn(icon('trash'), 'delete-savings-goal', 'icon-button danger-text', `data-id="${esc(goal.id)}" aria-label="Excluir caixinha ${esc(goal.title)}"`)}</div></div><div class="savings-value"><span>Valor guardado</span><strong>${money(balance)}</strong></div>${goal.targetAmount ? `<div class="savings-progress"><div><span>Meta: ${money(goal.targetAmount)}</span><strong>${progress}%</strong></div><progress value="${balance}" max="${goal.targetAmount}" aria-label="Progresso da meta ${esc(goal.title)}"></progress><p>Faltam ${money(Math.max(0, goal.targetAmount - balance))} para atingir sua meta.</p></div>` : '<p class="form-hint">Sem valor de meta definido.</p>'}<div class="savings-yield"><span>${goal.yieldAnnualRate === null || goal.yieldAnnualRate === undefined ? 'Rendimento não informado' : `Rendimento informado: ${String(goal.yieldAnnualRate).replace('.', ',')}% ao ano`}</span><strong>${yieldEstimate === null ? '—' : `${money(yieldEstimate)} / mês`}</strong></div><div class="header-actions">${btn(`${icon('plus')} Adicionar valor`, 'add-savings-deposit', 'button secondary', `data-id="${esc(goal.id)}"`)}${btn('Ver lançamentos', 'view-savings-deposits', 'text-button', `data-id="${esc(goal.id)}"`)}</div></article>`;
  };
  return `<section class="savings-total"><span>Total nas caixinhas</span><strong>${money(total)}</strong><p>${goals.length} caixinha(s) · ${targetTotal ? `metas somam ${money(targetTotal)}` : 'defina metas quando quiser'}${totalYield ? ` · estimativa de ${money(totalYield)} por mês` : ''}</p><small>Os rendimentos são uma estimativa mensal baseada na taxa anual cadastrada; não substituem o saldo informado pela instituição.</small></section><div class="section-heading"><div><h2>Suas caixinhas e metas</h2><p>Separe dinheiro para seus planos e acompanhe onde está guardado.</p></div>${btn(`${icon('plus')} Nova caixinha`, 'add-savings-goal', 'button primary')}</div>${goals.length ? `<div class="savings-grid">${goals.map(goalCard).join('')}</div>` : `<div class="empty-state">${icon('wallet')}<h3>Comece sua primeira caixinha</h3><p>Defina um objetivo, onde o dinheiro está guardado e, se quiser, a taxa de rendimento.</p>${btn('Criar caixinha', 'add-savings-goal', 'button primary')}</div>`}<p class="footnote">Adicionar valor registra uma aplicação manual. Isso não transfere dinheiro no banco nem reduz automaticamente o saldo financeiro do mês.</p>`;
}
function serasaView() {
  const debts = state.serasaDebts || [];
  const open = debts.filter(debt => debt.status === 'open');
  const negotiating = debts.filter(debt => debt.status === 'negotiating');
  const totalOpen = open.reduce((total, debt) => total + debt.amount, 0);
  const totalNegotiating = negotiating.reduce((total, debt) => total + debt.amount, 0);
  const debtRow = debt => `<article class="serasa-row ${debt.status === 'settled' ? 'is-settled' : ''}"><div class="income-symbol extra">${icon('list')}</div><div class="serasa-details"><strong>${esc(debt.creditor)}</strong><p>${debt.dueDate ? `Vencimento informado: ${shortDate(debt.dueDate)}/${debt.dueDate.slice(0, 4)}` : 'Sem data de vencimento informada'}${debt.note ? ` · ${esc(debt.note)}` : ''}</p>${badge(serasaStatusLabel[debt.status], debt.status === 'open' ? 'overdue' : debt.status === 'negotiating' ? 'pending' : 'paid')}</div><strong>${money(debt.amount)}</strong><div class="row-actions">${btn(icon('edit'), 'edit-serasa-debt', 'icon-button', `data-id="${esc(debt.id)}" aria-label="Editar dívida de ${esc(debt.creditor)}"`)}${btn(icon('trash'), 'delete-serasa-debt', 'icon-button danger-text', `data-id="${esc(debt.id)}" aria-label="Excluir dívida de ${esc(debt.creditor)}"`)}</div></article>`;
  return `<section class="stats serasa-stats" aria-label="Resumo das dívidas Serasa"><div class="stat featured negative"><div class="stat-label">${icon('list')} Em aberto</div><strong>${money(totalOpen)}</strong><span>${open.length} dívida(s) sem negociação</span></div><div class="stat"><div class="stat-label">Em negociação</div><strong>${money(totalNegotiating)}</strong><span>${negotiating.length} dívida(s) para acompanhar</span></div><div class="stat"><div class="stat-label">Quitadas</div><strong>${debts.filter(debt => debt.status === 'settled').length}</strong><span>Registros mantidos no histórico</span></div></section><div class="section-heading"><div><h2>Registros do Serasa</h2><p>Cadastre as dívidas consultadas para acompanhar valores e negociações. Estes registros não entram nas contas mensais automaticamente.</p></div>${btn(`${icon('plus')} Registrar dívida`, 'add-serasa-debt', 'button primary')}</div><section class="panel">${debts.length ? debts.map(debtRow).join('') : `<div class="empty-state">${icon('list')}<h3>Nenhuma dívida registrada</h3><p>Cadastre um credor e o valor atual exibido no Serasa.</p>${btn('Registrar dívida', 'add-serasa-debt', 'button primary')}</div>`}</section><p class="footnote">Os valores são informados por você. Confira propostas, descontos e valores para quitação diretamente no Serasa ou com o credor antes de tomar uma decisão.</p>`;
}
function salaryView() {
  const summary = salarySummary(state, month);
  const from = salaryRange?.from || shiftMonth(month, -11), to = salaryRange?.to || month;
  const period = salaryPeriod(state, from, to), timeline = period.timeline;
  const receivedInPeriod = period.received;
  const graphWidth = Math.max(420, timeline.length * 77 + 36);
  const max = Math.max(1, ...timeline.flatMap(item => [item.expected, item.received]));
  const bars = timeline.map((item, index) => {
    const x = 25 + index * 77, expectedHeight = item.expected / max * 160, receivedHeight = item.received / max * 160;
    const label = new Date(`${item.month}-01T12:00:00`).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
    const tooltipX = Math.max(5, Math.min(x - 70, graphWidth - 235));
    return `<a class="salary-month" href="#" data-action="salary-month" data-month="${item.month}" aria-label="${monthLabel(item.month)}: previsto ${money(item.expected)}, recebido ${money(item.received)}. Abrir detalhes."><rect class="salary-month-hit" x="${x - 8}" y="5" width="65" height="232"/><rect class="salary-bar-expected" x="${x}" y="${190 - expectedHeight}" width="22" height="${expectedHeight}" rx="3"/><rect class="salary-bar-received" x="${x + 25}" y="${190 - receivedHeight}" width="22" height="${receivedHeight}" rx="3"/><text x="${x + 24}" y="213" text-anchor="middle">${label}</text><text class="salary-chart-year" x="${x + 24}" y="231" text-anchor="middle">${item.month.slice(0, 4)}</text><svg class="salary-tooltip-layer" x="0" y="0" width="${graphWidth}" height="245" overflow="visible"><g class="salary-tooltip" transform="translate(${tooltipX} 8)" aria-hidden="true"><rect width="230" height="78" rx="8"/><text x="12" y="21">${monthLabel(item.month)}</text><text x="12" y="43">Recebido: ${money(item.received)}</text><text x="12" y="64">Previsto: ${money(item.expected)}</text></g></svg></a>`;
  }).join('');
  return `<form id="salary-period-filter" class="panel salary-period-filter" aria-label="Filtrar salários por período"><label class="field"><span>Mês inicial</span><input name="from" type="month" value="${from}" min="1000-01" max="9999-12" required></label><label class="field"><span>Mês final</span><input name="to" type="month" value="${to}" min="1000-01" max="9999-12" required></label><button type="submit" class="button primary">Aplicar período</button>${btn('Últimos 12 meses', 'reset-salary-period', 'button secondary')}<p class="form-error" role="alert" hidden></p></form>
    <section class="salary-period-total" aria-label="Total recebido no período selecionado"><span>Total recebido no período</span><strong data-salary-period-total>${money(receivedInPeriod)}</strong><p>${monthLabel(from)} a ${monthLabel(to)} · ${timeline.length} ${timeline.length === 1 ? 'mês selecionado' : 'meses selecionados'}</p><small>Soma dos salários confirmados nas competências selecionadas.</small></section>
    <section class="salary-hero" aria-label="Salário recebido na competência"><div><div class="eyebrow">DETALHE DO MÊS · ${esc(monthLabel(month))}</div><h2>Salário recebido no mês</h2><strong data-salary-received>${money(summary.received)}</strong><p>${summary.confirmedCount} recebimento(s) confirmado(s) por você.</p></div><span class="salary-hero-icon">${icon('wallet')}</span></section>
    <section class="stats salary-stats" aria-label="Resumo dos salários"><div class="stat"><div class="stat-label">Salário previsto no mês</div><strong>${money(summary.expected)}</strong><span>Salários e adiantamentos cadastrados</span></div><div class="stat"><div class="stat-label">Ainda sem confirmação</div><strong>${money(summary.unconfirmedAmount)}</strong><span>${summary.unconfirmedCount} recebimento(s) para conferir</span></div><div class="stat"><div class="stat-label">Recebido no período selecionado</div><strong>${money(receivedInPeriod)}</strong><span>${monthLabel(from)} a ${monthLabel(to)}</span></div></section>
    <section class="panel salary-chart-panel"><div class="section-heading"><div><h2>Seu salário ao longo dos meses</h2><p>${monthLabel(from)} a ${monthLabel(to)}. Passe o mouse para ver os valores; selecione um mês para abrir seus detalhes.</p></div></div><div class="salary-legend"><span><i class="salary-key-expected"></i>Previsto</span><span><i class="salary-key-received"></i>Recebido confirmado</span></div><div class="salary-chart-scroll" tabindex="0" aria-label="Gráfico de salários, role horizontalmente para ver todos os meses"><svg class="salary-chart" width="${graphWidth}" height="245" viewBox="0 0 ${graphWidth} 245" role="img" aria-labelledby="salary-chart-title salary-chart-desc"><title id="salary-chart-title">Salários previstos e recebidos em ${timeline.length} meses</title><desc id="salary-chart-desc">As barras comparam o previsto com os recebimentos confirmados. Os valores exatos estão na tabela abaixo.</desc><line x1="18" y1="190" x2="${graphWidth - 13}" y2="190"/>${bars}</svg></div>
    <details class="salary-history"><summary>Ver valores por mês</summary><div class="salary-table-scroll"><table><caption>Salários por competência</caption><thead><tr><th scope="col">Mês</th><th scope="col">Previsto</th><th scope="col">Recebido</th></tr></thead><tbody>${[...timeline].reverse().map(item => `<tr><th scope="row">${btn(monthLabel(item.month), 'salary-month', 'text-button', `data-month="${item.month}"`)}</th><td>${money(item.expected)}</td><td>${money(item.received)}</td></tr>`).join('')}</tbody></table></div></details></section>
    <div class="section-heading"><div><h2>Recebimentos de ${monthLabel(month)}</h2><p>Confirme o valor que entrou para atualizar seu histórico.</p></div>${btn(`${icon('plus')} Cadastrar salário`, 'add-income', 'button secondary')}</div>
    ${summary.items.length ? `<div class="panel">${summary.items.map(item => `<article class="salary-receipt"><div class="income-details"><strong>${esc(item.title)} ${demoBadge(item)}</strong><p>${item.receipt ? `Recebido em ${fullDate(item.receipt.date)}` : `Previsto para ${fullDate(item.expectedDate)}`}${item.archived ? ' · Cadastro de origem removido ou alterado' : ''}</p>${item.receipt ? badge('Recebido', 'paid') : badge('Sem confirmação', 'pending')}</div><strong>${money(item.receipt?.amount ?? item.expectedAmount)}</strong><div class="header-actions">${!item.archived ? btn('Excluir entrada', 'delete-income', 'text-button danger-text', `data-id="${esc(item.id)}" aria-label="Excluir entrada ${esc(item.title)}"`) : ''}${btn(item.receipt ? 'Editar recebimento' : 'Confirmar recebimento', 'salary-receipt', 'button secondary', `data-id="${esc(item.id)}"`)}${item.receipt ? btn('Desfazer', 'undo-salary-receipt', 'text-button danger-text', `data-id="${esc(item.id)}" aria-label="Desfazer recebimento de ${esc(item.title)}"`) : ''}</div></article>`).join('')}</div>` : `<div class="empty-state">${icon('wallet')}<h3>Seu salário em um só lugar</h3><p>Cadastre uma entrada do tipo Salário em Recebimentos. Ela aparecerá aqui para você confirmar o valor recebido.</p>${btn('Cadastrar salário', 'add-income', 'button primary')}</div>`}
    <p class="footnote">Esta tela considera somente entradas do tipo Salário, incluindo adiantamentos. Benefícios e entradas eventuais ficam em Recebimentos. O histórico é organizado pela competência selecionada; a data efetiva aparece em cada confirmação. Os valores confirmados ficam preservados mesmo se o cadastro mudar. O planejamento da Visão geral continua usando os valores previstos.</p>`;
}
function salaryReceiptDialog(id) {
  const item = salarySummary(state, month).items.find(item => item.id === id); if (!item) return;
  openDialog(item.receipt ? 'Editar salário recebido' : 'Confirmar salário recebido', `${esc(item.title)} · Competência: ${monthLabel(month)}`, `<div class="form-grid">${field('Valor recebido (R$)', input('amount', amountInput(item.receipt?.amount ?? item.expectedAmount), 'type="number" min="0" max="999999999.99" step="0.01" required inputmode="decimal"'))}${field('Data em que recebeu', input('receivedDate', formatLoanDate(item.receipt?.date || (item.expectedDate && item.expectedDate <= today ? item.expectedDate : today)), 'type="text" inputmode="numeric" maxlength="10" placeholder="DD/MM/AAAA" required'), 'Digite DD/MM/AAAA ou DDMMAAAA.')}</div><p class="form-hint">A confirmação vale somente para esta competência. Informe o valor que efetivamente entrou na sua conta.</p>`, 'salary-receipt', `data-id="${esc(id)}"`, 'Salvar recebimento');
}
function whatsappView() {
  const salaryExample = `salario; 2500,00; ${formatLoanDate(today)}`;
  return `<section class="panel whatsapp-intro"><h2>Lançamentos por mensagem</h2><p>Envie uma mensagem ao número de teste conectado e confira o lançamento aqui antes de salvar.</p><div class="header-actions">${badge(whatsapp.configured ? 'Receptor configurado' : 'Configuração pendente', whatsapp.configured ? 'paid' : 'pending')}${btn(whatsapp.loading ? 'Buscando…' : 'Buscar mensagens', 'refresh-whatsapp', 'button secondary', whatsapp.loading ? 'disabled' : '')}</div><p class="form-hint">O indicador informa apenas se as variáveis locais foram preenchidas; a conexão com a Meta precisa ser testada após configurar o webhook. Deixe o computador e o servidor ligados para receber.</p></section>
    <section class="panel whatsapp-intro"><h2>Teste agora no computador</h2><p>O simulador permite conferir o formato e salvar lançamentos enquanto você configura o WhatsApp.</p><form id="whatsapp-simulate">${field('Mensagem de teste', `<textarea name="message" maxlength="2000" required rows="3" placeholder="${esc(salaryExample)}"></textarea>`)}<p class="form-hint">Conta: conta; Luz; 180,50; ${formatLoanDate(dateInMonth(monthOf(today), 15))}<br>Salário recebido: ${esc(salaryExample)}<br>Também aceita: salario; Adiantamento; 1000,00; ${formatLoanDate(today)}</p><button type="submit" class="button primary">Preparar lançamento de teste</button><p class="form-error" role="alert" hidden></p></form></section>
    ${whatsapp.error ? `<p class="error-banner" role="alert">${esc(whatsapp.error)}</p>` : ''}
    <div class="section-heading"><div><h2>Mensagens para revisar</h2><p>Valores em reais, sem repetição mensal automática. O salário é registrado como recebido na data informada.</p></div></div>
    ${whatsapp.items.length ? whatsapp.items.map(message => {
      let draft, problem = '';
      try { draft = parseEntryMessage(message.text); if (draft.kind === 'salary' && draft.date > today) problem = 'Salário recebido não pode ter data futura.'; } catch (err) { problem = err.message; }
      const alreadySaved = state.whatsappImports?.includes(message.id);
      const candidates = draft?.kind === 'salary' ? salarySummary(state, monthOf(draft.date)).items.filter(item => !item.receipt) : [];
      return `<article class="panel whatsapp-message"><div class="header-actions">${badge(message.simulated ? 'Simulação local' : 'WhatsApp')}${alreadySaved ? badge('Já salvo neste navegador', 'paid') : ''}</div><p class="whatsapp-raw">${esc(message.text)}</p>${problem ? `<p class="inline-warning">${esc(problem)}</p>` : `<h3>${draft.kind === 'bill' ? 'Conta' : 'Salário recebido'}: ${esc(draft.title)}</h3><p><strong>${money(draft.amount)}</strong> · ${draft.kind === 'bill' ? 'Vencimento' : 'Recebido em'} ${fullDate(draft.date)}</p>${draft.kind === 'salary' && !alreadySaved ? `<label class="field"><span>Como registrar este salário?</span><select data-salary-match="${esc(message.id)}"><option value="">Criar uma entrada eventual de salário</option>${candidates.map(item => `<option value="${esc(item.id)}">Confirmar ${esc(item.title)} · previsto ${money(item.expectedAmount)}</option>`).join('')}</select><small>Se o salário já está cadastrado no mês, selecione-o para evitar duplicar a entrada.</small></label>` : ''}`}
      <div class="header-actions">${!problem ? btn(alreadySaved ? 'Finalizar mensagem já salva' : 'Salvar no meu sistema', 'import-whatsapp', 'button primary', `data-id="${esc(message.id)}"`) : ''}${btn('Dispensar mensagem', 'ignore-whatsapp', 'button secondary', `data-id="${esc(message.id)}"`)}</div></article>`;
    }).join('') : `<div class="empty-state"><h3>${whatsapp.loading ? 'Buscando mensagens' : 'Nenhuma mensagem pendente'}</h3><p>Use o simulador ou conecte o receptor para receber suas mensagens.</p></div>`}
    <details class="panel whatsapp-setup"><summary>Como conectar o WhatsApp de teste</summary><ol><li>Abra o guia <a href="https://whatsappbusiness.com/developers/developer-hub/" target="_blank" rel="noopener noreferrer">WhatsApp Business Platform</a> e configure um aplicativo Meta com número de teste.</li><li>Copie o arquivo .env.example para .env e preencha o segredo do aplicativo, o token de verificação, seu número autorizado e o ID do número de teste.</li><li>Inicie com <code>npm.cmd run start:whatsapp</code>.</li><li>Conecte um túnel HTTPS somente à porta 3001. No webhook da Meta, use a URL pública seguida de <code>/webhooks/whatsapp</code>, valide o token e assine o evento <code>messages</code>.</li><li>Envie um dos exemplos ao número de teste e clique em Buscar mensagens. O passo a passo está em <code>WHATSAPP.md</code> no projeto.</li></ol><p class="form-hint">Esta primeira versão recebe texto e permite revisão no painel. Não envia respostas, não processa áudio e não acessa conversas pessoais. Os lançamentos continuam no navegador usado para importar.</p></details>`;
}
async function loadWhatsAppInbox() {
  if (whatsapp.loading) return;
  whatsapp.loading = true; whatsapp.error = ''; if (view === 'whatsapp') render();
  try {
    const response = await fetch('/api/whatsapp/inbox', { headers: { 'X-MeuFluxo-Local': '1' }, cache: 'no-store' });
    if (!response.ok) throw new Error();
    const result = await response.json();
    whatsapp.items = [...whatsapp.items.filter(item => item.simulated), ...result.items];
    whatsapp.configured = result.configured; whatsapp.loaded = true;
  } catch { whatsapp.error = 'Não foi possível buscar mensagens. Reinicie o servidor atualizado e abra o sistema por localhost ou 127.0.0.1.'; }
  finally { whatsapp.loading = false; if (view === 'whatsapp') render(); }
}
async function finishWhatsAppMessage(id, status) {
  const message = whatsapp.items.find(item => item.id === id); if (!message) return;
  try {
    if (!message.simulated) {
      const response = await fetch('/api/whatsapp/ack', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-MeuFluxo-Local': '1' }, body: JSON.stringify({ id, status }) });
      if (!response.ok) throw new Error();
    }
    whatsapp.items = whatsapp.items.filter(item => item.id !== id);
    if (view === 'whatsapp') render();
  } catch { toast('O lançamento salvo foi preservado. Busque as mensagens e finalize novamente; ele não será duplicado neste navegador.'); }
}
function billsView(d) {
  const filtered = d.bills.filter(b => (statusFilter === 'all' || b.status === statusFilter) && `${b.title} ${b.category} ${b.note || ''}`.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')));
  return `<div class="section-heading"><div><h2>Contas de ${monthLabel(month)}</h2><p>O vencimento é da conta. O recebimento vinculado é de onde sai o dinheiro.</p></div><div class="header-actions">${btn('Gerenciar recorrências', 'manage-recurring', 'button secondary')}${btn(`${icon('plus')} Nova conta`, 'add-bill', 'button primary')}</div></div>
    <div class="filters"><label class="search-field">${icon('search')}<span class="sr-only">Buscar contas</span><input id="search" placeholder="Buscar conta, categoria ou observação" value="${esc(query)}"></label><label><span class="sr-only">Filtrar por situação</span><select id="status-filter"><option value="all">Todas as situações</option>${Object.entries(statusLabel).map(([v, l]) => `<option value="${v}" ${statusFilter === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label><span class="muted">${filtered.length} conta(s)</span></div>
    <div class="panel">${filtered.length ? filtered.map(b => billRow(b)).join('') : '<div class="empty-state"><h3>Nenhuma conta por aqui</h3><p>Adicione uma conta ou ajuste os filtros para continuar.</p></div>'}</div>`;
}
const fullDate = date => new Date(`${date}T12:00:00`).toLocaleDateString('pt-BR');
function loansView() {
  const allLoans = state.loans || [];
  const loans = allLoans.filter(loan => {
    const paid = loanProgress(loan, today).remainingCount === 0;
    return (loanStatusFilter === 'all' || (loanStatusFilter === 'paid' ? paid : !paid)) && (loanTypeFilter === 'all' || loan.kind === loanTypeFilter);
  }).sort((a, b) => (loanProgress(a, today).nextDate || '9999').localeCompare(loanProgress(b, today).nextDate || '9999') || a.institution.localeCompare(b.institution));
  const principal = loans.reduce((sum, loan) => sum + loan.principal, 0);
  const total = loans.reduce((sum, loan) => sum + loanTotals(loan).total, 0);
  const remaining = loans.reduce((sum, loan) => sum + loanProgress(loan, today).remaining, 0);
  const paidTotal = loans.reduce((sum, loan) => sum + loanProgress(loan, today).paid, 0);
  const filtered = loanStatusFilter !== 'all' || loanTypeFilter !== 'all';
  return `<div class="filters loan-filters" aria-label="Filtros de empréstimos"><label class="field"><span>Situação do empréstimo</span><select id="loan-status-filter">${[['all', 'Todos os empréstimos'], ['paid', 'Empréstimos pagos'], ['pending', 'Empréstimos pendentes']].map(([value, label]) => `<option value="${value}" ${loanStatusFilter === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label><label class="field"><span>Tipo de empréstimo</span><select id="loan-type-filter">${[['all', 'Todos os tipos'], ...Object.entries(loanTypes)].map(([value, label]) => `<option value="${value}" ${loanTypeFilter === value ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select></label><span class="muted" role="status" aria-live="polite">${loans.length} de ${allLoans.length} empréstimo(s)</span>${filtered ? btn('Limpar filtros', 'clear-loan-filters', 'text-button') : ''}</div>
  <section class="loan-balance" aria-label="Saldo restante dos empréstimos exibidos"><span>Total que falta pagar</span><strong>${money(remaining)}</strong><p>Soma das parcelas em aberto ${filtered ? 'dos contratos filtrados' : 'de todos os contratos'}.</p><small>Estimativa pelas parcelas; o valor de quitação antecipada deve ser consultado na instituição.</small></section><section class="stats loan-stats" aria-label="Resumo dos contratos de empréstimo">
    <div class="stat"><div class="stat-label">Contratos ${filtered ? 'filtrados' : 'cadastrados'}</div><strong>${loans.length}</strong><span>${filtered ? 'Contratos que correspondem aos filtros' : 'Todos os empréstimos registrados'}</span></div>
    <div class="stat"><div class="stat-label">Valor recebido</div><strong>${money(principal)}</strong><span>Soma dos valores emprestados</span></div>
    <div class="stat featured"><div class="stat-label">Total contratado em parcelas</div><strong>${money(total)}</strong><span>Inclui todas as parcelas, mesmo as já pagas</span></div>
    <div class="stat" data-loan-paid-total><div class="stat-label">${icon('check')} Total de parcelas pagas</div><strong>${money(paidTotal)}</strong><span>Inclui baixas manuais, iniciais e automáticas presumidas${filtered ? ' dos contratos filtrados' : ''}</span></div>
  </section><div class="section-heading"><div><h2>Seus empréstimos</h2><p>Contratos de todos os meses, organizados pela primeira parcela em aberto.</p></div></div>
  ${loans.length ? `<div class="receipt-grid loan-grid">${loans.map(loan => {
    const totals = loanTotals(loan);
    const progress = loanProgress(loan, today);
    return `<article class="panel loan-card"><div class="panel-heading"><div><div class="eyebrow">${loanTypes[loan.kind]}</div><h2>${esc(loan.institution)}</h2></div><div class="row-actions">${btn(icon('edit'), 'edit-loan', 'icon-button', `data-id="${esc(loan.id)}" aria-label="Editar empréstimo de ${esc(loan.institution)}"`)}${btn(icon('trash'), 'delete-loan', 'icon-button danger-text', `data-id="${esc(loan.id)}" aria-label="Excluir empréstimo de ${esc(loan.institution)}"`)}</div></div>
      <div class="loan-card-balance"><span>Falta pagar em parcelas</span><strong>${money(progress.remaining)}</strong><small>${progress.paidCount} de ${loan.installmentCount} parcelas pagas · ${progress.remainingCount} em aberto</small></div>
      <dl class="loan-details"><div><dt>Contratação</dt><dd>${fullDate(loan.contractedDate)}</dd></div><div><dt>Primeira parcela</dt><dd>${fullDate(loan.firstInstallmentDate)}</dd></div><div><dt>Valor recebido</dt><dd>${money(loan.principal)}</dd></div><div><dt>Parcelamento ${loanInterval(loan) === 12 ? 'anual' : 'mensal'}</dt><dd>${loan.kind === 'fgts' ? `${loan.installmentCount} parcelas com valores individuais` : `${loan.installmentCount} × ${money(loan.installmentAmount)}`}</dd></div><div><dt>Total contratado</dt><dd>${money(totals.total)}</dd></div><div><dt>Diferença sobre o recebido</dt><dd>${money(totals.difference)}</dd></div><div><dt>Taxa de juros informada</dt><dd>${loan.interestRate === null ? 'Não informada' : `${esc(loan.interestRate.toLocaleString('pt-BR'))}% ${loan.interestPeriod === 'monthly' ? 'ao mês' : 'ao ano'}`}</dd></div><div><dt>Próxima parcela em aberto</dt><dd>${progress.nextDate ? fullDate(progress.nextDate) : 'Todas as parcelas pagas'}</dd></div></dl>
      <p class="footnote">${automaticLoan(loan) ? 'Baixa automática presumida após o vencimento, sem consulta ao banco. Corrija no histórico se o desconto não ocorrer. Não desconta novamente do saldo mensal.' : 'Parcelas lançadas em Contas e dívidas. Confirme o pagamento por lá ou neste histórico.'}</p>
      ${progress.nextDate && progress.nextDate < today ? '<p class="inline-warning">Há parcelas vencidas em aberto.</p>' : ''}
      ${btn('Ver parcelas e pagamentos', 'loan-payments', 'button secondary', `data-id="${esc(loan.id)}"`)}
    </article>`;
  }).join('')}</div>` : allLoans.length ? `<div class="empty-state"><h3>Nenhum empréstimo corresponde aos filtros</h3><p>Altere a situação ou o tipo para ver outros contratos.</p>${btn('Limpar filtros', 'clear-loan-filters', 'button secondary')}</div>` : `<div class="empty-state">${icon('wallet')}<h3>Seu primeiro empréstimo, organizado</h3><p>Cadastre a instituição, os valores e as datas para acompanhar o contrato.</p>${btn('Cadastrar empréstimo', 'add-loan', 'button primary')}</div>`}
  <p class="footnote">Pagos: todas as parcelas baixadas. Pendentes: pelo menos uma parcela em aberto, inclusive vencida. Os quadros de valores acompanham os filtros selecionados.</p>
  <p class="footnote">A baixa de uma parcela reduz o saldo restante e atualiza a próxima parcela. O saldo inclui juros já embutidos nas parcelas, sem calcular descontos para quitação antecipada. Cadastros antigos de empréstimo pessoal começam sem pagamentos confirmados: ajuste as parcelas já pagas ou use o histórico.</p>`;
}
function loanDialog(id) {
  const loan = (state.loans || []).find(item => item.id === id) || { institution: '', kind: 'normal', contractedDate: today, firstInstallmentDate: '', nextInstallmentDate: '', principal: 0, installmentAmount: 0, installmentCount: '', interestRate: null, interestPeriod: 'monthly' };
  const amountAttrs = 'type="number" min="0.01" max="999999999.99" step="0.01" required inputmode="decimal"';
  const dateAttrs = 'type="text" inputmode="numeric" maxlength="10" placeholder="DD/MM/AAAA" required';
  openDialog(id ? 'Editar empréstimo' : 'Novo empréstimo', 'Registre os valores e as datas do seu contrato.', `
    ${field('Instituição', input('institution', loan.institution, 'required maxlength="80" placeholder="Ex.: banco ou financeira"'))}
    ${field('Tipo de empréstimo', select('kind', Object.entries(loanTypes), loan.kind))}
    <div class="form-grid">${field('Data da contratação', input('contractedDate', formatLoanDate(loan.contractedDate), dateAttrs), 'Digite DD/MM/AAAA ou DDMMAAAA.')}${field('Data da primeira parcela', input('firstInstallmentDate', formatLoanDate(loan.firstInstallmentDate), dateAttrs), 'Digite DD/MM/AAAA ou DDMMAAAA.')}</div>
    <div class="form-grid">${field('Valor recebido (R$)', input('principal', loan.principal ? amountInput(loan.principal) : '', amountAttrs))}<div data-fixed-installment>${field('Valor de cada parcela (R$)', input('installmentAmount', loan.installmentAmount ? amountInput(loan.installmentAmount) : '', amountAttrs))}</div></div>
    <div class="form-grid">${field('Quantidade de parcelas', input('installmentCount', loan.installmentCount, 'type="number" min="1" max="1200" step="1" required inputmode="numeric"'))}${field('Total do empréstimo em parcelas', '<output name="total" class="loan-output">—</output>', 'FGTS: soma dos valores individuais. Demais tipos: valor × quantidade.')}</div>
    <section data-fgts-section hidden class="recurrence-box" aria-label="Valores das parcelas do FGTS"><h3>Valores de cada parcela</h3><p class="form-hint">Informe a quantidade acima para gerar os campos. Preencha os valores conforme o contrato. Parcelas com registro individual mantêm o valor do histórico.</p><div data-fgts-installments class="form-grid"></div></section>
    <div class="form-grid">${field('Frequência das parcelas', select('installmentInterval', [[1, 'Mensal'], [12, 'Anual']], loanInterval(loan)), 'Confira a frequência no contrato, principalmente no FGTS.')}${field('Parcelas iniciais já pagas', input('initialPaidCount', loan.initialPaidCount || 0, 'type="number" min="0" max="1200" step="1" required'), 'Quantidade de parcelas pagas desde a primeira. Ajustes individuais do histórico têm prioridade.')}</div>
    ${field('Recebimento para pagar (empréstimo pessoal)', select('incomeId', [['', 'Sem vínculo'], ...state.incomes.filter(item => item.kind !== 'benefit' || item.cashable).map(item => [item.id, item.title]), ...(loan.incomeId && !state.incomes.some(item => item.id === loan.incomeId) ? [[loan.incomeId, 'Recebimento indisponível']] : [])], loan.incomeId || ''), 'Vincula as parcelas pessoais ao dinheiro deste recebimento nas contas de cada mês.')}
    <p class="range-summary" data-loan-summary role="status" aria-live="polite">Informe os valores para calcular o total.</p>
    <div class="form-grid">${field('Taxa de juros (%) — opcional', input('interestRate', loan.interestRate ?? '', 'type="number" min="0" max="1000" step="0.0001" inputmode="decimal"'))}${field('Período dos juros', select('interestPeriod', [['monthly', 'Ao mês'], ['yearly', 'Ao ano']], loan.interestPeriod))}</div>
    <div class="form-grid">${field('Próxima parcela em aberto', '<output name="nextInstallmentDate" class="loan-output">—</output>')}${field('Falta pagar em parcelas', '<output name="remaining" class="loan-output">—</output>')}</div>
    <p class="form-hint">Trabalhador e FGTS: baixa presumida no dia seguinte ao vencimento, com correção pelo histórico. Pessoal: pagamento confirmado em Contas e dívidas. A taxa de juros é informativa. Alterar datas e valores atualiza parcelas sem registro individual; parcelas registradas mantêm seus valores e datas.</p>`, 'loan', `data-id="${esc(id || '')}"`, id ? 'Salvar empréstimo' : 'Adicionar empréstimo');
  updateConditionalFields();
}
function loanPaymentsDialog(id) {
  const loan = (state.loans || []).find(item => item.id === id); if (!loan) return;
  const progress = loanProgress(loan, today);
  openDialog('Parcelas e pagamentos', esc(loan.institution), `<p>${progress.paidCount} de ${loan.installmentCount} pagas · Falta pagar: <strong>${money(progress.remaining)}</strong></p><p class="form-hint">A baixa automática é presumida pela data, sem confirmação bancária. Você pode marcar uma parcela como pendente se o desconto não ocorrer; ela continuará em aberto até você confirmar o pagamento.</p>${progress.schedule.map(item => `<article class="loan-payment-row"><div><strong>Parcela ${item.number}/${loan.installmentCount} · ${money(item.amount)}</strong><p>${fullDate(item.dueDate)} · ${item.automatic ? 'Paga automaticamente (presumida)' : statusLabel[item.status]}</p></div>${btn(item.paid ? 'Marcar pendente' : 'Marcar paga', 'toggle-loan-payment', 'button secondary', `data-id="${esc(id)}" data-number="${item.number}" aria-label="${item.paid ? 'Marcar pendente' : 'Marcar paga'}: parcela ${item.number} de ${esc(loan.institution)}" aria-pressed="${item.paid}"`)}</article>`).join('')}`, 'manager');
}
function render() {
  today = localDate();
  const focus = app.contains(document.activeElement) ? document.activeElement.closest('[data-action]')?.dataset : null;
  const focusedAction = focus ? { action: focus.action, id: focus.id } : null;
  const d = dashboard(state, month);
  const hasDemo = [...state.incomes, ...state.bills].some(i => i.demo);
  app.innerHTML = `<aside class="sidebar"><a class="brand" href="#" data-action="overview"><span class="brand-symbol">${icon('wallet')}</span>meu<span>fluxo</span><span class="brand-dot">.</span></a><div class="workspace-label">SEU ESPAÇO FINANCEIRO</div><nav aria-label="Navegação principal">${[['overview', 'grid', 'Visão geral'], ['incomes', 'wallet', 'Recebimentos'], ['salaries', 'arrow', 'Salários'], ['bills', 'list', 'Contas e dívidas'], ['loans', 'wallet', 'Empréstimos'], ['serasa', 'list', 'Dívidas Serasa'], ['savings', 'wallet', 'Caixinhas e metas'], ['plans', 'check', 'Planejamento'], ['whatsapp', 'list', 'WhatsApp']].map(([v, i, label]) => btn(`${icon(i)}<span>${label}</span>${v === view ? '<span class="nav-dot"></span>' : ''}`, v, `nav-item ${v === view ? 'active' : ''}`, v === view ? 'aria-current="page"' : '')).join('')}</nav><div class="sidebar-note">${icon('shield')}<strong>Seu dinheiro, sua privacidade.</strong><p>Dados salvos somente neste navegador. Sem conexão com bancos.</p><span>MEU FLUXO · VERSÃO LOCAL</span></div></aside>
    <div class="main-shell"><header class="topbar"><span>Organização hoje. <strong>Tranquilidade amanhã.</strong></span><span class="local-status">${icon('shield')} Armazenamento local</span></header>
    <main id="main"><div class="page-heading"><div><div class="eyebrow">PLANEJE COM CLAREZA</div><h1>${view === 'overview' ? 'Um novo olhar para o seu dinheiro' : view === 'incomes' ? 'Tudo começa com o que entra' : view === 'salaries' ? 'Seu salário, de perto' : view === 'whatsapp' ? 'Seu financeiro por mensagem' : view === 'loans' ? 'Seus empréstimos, com clareza' : view === 'serasa' ? 'Dívidas, com visibilidade' : view === 'savings' ? 'Seu dinheiro, com propósito' : view === 'plans' ? 'Seus planos, no lugar certo' : 'Cada conta no seu lugar'}<span class="heading-dot">.</span></h1><p>${view === 'overview' ? 'Organize suas entradas, cuide das contas e acompanhe o que sobra.' : view === 'loans' ? 'Acompanhe instituições, parcelas e valores dos seus contratos.' : view === 'salaries' ? 'Veja quanto recebeu e acompanhe sua evolução mês a mês.' : view === 'serasa' ? 'Registre valores consultados e acompanhe suas negociações em um só lugar.' : view === 'savings' ? 'Crie metas, acompanhe o que já guardou e estime o rendimento das suas caixinhas.' : view === 'plans' ? 'Organize compras e tarefas para transformar intenção em ação.' : 'Um planejamento que acompanha o seu jeito de receber.'}</p></div></div>
    ${error ? `<div class="error-banner" role="alert">${esc(error)} Recarregue a página após corrigir o problema.</div>` : ''}
    ${hasDemo ? `<div class="demo-banner"><span><strong>Você está explorando uma demonstração.</strong> Os registros com “Demo” são fictícios.</span>${btn('Remover demonstração', 'clear-demo', 'text-button')}</div>` : ''}
    <div class="month-toolbar">${view === 'whatsapp' ? '<span class="muted">Contas e salários por mensagem</span>' : view === 'loans' ? '<span class="muted">Todos os contratos</span>' : view === 'serasa' ? '<span class="muted">Valores registrados manualmente</span>' : view === 'savings' ? '<span class="muted">Valores informados manualmente</span>' : view === 'plans' ? '<span class="muted">Compras e tarefas para acompanhar</span>' : `<div class="month-picker">${btn(icon('chevron', 'rotate'), 'prev-month', 'icon-button', 'aria-label="Mês anterior"')}<h2 aria-live="polite">${monthLabel(month)}</h2>${btn(icon('chevron'), 'next-month', 'icon-button', 'aria-label="Próximo mês"')}${month !== monthOf(today) ? btn('Mês atual', 'current-month', 'text-button') : badge('Mês atual', 'current')}</div>`}${view === 'whatsapp' ? '' : view === 'loans' ? btn(`${icon('plus')} Novo empréstimo`, 'add-loan', 'button primary') : view === 'serasa' ? btn(`${icon('plus')} Registrar dívida`, 'add-serasa-debt', 'button primary') : view === 'salaries' ? btn(`${icon('plus')} Cadastrar salário`, 'add-income', 'button primary') : view === 'savings' ? btn(`${icon('plus')} Nova caixinha`, 'add-savings-goal', 'button primary') : view === 'plans' ? btn(`${icon('plus')} Novo item`, 'add-plan', 'button primary') : btn(`${icon('plus')} Nova conta`, 'add-bill', 'button primary')}</div>
    ${view === 'overview' ? overview(d) : view === 'incomes' ? incomeView(d) : view === 'loans' ? loansView() : view === 'salaries' ? salaryView() : view === 'serasa' ? serasaView() : view === 'savings' ? savingsView() : view === 'plans' ? plansView() : view === 'whatsapp' ? whatsappView() : billsView(d)}
    <footer class="footer"><span>${icon('shield')} Seus dados ficam neste dispositivo e navegador.</span><span>${view === 'loans' ? 'Valores dos contratos cadastrados' : view === 'salaries' ? `Salários · ${monthLabel(month)}` : `Valores previstos · ${monthLabel(month)}`}</span></footer></main></div>`;
  if (focusedAction) [...app.querySelectorAll('[data-action]')].find(el => el.dataset.action === focusedAction.action && el.dataset.id === focusedAction.id)?.focus({ preventScroll: true });
}
const field = (label, input, help = '') => `<label class="field"><span>${label}</span>${input}${help ? `<small>${help}</small>` : ''}</label>`;
const input = (name, value = '', extra = '') => `<input name="${name}" value="${esc(value)}" ${extra}>`;
const select = (name, options, selected) => `<select name="${name}">${options.map(([v, label]) => `<option value="${esc(v)}" ${String(selected) === String(v) ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>`;
const check = (name, label, checked = false) => `<label class="checkbox-field"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}><span>${label}</span></label>`;
function openDialog(title, subtitle, content, form = 'editor', attrs = '', submit = 'Salvar alterações', danger = false) {
  const opener = document.activeElement?.closest('[data-action]');
  if (opener && app.contains(opener)) dialogOpener = { action: opener.dataset.action, id: opener.dataset.id };
  dialog.innerHTML = `<form data-form="${form}" ${attrs}><div class="modal-header"><div><h2 id="dialog-title">${title}</h2><p>${subtitle}</p></div>${btn(icon('close'), 'close-dialog', 'icon-button', 'aria-label="Fechar janela"')}</div><div class="modal-body">${content}<p class="form-error" role="alert" hidden></p></div><div class="modal-footer">${btn('Cancelar', 'close-dialog', 'button secondary')}<button type="submit" class="button ${danger ? 'danger' : 'primary'}">${submit}</button></div></form>`;
  if (form === 'manager') dialog.querySelector('.modal-footer').innerHTML = btn('Concluir', 'close-dialog', 'button primary');
  if (!dialog.open) dialog.showModal();
}
function recurringManager() {
  const bills = state.bills.filter(b => b.recurring);
  openDialog('Gerenciar recorrências', 'Todas as contas recorrentes, inclusive as que não aparecem no mês selecionado.', bills.length ? bills.map(b => `<article class="recurring-item"><strong>${esc(b.title)} ${demoBadge(b)}</strong><p>${money(b.amount)} · Desde ${monthLabel(monthOf(b.startDate))}<br>${b.durationMonths ? `Último mês previsto: ${monthLabel(shiftMonth(monthOf(b.startDate), Math.floor((b.durationMonths - 1) / b.interval) * b.interval))}` : '<span class="inline-warning">Sem data final: repete nos próximos anos</span>'}</p><div class="header-actions">${btn('Definir início e fim', 'recurring-period', 'button secondary', `data-id="${esc(b.id)}"`)}${btn('Remover / restaurar meses', 'recurring-range', 'button secondary', `data-id="${esc(b.id)}"`)}${btn('Excluir toda', 'recurring-delete', 'button secondary danger-text', `data-id="${esc(b.id)}"`)}</div></article>`).join('') : '<p>Nenhuma conta recorrente cadastrada.</p>', 'manager');
}
function recurringPeriodDialog(id) {
  const b = state.bills.find(b => b.id === id && b.recurring); if (!b) return;
  openDialog('Definir início e fim', esc(b.title), `<div class="form-grid">${field('Primeiro mês', input('from', monthOf(b.startDate), 'type="month" required min="1000-01" max="9999-12"'))}${field('Último mês (opcional)', input('to', b.durationMonths ? shiftMonth(monthOf(b.startDate), b.durationMonths - 1) : '', 'type="month" min="1000-01" max="9999-12"'))}</div><p>Deixe o último mês vazio somente se a conta não tiver prazo para acabar. O período inclui os dois meses informados e respeita a frequência cadastrada.</p><p>Contas pendentes fora do período deixam de aparecer. Pagamentos já registrados são preservados. Para remover também pagamentos antigos, use “Remover / restaurar meses”.</p>${btn('Voltar às recorrências', 'manage-recurring', 'text-button')}`, 'recurring-period', `data-id="${esc(id)}"`, 'Salvar período');
}
function recurringRangeDialog(id) {
  const b = state.bills.find(b => b.id === id && b.recurring); if (!b) return;
  const first = monthOf(b.startDate), previous = shiftMonth(monthOf(today), -1);
  openDialog('Remover ou restaurar meses', esc(b.title), `${field('O que fazer?', select('mode', [['remove', 'Remover lançamentos do período'], ['restore', 'Restaurar meses removidos']], 'remove'))}<div class="form-grid">${field('Do mês', input('from', first, 'type="month" required min="1000-01" max="9999-12"'))}${field('Até o mês', input('to', first > previous ? first : previous, 'type="month" required min="1000-01" max="9999-12"'))}</div>${check('includePaid', 'Remover também contas já pagas (altera os totais do histórico)')}<p class="range-summary" data-range-summary role="status" aria-live="polite"></p><p>Os meses fora deste intervalo permanecem como estão. Você pode restaurar os meses removidos por esta opção; eles reaparecem se estiverem dentro do período da recorrência.</p>${btn('Voltar às recorrências', 'manage-recurring', 'text-button')}`, 'recurring-range', `data-id="${esc(id)}"`, 'Aplicar ao período');
  updateConditionalFields();
}
function recurringDeleteDialog(id) {
  const b = state.bills.find(b => b.id === id && b.recurring); if (!b) return;
  openDialog('Excluir toda a recorrência?', esc(b.title), '<p>Isso remove esta conta de todos os meses e anos, inclusive pagamentos registrados e meses removidos. Esta exclusão não pode ser desfeita.</p><p>Para corrigir só o prazo ou alguns meses, volte ao gerenciador.</p>' + btn('Voltar às recorrências', 'manage-recurring', 'text-button'), 'recurring-delete', `data-id="${esc(id)}"`, 'Excluir de todos os meses', true);
}
function incomeDialog(id, kind = 'salary') {
  const i = state.incomes.find(x => x.id === id) || { title: '', amount: 0, day: 5, recurring: false, kind, startMonth: month, date: dateInMonth(month, 5) };
  openDialog(id ? 'Editar entrada' : 'Nova entrada', 'Registre quando o dinheiro ou benefício chega para você.', `
    ${field('Descrição', input('title', i.title, 'required maxlength="80" placeholder="Ex.: Salário, comissão, vale-alimentação"'))}
    <div class="form-grid">${field('Tipo de entrada', select('kind', Object.entries(kindLabel), i.kind))}${field('Valor previsto (R$)', input('amount', amountInput(i.amount), 'type="number" min="0.01" max="999999999.99" step="0.01" required inputmode="decimal"'))}</div>
    ${check('recurring', 'Repete todos os meses', i.recurring)}
    <div data-recurring-fields class="form-grid" ${!i.recurring ? 'hidden' : ''}>${field('Dia do recebimento', input('day', i.day || Number(i.date?.slice(8)), 'type="number" min="1" max="31" step="1"'), 'Se o dia não existir, usamos o último dia do mês.')}${field('A partir do mês', input('startMonth', i.startMonth || monthOf(i.date), 'type="month"'))}</div>
    <div data-once-fields ${i.recurring ? 'hidden' : ''}>${field('Data prevista', input('date', i.date || dateInMonth(month, i.day), 'type="date"'))}</div>
    <div data-benefit-fields ${i.kind !== 'benefit' ? 'hidden' : ''} class="benefit-hint">${check('cashable', 'Este benefício pode pagar contas em dinheiro', i.cashable)}<small>Deixe desmarcado para vale-alimentação e benefícios de uso específico. Eles serão exibidos separadamente.</small></div>
    ${id ? '<p class="form-hint">Alterações em entradas mensais valem para todos os meses da configuração, inclusive os anteriores.</p>' : ''}`,
    'income', `data-id="${esc(id || '')}"`, id ? 'Salvar entrada' : 'Adicionar entrada');
  updateConditionalFields();
}
function planDialog(id) {
  const item = (state.plans || []).find(plan => plan.id === id) || { title: '', kind: 'purchase', amount: null, priority: 'medium', plannedFor: '' };
  openDialog(id ? 'Editar item' : 'Novo item', 'Organize uma compra ou tarefa para não deixar nada passar.', `
    ${field('Nome', input('title', item.title, 'required maxlength="120" placeholder="Ex.: Comprar tênis ou agendar consulta"'))}
    <div class="form-grid">${field('Tipo', select('kind', Object.entries(planKindLabel), item.kind))}${field('Prioridade', select('priority', Object.entries(planPriorityLabel), item.priority))}</div>
    <div class="form-grid">${field('Valor estimado (R$) — opcional', input('amount', item.amount ? amountInput(item.amount) : '', 'type="number" min="0.01" max="999999999.99" step="0.01" inputmode="decimal" placeholder="Para compras"'))}${field('Planeja para quando? — opcional', input('plannedFor', item.plannedFor || '', 'type="date"'))}</div>
    <p class="form-hint">Use o valor para compras quando quiser acompanhar quanto pretende gastar. Para tarefas, ele pode ficar vazio.</p>`,
    'plan', `data-id="${esc(id || '')}"`, id ? 'Salvar item' : 'Adicionar item');
}
function removePlanDialog(id) {
  const item = (state.plans || []).find(plan => plan.id === id); if (!item) return;
  openDialog('Excluir item?', esc(item.title), '<p>Este item será removido da sua lista de planejamento. Esta ação não pode ser desfeita.</p>', 'delete-plan', `data-id="${esc(id)}"`, 'Excluir item', true);
}
function savingsGoalDialog(id) {
  const goal = savingsGoals().find(item => item.id === id) || { title: '', targetAmount: null, institution: '', yieldAnnualRate: null };
  openDialog(id ? 'Editar caixinha' : 'Nova caixinha', 'Defina onde o dinheiro está guardado e qual objetivo você quer alcançar.', `
    ${field('Nome da caixinha ou meta', input('title', goal.title, 'required maxlength="100" placeholder="Ex.: Entrada da minha moto"'))}
    ${field('Instituição onde está guardado', input('institution', goal.institution, 'required maxlength="100" placeholder="Ex.: banco, carteira ou corretora"'))}
    <div class="form-grid">${field('Valor da meta (R$) — opcional', input('targetAmount', goal.targetAmount ? amountInput(goal.targetAmount) : '', 'type="number" min="0.01" max="999999999.99" step="0.01" inputmode="decimal" placeholder="Sem valor definido"'))}${field('Rendimento ao ano (%) — opcional', input('yieldAnnualRate', goal.yieldAnnualRate ?? '', 'type="number" min="0" max="1000" step="0.0001" inputmode="decimal" placeholder="Ex.: 10,50"'))}</div>
    <p class="form-hint">O rendimento é apenas uma estimativa: informe a taxa anual que sua instituição mostra. A caixinha não é conectada ao banco.</p>`,
    'savings-goal', `data-id="${esc(id || '')}"`, id ? 'Salvar caixinha' : 'Criar caixinha');
}
function savingsDepositDialog(goalId, incomeId = '') {
  const goal = savingsGoals().find(item => item.id === goalId); if (!goal) return;
  const income = state.incomes.find(item => item.id === incomeId);
  openDialog('Adicionar valor à caixinha', `${esc(goal.title)} · ${esc(goal.institution)}`, `
    ${field('Valor guardado (R$)', input('amount', '', 'type="number" min="0.01" max="999999999.99" step="0.01" required inputmode="decimal"'))}
    ${field('Data do lançamento', input('date', today, 'type="date" required'))}
    ${income ? `<p class="form-hint">Origem selecionada: <strong>${esc(income.title)}</strong>. Este registro é apenas para organização; ele não altera o valor previsto da entrada.</p>` : '<p class="form-hint">Você também pode registrar valores que não vieram de uma entrada cadastrada.</p>'}`,
    'savings-deposit', `data-goal-id="${esc(goalId)}" data-income-id="${esc(incomeId)}"`, 'Adicionar valor');
}
function savingsDepositsDialog(goalId) {
  const goal = savingsGoals().find(item => item.id === goalId); if (!goal) return;
  const deposits = savingsDeposits().filter(item => item.goalId === goalId).sort((a, b) => b.date.localeCompare(a.date));
  openDialog('Lançamentos da caixinha', esc(goal.title), deposits.length ? deposits.map(deposit => `<article class="loan-payment-row"><div><strong>${money(deposit.amount)}</strong><p>${shortDate(deposit.date)}/${deposit.date.slice(0, 4)}${deposit.incomeId ? ' · Vindo de um recebimento cadastrado' : ''}</p></div>${btn(icon('trash'), 'delete-savings-deposit', 'icon-button danger-text', `data-id="${esc(deposit.id)}" aria-label="Excluir lançamento de ${money(deposit.amount)}"`)}</article>`).join('') : '<p>Nenhum valor lançado nesta caixinha.</p>', 'manager');
}
function deleteSavingsGoalDialog(id) {
  const goal = savingsGoals().find(item => item.id === id); if (!goal) return;
  openDialog('Excluir caixinha?', esc(goal.title), '<p>A caixinha e todos os valores lançados nela serão removidos. Esta ação não pode ser desfeita.</p>', 'delete-savings-goal', `data-id="${esc(id)}"`, 'Excluir caixinha', true);
}
function serasaDebtDialog(id) {
  const debt = (state.serasaDebts || []).find(item => item.id === id) || { creditor: '', amount: 0, status: 'open', dueDate: '', note: '' };
  openDialog(id ? 'Editar dívida Serasa' : 'Registrar dívida Serasa', 'Registre o valor que você consultou. Você poderá atualizar quando houver uma proposta ou quitação.', `
    ${field('Credor ou empresa', input('creditor', debt.creditor, 'required maxlength="100" placeholder="Ex.: banco, loja ou operadora"'))}
    <div class="form-grid">${field('Valor atual exibido (R$)', input('amount', debt.amount ? amountInput(debt.amount) : '', 'type="number" min="0.01" max="999999999.99" step="0.01" required inputmode="decimal"'))}${field('Situação', select('status', Object.entries(serasaStatusLabel), debt.status))}</div>
    ${field('Data de vencimento — opcional', input('dueDate', debt.dueDate || '', 'type="date"'))}
    ${field('Observações — opcional', `<textarea name="note" maxlength="500" rows="3" placeholder="Ex.: proposta recebida, número de parcelas ou prazo">${esc(debt.note || '')}</textarea>`)}
    <p class="form-hint">Atualize o valor conforme a consulta mais recente. O sistema não consulta nem envia dados ao Serasa.</p>`,
    'serasa-debt', `data-id="${esc(id || '')}"`, id ? 'Salvar dívida' : 'Registrar dívida');
}
function deleteSerasaDebtDialog(id) {
  const debt = (state.serasaDebts || []).find(item => item.id === id); if (!debt) return;
  openDialog('Excluir dívida registrada?', esc(debt.creditor), '<p>Este registro será removido apenas deste sistema. Isso não altera informações no Serasa ou junto ao credor.</p>', 'delete-serasa-debt', `data-id="${esc(id)}"`, 'Excluir registro', true);
}
function billDialog(id, incomeId = '') {
  const b = dashboard(state, month).bills.find(x => x.id === id) || { title: '', amount: 0, dueDate: dateInMonth(month, 10), startDate: dateInMonth(month, 10), category: 'Outros', recurring: false, interval: 1, incomeId, status: 'pending' };
  const incomes = dashboard(state, month).incomes.filter(i => i.cash);
  const choices = [['', 'Sem vínculo por enquanto'], ...incomes.map(i => [i.id, `${i.title} · ${shortDate(i.date)} · ${money(i.amount)}`])];
  if (b.incomeId && !incomes.some(i => i.id === b.incomeId)) choices.push([b.incomeId, 'Recebimento indisponível neste mês']);
  openDialog(id ? 'Editar conta' : 'Nova conta', `Competência: ${monthLabel(month)}. O pagamento é registrado somente neste mês.`, `
    ${id && b.recurring ? field('Aplicar alterações', select('scope', [['month', 'Somente esta conta neste mês'], ['series', 'Toda a recorrência (meses sem ajustes próprios)']], 'month')) : ''}
    ${field('Conta ou credor', input('title', b.title, 'required maxlength="80" placeholder="Ex.: Aluguel, energia ou cartão"'))}
    <div class="form-grid">${field('Valor (R$)', input('amount', amountInput(b.amount), 'type="number" min="0.01" max="999999999.99" step="0.01" required inputmode="decimal"'))}${field('Vencimento real', input('dueDate', b.dueDate, `type="date" required min="${month}-01" max="${dateInMonth(month, 31)}"`))}</div>
    ${field('Categoria', select('category', categories.map(c => [c, c]), b.category))}
    ${field('Usar o dinheiro de', select('incomeId', choices, b.incomeId), 'Vincular não altera o vencimento. Benefícios separados não aparecem aqui.')}
    <p class="inline-warning" data-funding-warning hidden>Este recebimento chega depois do vencimento. Revise seu planejamento para evitar atraso.</p>
    <div class="recurrence-box" data-series-fields>${check('recurring', 'Conta recorrente', b.recurring)}<div data-recurring-fields ${!b.recurring ? 'hidden' : ''}><div class="form-grid">${field('Frequência', select('interval', [[1, 'Mensal'], [2, 'A cada 2 meses'], [3, 'Trimestral'], [6, 'Semestral'], [12, 'Anual']], b.interval))}${field('Tipo de valor', select('variable', [['false', 'Fixo'], ['true', 'Variável (estimativa)']], String(Boolean(b.variable))))}</div>${field('Repetir por quantos meses? (opcional)', input('durationMonths', b.durationMonths || '', 'type="number" min="1" max="1200" step="1" inputmode="numeric" placeholder="Ex.: 12"'), `Deixe vazio para repetir sem prazo. O primeiro mês conta: ${monthLabel(monthOf(b.startDate))}. Com frequência mensal, 12 meses geram 12 contas. Nas outras frequências, só há cobranças nas datas previstas dentro desse período. Pagamentos já registrados são preservados.`)}<p class="form-hint">O valor variável é uma estimativa. Ajuste cada mês quando o valor real chegar. Cada competência tem seu próprio pagamento.</p></div></div>
    ${field('Situação neste mês', select('status', Object.entries(statusLabel), b.status))}
    ${field('Observações (opcional)', `<textarea name="note" maxlength="500" rows="2" placeholder="Algo que você queira lembrar">${esc(b.note || '')}</textarea>`)}
    ${id && b.recurring ? `<p class="form-hint">Recorrência iniciada em ${shortDate(b.startDate)}/${b.startDate.slice(0, 4)}. Editar toda a recorrência preserva o mês inicial e os ajustes individuais já salvos.</p>` : ''}`,
    'bill', `data-id="${esc(id || '')}"`, id ? 'Salvar conta' : 'Adicionar conta');
  updateConditionalFields();
}
function updateFgtsInstallments(form) {
  const fgts = form.elements.kind.value === 'fgts';
  const container = form.querySelector('[data-fgts-installments]');
  const section = form.querySelector('[data-fgts-section]');
  const fixed = form.querySelector('[data-fixed-installment]');
  if (fixed) fixed.hidden = fgts;
  form.elements.installmentAmount.disabled = fgts;
  if (!container || !section) return undefined;
  section.hidden = !fgts;
  const old = (state.loans || []).find(item => item.id === form.dataset.id);
  if (!form.fgtsAmounts) {
    form.fgtsAmounts = new Map();
    if (old?.kind === 'fgts') for (let index = 0; index < old.installmentCount; index++) form.fgtsAmounts.set(index, amountInput(loanInstallmentAmount(old, index)));
  }
  // Recria somente quando a quantidade muda; digitar valores não substitui os campos.
  container.querySelectorAll('input').forEach(control => form.fgtsAmounts.set(Number(control.dataset.index), control.value));
  const count = Number(form.elements.installmentCount.value);
  const validCount = Number.isInteger(count) && count >= 1 && count <= 1200;
  const renderedCount = fgts && validCount ? count : 0;
  if (container.dataset.count !== String(renderedCount)) {
    container.innerHTML = Array.from({ length: renderedCount }, (_, index) => {
      const recorded = old?.payments?.[index + 1];
      const value = form.fgtsAmounts.get(index) ?? '';
      return field(`Valor da parcela ${index + 1} (R$)`, input(`installmentAmount-${index + 1}`, value, `data-index="${index}" type="number" min="0.01" max="999999999.99" step="0.01" required inputmode="decimal" ${recorded ? 'readonly' : ''}`), recorded ? 'Valor preservado do histórico de pagamentos.' : '');
    }).join('');
    container.dataset.count = String(renderedCount);
  }
  if (!fgts) return undefined;
  return validCount ? Array.from({ length: count }, (_, index) => Math.round(Number(form.elements[`installmentAmount-${index + 1}`]?.value || '') * 100)) : [];
}
function updateConditionalFields() {
  const form = dialog.querySelector('form'); if (!form) return;
  if (form.dataset.form === 'loan') {
    const installmentAmounts = updateFgtsInstallments(form);
    const fgts = form.elements.kind.value === 'fgts';
    const principal = Math.round(Number(form.elements.principal.value) * 100);
    const installmentAmount = Math.round(Number(form.elements.installmentAmount.value) * 100);
    const installmentCount = Number(form.elements.installmentCount.value);
    const valid = Number.isInteger(installmentCount) && installmentCount >= 1 && installmentCount <= 1200 && (fgts ? installmentAmounts?.length === installmentCount && installmentAmounts.every(amount => Number.isSafeInteger(amount) && amount > 0 && amount <= 99999999999) : installmentAmount > 0);
    const totals = valid ? loanTotals({ kind: form.elements.kind.value, principal, installmentAmount, installmentCount, installmentAmounts }) : null;
    form.elements.total.value = valid ? money(totals.total) : '—';
    form.querySelector('[data-loan-summary]').textContent = valid ? `${fgts ? `${installmentCount} parcelas individuais, total de ${money(totals.total)}.` : `${installmentCount} parcela(s) de ${money(installmentAmount)}.`}${principal > 0 ? ` Diferença sobre o valor recebido: ${money(totals.difference)} (pode incluir juros e outros custos).` : ''}` : fgts ? 'Informe a quantidade e o valor de todas as parcelas do FGTS para calcular o total.' : 'Informe o valor e a quantidade de parcelas para calcular o total.';
    const first = parseLoanDate(form.elements.firstInstallmentDate.value);
    const initialPaidCount = Number(form.elements.initialPaidCount.value);
    const old = (state.loans || []).find(item => item.id === form.dataset.id);
    const canPreview = valid && first && Number.isInteger(initialPaidCount) && initialPaidCount >= 0 && initialPaidCount <= installmentCount;
    const progress = canPreview ? loanProgress({ ...old, kind: form.elements.kind.value, firstInstallmentDate: first, installmentAmount, installmentAmounts, installmentCount, installmentInterval: Number(form.elements.installmentInterval.value), initialPaidCount }, localDate()) : null;
    form.elements.nextInstallmentDate.value = progress ? progress.nextDate ? formatLoanDate(progress.nextDate) : 'Todas pagas' : '—';
    form.elements.remaining.value = progress ? money(progress.remaining) : '—';
    return;
  }
  if (form.dataset.form === 'recurring-range') {
    const restoring = form.elements.mode.value === 'restore';
    form.elements.includePaid.closest('label').hidden = restoring;
    const summary = form.querySelector('[data-range-summary]');
    const submit = form.querySelector('[type="submit"]');
    submit.textContent = restoring ? 'Restaurar meses selecionados' : 'Remover meses selecionados';
    try {
      const items = billRangePreview(state, form.dataset.id, form.elements.from.value, form.elements.to.value, form.elements.mode.value, form.elements.includePaid.checked);
      summary.textContent = `${items.length} lançamento(s), total de ${money(items.reduce((total, item) => total + item.amount, 0))}, para ${restoring ? 'restaurar' : 'remover'}.${!restoring && !form.elements.includePaid.checked ? ' Contas pagas serão preservadas.' : ''}`;
      submit.disabled = !items.length;
    } catch (err) { summary.textContent = err.message; submit.disabled = true; }
  }
  const recurring = form.elements.recurring?.checked;
  form.querySelectorAll('[data-recurring-fields]').forEach(el => { el.hidden = !recurring; el.querySelectorAll('input,select').forEach(c => c.disabled = !recurring); });
  form.querySelectorAll('[data-once-fields]').forEach(el => { el.hidden = recurring; el.querySelectorAll('input').forEach(c => c.disabled = recurring); });
  form.querySelectorAll('[data-benefit-fields]').forEach(el => el.hidden = form.elements.kind?.value !== 'benefit');
  const series = form.querySelector('[data-series-fields]');
  if (series && form.elements.scope) { series.hidden = form.elements.scope.value === 'month'; series.querySelectorAll('input,select').forEach(c => c.disabled = series.hidden || (c.closest('[data-recurring-fields]') && !recurring)); }
  if (form.dataset.form === 'income') {
    for (const name of ['day', 'startMonth', 'date']) form.elements[name].required = !form.elements[name].disabled;
  }
  const warning = form.querySelector('[data-funding-warning]');
  if (warning) { const i = dashboard(state, month).incomes.find(i => i.id === form.elements.incomeId.value); warning.hidden = !i || i.date <= form.elements.dueDate.value; }
}
function removeDialog(type, id) {
  const entity = type === 'income' ? state.incomes.find(i => i.id === id) : dashboard(state, month).bills.find(b => b.id === id);
  if (!entity) return;
  const incomeWarning = entity.kind === 'salary'
    ? '<p>A entrada será removida dos próximos meses. Os salários já confirmados continuarão no histórico, mas serão identificados como cadastro removido. As contas vinculadas serão mantidas e ficarão sem recebimento disponível.</p>'
    : '<p>A entrada será removida de todos os meses. As contas vinculadas serão mantidas e ficarão sem recebimento disponível.</p>';
  openDialog(`Excluir ${type === 'income' ? 'entrada' : 'conta'}`, esc(entity.title),
    type === 'income' ? incomeWarning : entity.recurring ? `${field('O que excluir?', select('scope', [['month', `Somente ${monthLabel(month)}`], ['series', 'Toda a recorrência, incluindo seu histórico']], 'month'))}<p>Excluir somente este mês mantém as próximas contas da recorrência.</p>` : '<p>Esta conta e seu registro de pagamento serão removidos. Esta ação não pode ser desfeita.</p>',
    'delete', `data-type="${type}" data-id="${esc(id)}"`, 'Excluir', true);
}

document.addEventListener('click', event => {
  const button = event.target.closest('[data-action]'); if (!button) return;
  event.preventDefault();
  today = localDate();
  const action = button.dataset.action, id = button.dataset.id;
  if (['overview', 'incomes', 'bills', 'loans', 'salaries', 'serasa', 'savings', 'plans', 'whatsapp'].includes(action)) { view = action; render(); if (action === 'whatsapp' && !whatsapp.loaded) loadWhatsAppInbox(); }
  else if (action === 'refresh-whatsapp') loadWhatsAppInbox();
  else if (action === 'ignore-whatsapp') finishWhatsAppMessage(id, 'ignored');
  else if (action === 'import-whatsapp') {
    const message = whatsapp.items.find(item => item.id === id); if (!message) return;
    const existingSalaryId = [...app.querySelectorAll('[data-salary-match]')].find(el => el.dataset.salaryMatch === id)?.value || '';
    try { importEntryMessage(structuredClone(state), message, today, existingSalaryId); }
    catch (err) { toast(err.message); return; }
    if (state.whatsappImports?.includes(id) || commit(s => importEntryMessage(s, message, today, existingSalaryId), 'Lançamento salvo a partir da mensagem.')) finishWhatsAppMessage(id, 'imported');
  }
  else if (action === 'salary-month') { month = button.dataset.month; view = 'salaries'; render(); }
  else if (action === 'reset-salary-period') { salaryRange = null; render(); }
  else if (action === 'salary-receipt') salaryReceiptDialog(id);
  else if (action === 'undo-salary-receipt') {
    const item = salarySummary(state, month).items.find(item => item.id === id);
    if (item?.receipt) openDialog('Desfazer confirmação?', esc(item.title), '<p>O valor deixará de contar como recebido nesta competência e no gráfico. O cadastro de salário será mantido.</p>', 'undo-salary-receipt', `data-id="${esc(id)}"`, 'Desfazer confirmação', true);
  }
  else if (action === 'clear-loan-filters') { loanStatusFilter = 'all'; loanTypeFilter = 'all'; render(); document.querySelector('#loan-status-filter')?.focus(); }
  else if (action === 'add-loan') loanDialog();
  else if (action === 'edit-loan') loanDialog(id);
  else if (action === 'loan-payments') loanPaymentsDialog(id);
  else if (action === 'toggle-loan-payment') {
    const loan = (state.loans || []).find(item => item.id === id);
    const item = loan && loanSchedule(loan, today).find(item => item.number === Number(button.dataset.number));
    if (item && commit(s => setLoanPayment(s, id, item.number, !item.paid, today), item.paid ? 'Parcela marcada como pendente.' : 'Pagamento registrado. Saldo atualizado.')) loanPaymentsDialog(id);
  }
  else if (action === 'delete-loan') {
    const loan = (state.loans || []).find(item => item.id === id);
    if (loan) openDialog('Excluir empréstimo?', esc(loan.institution), '<p>Este contrato, seu histórico de pagamentos e suas parcelas em Contas e dívidas serão removidos. Esta ação não pode ser desfeita.</p>', 'delete-loan', `data-id="${esc(id)}"`, 'Excluir empréstimo', true);
  }
  else if (action === 'add-savings-goal') savingsGoalDialog();
  else if (action === 'edit-savings-goal') savingsGoalDialog(id);
  else if (action === 'delete-savings-goal') deleteSavingsGoalDialog(id);
  else if (action === 'add-savings-deposit') savingsDepositDialog(id);
  else if (action === 'deposit-from-income') {
    if (!savingsGoals().length) { view = 'savings'; render(); toast('Crie uma caixinha antes de guardar parte de uma entrada.'); }
    else if (savingsGoals().length === 1) savingsDepositDialog(savingsGoals()[0].id, id);
    else {
      const income = state.incomes.find(item => item.id === id);
      openDialog('Guardar parte da entrada', esc(income?.title || ''), field('Escolha a caixinha', select('goalId', savingsGoals().map(goal => [goal.id, `${goal.title} · ${goal.institution}`]), '')) + '<p class="form-hint">Depois, informe o valor e a data do lançamento.</p>', 'choose-savings-goal', `data-income-id="${esc(id)}"`, 'Continuar');
    }
  }
  else if (action === 'view-savings-deposits') savingsDepositsDialog(id);
  else if (action === 'delete-savings-deposit') {
    const deposit = savingsDeposits().find(item => item.id === id);
    if (deposit) commit(s => { s.savingsDeposits = (s.savingsDeposits || []).filter(item => item.id !== id); }, 'Lançamento removido da caixinha.');
  }
  else if (action === 'add-serasa-debt') serasaDebtDialog();
  else if (action === 'edit-serasa-debt') serasaDebtDialog(id);
  else if (action === 'delete-serasa-debt') deleteSerasaDebtDialog(id);
  else if (action === 'add-plan') planDialog();
  else if (action === 'edit-plan') planDialog(id);
  else if (action === 'delete-plan') removePlanDialog(id);
  else if (action === 'toggle-plan') {
    const item = (state.plans || []).find(plan => plan.id === id);
    if (item) commit(s => { const plan = s.plans.find(entry => entry.id === id); plan.done = !plan.done; }, item.done ? 'Item voltou para a lista.' : 'Item marcado como concluído.');
  }
  else if (action === 'prev-month' || action === 'next-month') { month = shiftMonth(month, action === 'prev-month' ? -1 : 1); render(); }
  else if (action === 'current-month') { month = monthOf(today); render(); }
  else if (action === 'add-income' || action === 'add-benefit') incomeDialog(null, action === 'add-benefit' ? 'benefit' : 'salary');
  else if (action === 'edit-income') incomeDialog(id);
  else if (action === 'add-bill') billDialog(null, button.dataset.income);
  else if (action === 'edit-bill') billDialog(id);
  else if (action === 'manage-recurring') recurringManager();
  else if (action === 'recurring-period') recurringPeriodDialog(id);
  else if (action === 'recurring-range') recurringRangeDialog(id);
  else if (action === 'recurring-delete') recurringDeleteDialog(id);
  else if (action === 'close-dialog') dialog.close();
  else if (action === 'delete-income') removeDialog('income', id);
  else if (action === 'delete-bill') removeDialog('bill', id);
  else if (action === 'toggle-paid') {
    const b = dashboard(state, month).bills.find(b => b.id === id);
    if (!b) return;
    commit(s => {
      if (b.loanId) setLoanPayment(s, b.loanId, b.installmentNumber, b.status !== 'paid', today);
      else s.overrides[b.key] = { ...s.overrides[b.key], ...billSnapshot(b, b.status === 'paid' ? 'pending' : 'paid') };
    }, b.status === 'paid' ? 'Pagamento desmarcado neste mês.' : 'Conta marcada como paga neste mês.');
  } else if (action === 'clear-demo') openDialog('Remover demonstração?', 'Comece seu próprio planejamento.', '<p>Somente entradas e contas identificadas como Demo serão removidas, incluindo seus ajustes. Seus próprios cadastros serão preservados.</p>', 'clear-demo', '', 'Remover demonstração', true);
});
document.addEventListener('submit', event => {
  if (event.target.id === 'whatsapp-simulate') {
    event.preventDefault();
    const form = event.target, text = String(new FormData(form).get('message') || '').trim();
    try { parseEntryMessage(text); }
    catch (err) { const message = form.querySelector('.form-error'); message.textContent = err.message; message.hidden = false; return; }
    whatsapp.items.unshift({ id: `simulation:${crypto.randomUUID()}`, text, simulated: true }); render(); return;
  }
  if (event.target.id !== 'salary-period-filter') return;
  event.preventDefault();
  const form = event.target, data = new FormData(form);
  const from = String(data.get('from') || ''), to = String(data.get('to') || '');
  try { salaryPeriod(state, from, to); }
  catch (err) { const message = form.querySelector('.form-error'); message.textContent = err.message; message.hidden = false; return; }
  salaryRange = { from, to }; render();
  document.querySelector('#salary-period-filter [type="submit"]')?.focus();
});
// Coloca a dica acima das outras barras sem alterar as posições dos meses.
for (const eventName of ['pointerover', 'focusin']) document.addEventListener(eventName, event => {
  const chartMonth = event.target.closest?.('.salary-month');
  if (chartMonth && chartMonth.parentNode.lastElementChild !== chartMonth) chartMonth.parentNode.appendChild(chartMonth);
});
document.addEventListener('input', event => {
  if (event.target.id === 'search') {
    const start = event.target.selectionStart; query = event.target.value; render();
    const search = document.querySelector('#search'); search.focus(); search.setSelectionRange(start, start);
  }
  if (dialog.contains(event.target)) updateConditionalFields();
});
document.addEventListener('change', event => {
  if (event.target.id === 'loan-status-filter' || event.target.id === 'loan-type-filter') {
    if (event.target.id === 'loan-status-filter') loanStatusFilter = event.target.value;
    else loanTypeFilter = event.target.value;
    render(); document.querySelector(`#${event.target.id}`)?.focus();
  }
  if (event.target.id === 'status-filter') { statusFilter = event.target.value; render(); document.querySelector('#status-filter').focus(); }
  if (dialog.contains(event.target)) {
    const form = dialog.querySelector('form');
    if (form?.dataset.form === 'loan' && event.target.name === 'kind') form.elements.installmentInterval.value = event.target.value === 'fgts' ? '12' : '1';
    updateConditionalFields();
  }
});
dialog.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.target, data = new FormData(form), id = form.dataset.id;
  const value = name => String(data.get(name) || '').trim();
  const fail = message => { const el = form.querySelector('.form-error'); el.hidden = false; el.textContent = message; };
  const type = form.dataset.form;
  let success = false;
  if (type === 'salary-receipt') {
    const amount = Math.round(Number(value('amount')) * 100), date = parseLoanDate(value('receivedDate'));
    if (!value('amount')) return fail('Informe o valor recebido.');
    try { recordSalaryReceipt(structuredClone(state), month, id, amount, date, localDate()); } catch (err) { return fail(err.message); }
    success = commit(s => recordSalaryReceipt(s, month, id, amount, date, localDate()), 'Salário recebido registrado. Histórico atualizado.');
  } else if (type === 'undo-salary-receipt') {
    success = commit(s => { if (s.salaryReceipts) delete s.salaryReceipts[occurrenceKey(id, month)]; }, 'Confirmação de recebimento desfeita.');
  } else if (type === 'plan') {
    const amountText = value('amount');
    const amount = amountText === '' ? null : Math.round(Number(amountText) * 100);
    if (!value('title')) return fail('Informe o nome do item.');
    if (!['purchase', 'task'].includes(value('kind'))) return fail('Escolha o tipo do item.');
    if (!['high', 'medium', 'low'].includes(value('priority'))) return fail('Escolha a prioridade do item.');
    if (amount !== null && (!Number.isSafeInteger(amount) || amount <= 0 || amount > 99999999999)) return fail('Informe um valor maior que zero ou deixe o campo vazio.');
    if (value('plannedFor') && !/^\d{4}-\d{2}-\d{2}$/.test(value('plannedFor'))) return fail('Informe uma data de planejamento válida.');
    const item = { id: id || crypto.randomUUID(), title: value('title'), kind: value('kind'), priority: value('priority'), amount, plannedFor: value('plannedFor') || null, done: (state.plans || []).find(plan => plan.id === id)?.done || false };
    success = commit(s => { s.plans ||= []; if (id) s.plans = s.plans.map(plan => plan.id === id ? item : plan); else s.plans.push(item); }, id ? 'Item de planejamento atualizado.' : 'Item adicionado ao planejamento.');
  } else if (type === 'savings-goal') {
    const targetText = value('targetAmount'), rateText = value('yieldAnnualRate').replace(',', '.');
    const targetAmount = targetText === '' ? null : Math.round(Number(targetText) * 100);
    const yieldAnnualRate = rateText === '' ? null : Number(rateText);
    if (!value('title')) return fail('Informe o nome da caixinha ou meta.');
    if (!value('institution')) return fail('Informe onde o dinheiro está guardado.');
    if (targetAmount !== null && (!Number.isSafeInteger(targetAmount) || targetAmount <= 0 || targetAmount > 99999999999)) return fail('Informe uma meta maior que zero ou deixe o campo vazio.');
    if (yieldAnnualRate !== null && (!Number.isFinite(yieldAnnualRate) || yieldAnnualRate < 0 || yieldAnnualRate > 1000)) return fail('Informe um rendimento anual entre 0% e 1000%, ou deixe o campo vazio.');
    const goal = { id: id || crypto.randomUUID(), title: value('title'), institution: value('institution'), targetAmount, yieldAnnualRate };
    success = commit(s => { s.savingsGoals ||= []; s.savingsDeposits ||= []; if (id) s.savingsGoals = s.savingsGoals.map(item => item.id === id ? goal : item); else s.savingsGoals.push(goal); }, id ? 'Caixinha atualizada.' : 'Caixinha criada. Agora você já pode adicionar valores.');
  } else if (type === 'choose-savings-goal') {
    if (!savingsGoals().some(goal => goal.id === value('goalId'))) return fail('Escolha uma caixinha.');
    savingsDepositDialog(value('goalId'), form.dataset.incomeId); return;
  } else if (type === 'savings-deposit') {
    const amount = Math.round(Number(value('amount')) * 100), goalId = form.dataset.goalId;
    if (!savingsGoals().some(goal => goal.id === goalId)) return fail('Esta caixinha não está mais disponível.');
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 99999999999) return fail('Informe um valor maior que zero.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value('date'))) return fail('Informe uma data válida.');
    success = commit(s => { s.savingsDeposits ||= []; s.savingsDeposits.push({ id: crypto.randomUUID(), goalId, incomeId: form.dataset.incomeId || null, amount, date: value('date') }); }, 'Valor adicionado à caixinha.');
  } else if (type === 'delete-plan') {
    success = commit(s => { s.plans = (s.plans || []).filter(plan => plan.id !== id); }, 'Item removido do planejamento.');
  } else if (type === 'delete-savings-goal') {
    success = commit(s => { s.savingsGoals = (s.savingsGoals || []).filter(goal => goal.id !== id); s.savingsDeposits = (s.savingsDeposits || []).filter(deposit => deposit.goalId !== id); }, 'Caixinha e seus lançamentos removidos.');
  } else if (type === 'serasa-debt') {
    const amount = Math.round(Number(value('amount')) * 100);
    if (!value('creditor')) return fail('Informe o credor ou empresa.');
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 99999999999) return fail('Informe um valor maior que zero.');
    if (!['open', 'negotiating', 'settled'].includes(value('status'))) return fail('Escolha a situação da dívida.');
    if (value('dueDate') && !/^\d{4}-\d{2}-\d{2}$/.test(value('dueDate'))) return fail('Informe uma data válida ou deixe o campo vazio.');
    const debt = { id: id || crypto.randomUUID(), creditor: value('creditor'), amount, status: value('status'), dueDate: value('dueDate') || null, note: value('note') || null };
    success = commit(s => { s.serasaDebts ||= []; if (id) s.serasaDebts = s.serasaDebts.map(item => item.id === id ? debt : item); else s.serasaDebts.push(debt); }, id ? 'Dívida Serasa atualizada.' : 'Dívida Serasa registrada.');
  } else if (type === 'delete-serasa-debt') {
    success = commit(s => { s.serasaDebts = (s.serasaDebts || []).filter(debt => debt.id !== id); }, 'Registro de dívida removido.');
  } else if (type === 'loan') {
    const old = (state.loans || []).find(item => item.id === id);
    const loan = { ...old, id: id || crypto.randomUUID(), institution: value('institution'), kind: value('kind'), contractedDate: parseLoanDate(value('contractedDate')), firstInstallmentDate: parseLoanDate(value('firstInstallmentDate')), principal: Math.round(Number(value('principal')) * 100), installmentAmount: Math.round(Number(value('installmentAmount')) * 100), installmentCount: Number(value('installmentCount')), installmentInterval: value('installmentInterval') ? Number(value('installmentInterval')) : loanInterval({ kind: value('kind') }), initialPaidCount: Number(value('initialPaidCount')), incomeId: value('incomeId'), interestRate: value('interestRate') === '' ? null : Number(value('interestRate')), interestPeriod: value('interestPeriod') };
    delete loan.nextInstallmentDate;
    if (loan.kind === 'fgts') {
      if (!Number.isInteger(loan.installmentCount) || loan.installmentCount < 1 || loan.installmentCount > 1200) return fail('Informe uma quantidade inteira de 1 a 1200 parcelas.');
      loan.installmentAmounts = Array.from({ length: loan.installmentCount }, (_, index) => old?.payments?.[index + 1]?.amount ?? Math.round(Number(value(`installmentAmount-${index + 1}`)) * 100));
      delete loan.installmentAmount;
    } else delete loan.installmentAmounts;
    try { validateLoan(loan); } catch (err) { return fail(err.message); }
    success = commit(s => { s.loans ||= []; if (id) s.loans = s.loans.map(item => item.id === id ? loan : item); else s.loans.push(loan); }, 'Empréstimo salvo.');
  } else if (type === 'delete-loan') {
    success = commit(s => { s.loans = (s.loans || []).filter(item => item.id !== id); }, 'Empréstimo excluído.');
  } else if (type === 'income' || type === 'bill') {
    const amount = Math.round(Number(value('amount')) * 100);
    if (!value('title')) return fail('Informe uma descrição para continuar.');
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 99999999999) return fail('Informe um valor maior que zero e de até R$ 999.999.999,99.');
    if (type === 'income') {
      const recurring = data.has('recurring');
      if (recurring && (!/^\d{4}-\d{2}$/.test(value('startMonth')) || !Number.isInteger(Number(value('day'))) || Number(value('day')) < 1 || Number(value('day')) > 31)) return fail('Informe o mês inicial e um dia de 1 a 31.');
      if (!recurring && !/^\d{4}-\d{2}-\d{2}$/.test(value('date'))) return fail('Informe a data prevista.');
      const old = state.incomes.find(i => i.id === id);
      const item = { ...old, id: id || crypto.randomUUID(), title: value('title'), amount, kind: value('kind'), recurring, cashable: value('kind') === 'benefit' && data.has('cashable'), day: recurring ? Number(value('day')) : undefined, startMonth: recurring ? value('startMonth') : undefined, date: recurring ? undefined : value('date') };
      success = commit(s => { if (id) s.incomes = s.incomes.map(i => i.id === id ? item : i); else s.incomes.push(item); }, 'Entrada salva. Planejamento atualizado.');
    } else {
      if (monthOf(value('dueDate')) !== month) return fail('O vencimento deve pertencer ao mês selecionado no painel.');
      if (value('status') === 'overdue' && value('dueDate') >= today) return fail('Uma conta só pode estar vencida após o vencimento. Use Pendente para essa data.');
      const old = state.bills.find(b => b.id === id);
      const editingSeries = !(old?.recurring && value('scope') === 'month');
      const durationMonths = value('durationMonths') ? Number(value('durationMonths')) : null;
      if (editingSeries && data.has('recurring') && durationMonths !== null && (!Number.isInteger(durationMonths) || durationMonths < 1 || durationMonths > 1200)) return fail('Informe uma quantidade inteira de 1 a 1200 meses ou deixe vazio para repetir sem prazo.');
      const patch = { title: value('title'), amount, dueDate: value('dueDate'), category: value('category'), incomeId: value('incomeId'), note: value('note') };
      success = commit(s => {
        const itemId = id || crypto.randomUUID();
        const key = occurrenceKey(itemId, month);
        if (old?.recurring && value('scope') === 'month') s.overrides[key] = { ...s.overrides[key], ...patch, status: value('status') };
        else {
          const recurring = data.has('recurring');
          const dueDay = Number(value('dueDate').slice(8));
          const base = { ...old, ...patch, id: itemId, dueDay, startDate: old?.recurring && recurring ? dateInMonth(monthOf(old.startDate), dueDay) : value('dueDate'), recurring, interval: recurring ? Number(value('interval')) : 1, durationMonths: recurring ? durationMonths : null, variable: recurring && value('variable') === 'true' };
          delete base.dueDate;
          if (id) s.bills = s.bills.map(b => b.id === id ? base : b); else s.bills.push(base);
          // A edição da série também atualiza a ocorrência visível; ajustes de outros meses permanecem intactos.
          s.overrides[key] = { ...s.overrides[key], ...patch, status: value('status') };
        }
      }, 'Conta salva. Totais atualizados.');
    }
  } else if (type === 'recurring-period') {
    try { setBillPeriod(structuredClone(state), id, value('from'), value('to')); }
    catch (err) { return fail(err.message); }
    success = commit(s => setBillPeriod(s, id, value('from'), value('to')), 'Período atualizado em todos os anos. Pagamentos registrados foram preservados.');
  } else if (type === 'recurring-range') {
    let items;
    try { items = billRangePreview(state, id, value('from'), value('to'), value('mode'), data.has('includePaid')); }
    catch (err) { return fail(err.message); }
    if (!items.length) return fail('Nenhum lançamento para alterar neste período.');
    success = commit(s => changeBillRange(s, id, value('from'), value('to'), value('mode'), data.has('includePaid')), `${items.length} lançamento(s) ${value('mode') === 'restore' ? 'restaurado(s)' : 'removido(s)'}. Totais atualizados.`);
  } else if (type === 'recurring-delete') {
    success = commit(s => removeBillSeries(s, id), 'Recorrência excluída de todos os meses e anos.');
  } else if (type === 'delete') {
    success = commit(s => {
      if (form.dataset.type === 'income') s.incomes = s.incomes.filter(i => i.id !== id);
      else if (value('scope') === 'month') s.overrides[occurrenceKey(id, month)] = { deleted: true };
      else removeBillSeries(s, id);
    }, 'Registro excluído.');
  } else if (type === 'clear-demo') {
    success = commit(s => {
      const ids = s.bills.filter(b => b.demo).map(b => b.id);
      s.incomes = s.incomes.filter(i => !i.demo); s.bills = s.bills.filter(b => !b.demo);
      Object.keys(s.overrides).filter(k => ids.some(id => k.startsWith(id + ':'))).forEach(k => delete s.overrides[k]);
      if (s.salaryReceipts) Object.entries(s.salaryReceipts).filter(([, receipt]) => receipt.demo).forEach(([key]) => delete s.salaryReceipts[key]);
    }, 'Demonstração removida. Seu espaço está pronto.');
  }
  if (success) dialog.close();
});
window.addEventListener('storage', event => {
  if (event.key !== STORAGE_KEY) return;
  try { state = repository.load() || emptyState(); error = ''; dialog.close(); render(); toast('Dados atualizados por outra aba. Reabra a edição para continuar.'); }
  catch { error = 'Os dados foram alterados por outra aba e não puderam ser lidos. Recarregue a página para tentar novamente.'; render(); }
});
function refreshLoanDay() {
  if (today !== localDate()) { render(); if (dialog.open) updateConditionalFields(); }
}
window.addEventListener('focus', refreshLoanDay);
const loanDayTimer = setInterval(refreshLoanDay, 60000);
loanDayTimer.unref?.();
dialog.addEventListener('close', () => {
  const opener = dialogOpener;
  if (opener) [...app.querySelectorAll('[data-action]')].find(el => el.dataset.action === opener.action && el.dataset.id === opener.id)?.focus({ preventScroll: true });
});
render();
