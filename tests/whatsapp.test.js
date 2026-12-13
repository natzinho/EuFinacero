import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHmac } from 'node:crypto';
import { mkdtemp, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { parseEntryMessage, importEntryMessage } from '../src/message-entry.js';
import { emptyState, repository, STORAGE_KEY } from '../src/storage.js';
import { salarySummary } from '../src/salaries.js';
import { createInbox, createWebhookServer, whatsappConfig, handleLocalWhatsAppApi } from '../lib/whatsapp.mjs';

test('mensagens interpretam valores brasileiros e exigem descrição, data e formato explícitos', () => {
  assert.deepEqual(parseEntryMessage('conta; Luz; R$ 1.234,56; 15/11/2026'), { kind: 'bill', title: 'Luz', amount: 123456, date: '2026-11-15' });
  assert.deepEqual(parseEntryMessage('SALÁRIO; 2500,5; 05112026'), { kind: 'salary', title: 'Salário', amount: 250050, date: '2026-11-05' });
  for (const text of ['paguei luz 180', 'conta; ; 100; 05/11/2026', 'conta; Luz; 0; 05/11/2026', 'salario; 2500.50; 05/11/2026', 'salario; 2500; 31/02/2026', 'salario; 10,123; 05/11/2026']) assert.throws(() => parseEntryMessage(text));
});

test('importação é eventual, não duplica e salário pode confirmar entrada existente', () => {
  const state = emptyState();
  const bill = { id: 'msg-bill', text: 'conta; Luz; 180,50; 15/11/2026' };
  assert.equal(importEntryMessage(state, bill, '2026-11-05'), true);
  assert.equal(importEntryMessage(state, bill, '2026-11-05'), false);
  assert.equal(state.bills.length, 1);
  assert.equal(state.bills[0].recurring, false);
  const salary = { id: 'msg-salary', text: 'salario; 2500; 05/11/2026' };
  importEntryMessage(state, salary, '2026-11-05');
  assert.equal(state.incomes[0].recurring, false);
  assert.equal(salarySummary(state, '2026-11').received, 250000);
  state.incomes.push({ id: 'planned', title: 'Adiantamento', kind: 'salary', amount: 100000, recurring: true, startMonth: '2026-01', day: 5 });
  importEntryMessage(state, { id: 'msg-salary-2', text: 'salario; 900; 05/11/2026' }, '2026-11-05', 'planned');
  assert.equal(state.incomes.length, 2);
  assert.equal(salarySummary(state, '2026-11').received, 340000);
  assert.throws(() => importEntryMessage(state, { id: 'msg-other', text: salary.text }, '2026-11-05', 'planned'));
  assert.throws(() => importEntryMessage(state, { id: 'msg-future', text: 'salario; 2500; 06/11/2026' }, '2026-11-05'));
  const items = new Map();
  globalThis.localStorage = { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
  try {
    repository.save(state);
    assert.equal(importEntryMessage(repository.load(), salary, '2026-11-05'), false);
    items.set(STORAGE_KEY, JSON.stringify({ ...state, whatsappImports: [null] }));
    assert.throws(() => repository.load());
  } finally { delete globalThis.localStorage; }
});

test('webhook verifica assinatura, remetente e destino; fila durável deduplica e API fica separada', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'meufluxo-whatsapp-'));
  const file = join(directory, 'inbox.json');
  const inbox = createInbox(file);
  const config = whatsappConfig({ WHATSAPP_VERIFY_TOKEN: 'test-verify-token-123456', WHATSAPP_APP_SECRET: 'test-app-secret-123456', WHATSAPP_ALLOWED_SENDER: '5511999999999', WHATSAPP_PHONE_NUMBER_ID: '123456' });
  const webhook = createWebhookServer({ inbox, config });
  const panel = http.createServer(async (req, res) => { if (!await handleLocalWhatsAppApi(req, res, new URL(req.url, 'http://localhost'), { inbox, config })) { res.writeHead(404); res.end(); } });
  webhook.listen(0, '127.0.0.1'); panel.listen(0, '127.0.0.1');
  await Promise.all([once(webhook, 'listening'), once(panel, 'listening')]);
  const url = `http://127.0.0.1:${webhook.address().port}/webhooks/whatsapp`;
  const panelUrl = `http://127.0.0.1:${panel.address().port}`;
  const payload = (from = config.allowedSender, destination = config.phoneNumberId) => JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: destination }, messages: [{ id: 'wamid.test-only', from, type: 'text', text: { body: 'conta; Luz; 180; 15/11/2026' } }] } }] }] });
  const post = (body, signature = 'sha256=' + createHmac('sha256', config.appSecret).update(body).digest('hex')) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': signature }, body });
  try {
    assert.equal(config.configured, true);
    assert.equal(whatsappConfig({}).configured, false);
    assert.equal((await fetch(`${url}?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=123`)).status, 403);
    assert.equal(await (await fetch(`${url}?hub.mode=subscribe&hub.verify_token=${config.verifyToken}&hub.challenge=123`)).text(), '123');
    assert.equal((await post(payload(), 'sha256=wrong')).status, 401);
    assert.equal((await post(payload('5511888888888'))).status, 200);
    assert.equal((await post(payload(config.allowedSender, 'wrong'))).status, 200);
    assert.deepEqual(await inbox.list(), []);
    assert.equal((await post(payload())).status, 200);
    assert.equal((await post(payload())).status, 200);
    assert.equal((await createInbox(file).list()).length, 1);
    assert.equal((await fetch(new URL('/api/whatsapp/inbox', url))).status, 404);
    assert.equal((await fetch(`${panelUrl}/api/whatsapp/inbox`)).status, 403);
    assert.equal((await fetch(`${panelUrl}/api/whatsapp/inbox`, { headers: { 'X-MeuFluxo-Local': '1', Origin: 'https://example.com' } })).status, 403);
    const result = await (await fetch(`${panelUrl}/api/whatsapp/inbox`, { headers: { 'X-MeuFluxo-Local': '1' } })).json();
    assert.equal(result.items.length, 1);
    assert.equal(JSON.stringify(result).includes(config.appSecret), false);
    assert.equal((await fetch(`${panelUrl}/api/whatsapp/ack`, { method: 'POST', headers: { 'X-MeuFluxo-Local': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'wamid.test-only', status: 'imported' }) })).status, 200);
    assert.deepEqual(await inbox.list(), []);
    await post(payload());
    assert.deepEqual(await inbox.list(), []);
  } finally {
    await Promise.all([new Promise(resolve => webhook.close(resolve)), new Promise(resolve => panel.close(resolve))]);
    await unlink(file).catch(() => {}); await unlink(file + '.tmp').catch(() => {}); await rmdir(directory);
  }
});
