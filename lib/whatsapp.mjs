import http from 'node:http';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import { dirname } from 'node:path';

export const json = (res, code, value) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(JSON.stringify(value)); };
export async function readBody(req, limit = 262144) {
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > limit) throw new Error('Body too large'); chunks.push(chunk); }
  return Buffer.concat(chunks);
}
export function createInbox(file) {
  let chain = Promise.resolve();
  async function load() {
    try {
      const items = JSON.parse(await readFile(file, 'utf8'));
      if (!Array.isArray(items) || items.some(item => !item || typeof item.id !== 'string' || typeof item.text !== 'string' || !['pending', 'imported', 'ignored'].includes(item.status))) throw new Error('Invalid inbox');
      return items;
    } catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  }
  function update(mutator) {
    const operation = chain.then(async () => {
      const items = await load();
      const result = mutator(items);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file + '.tmp', JSON.stringify(items), { mode: 0o600 });
      await rename(file + '.tmp', file);
      return result;
    });
    chain = operation.catch(() => {});
    return operation;
  }
  return {
    list: async () => { await chain; return (await load()).filter(item => item.status === 'pending').map(({ id, text, receivedAt }) => ({ id, text, receivedAt })); },
    add: messages => update(items => {
      for (const message of messages) if (!items.some(item => item.id === message.id)) items.push({ ...message, status: 'pending' });
    }),
    acknowledge: (id, status) => update(items => {
      const item = items.find(item => item.id === id);
      if (!item) throw new Error('Message not found');
      item.status = status;
    })
  };
}

export function whatsappConfig(env = process.env) {
  const verifyToken = env.WHATSAPP_VERIFY_TOKEN || '', appSecret = env.WHATSAPP_APP_SECRET || '';
  const allowedSender = (env.WHATSAPP_ALLOWED_SENDER || '').replace(/\D/g, '');
  const phoneNumberId = env.WHATSAPP_PHONE_NUMBER_ID || '';
  return { verifyToken, appSecret, allowedSender, phoneNumberId, configured: verifyToken.length >= 16 && appSecret.length >= 16 && /^\d{10,15}$/.test(allowedSender) && /^\d+$/.test(phoneNumberId) };
}
function equalText(a, b) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function createWebhookServer({ config, inbox }) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== '/webhooks/whatsapp') return json(res, 404, { error: 'Not found' });
    if (!config.configured) return json(res, 503, { error: 'WhatsApp not configured' });
    if (req.method === 'GET') {
      if (url.searchParams.get('hub.mode') !== 'subscribe' || !equalText(url.searchParams.get('hub.verify_token') || '', config.verifyToken)) return json(res, 403, { error: 'Verification failed' });
      const challenge = url.searchParams.get('hub.challenge');
      if (!challenge || challenge.length > 256) return json(res, 400, { error: 'Invalid challenge' });
      res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); return res.end(challenge);
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
    try {
      const raw = await readBody(req);
      const signature = req.headers['x-hub-signature-256'];
      const expected = 'sha256=' + createHmac('sha256', config.appSecret).update(raw).digest('hex');
      if (typeof signature !== 'string' || !equalText(signature, expected)) return json(res, 401, { error: 'Invalid signature' });
      const payload = JSON.parse(raw.toString('utf8'));
      if (payload.object !== 'whatsapp_business_account' || !Array.isArray(payload.entry)) return json(res, 400, { error: 'Invalid payload' });
      const messages = [];
      for (const entry of payload.entry) for (const change of entry.changes || []) {
        const value = change.value;
        if (change.field !== 'messages' || value?.metadata?.phone_number_id !== config.phoneNumberId) continue;
        for (const message of value.messages || []) {
          if (message.from !== config.allowedSender || message.type !== 'text' || typeof message.id !== 'string' || !message.id || message.id.length > 256 || typeof message.text?.body !== 'string' || message.text.body.length > 2000) continue;
          messages.push({ id: message.id, text: message.text.body, receivedAt: new Date().toISOString() });
        }
      }
      if (messages.length) await inbox.add(messages);
      json(res, 200, { received: true });
    } catch (error) { json(res, error instanceof SyntaxError || error.message === 'Body too large' ? 400 : 500, { error: 'Could not process webhook' }); }
  });
}

export async function handleLocalWhatsAppApi(req, res, url, { inbox, config }) {
  if (!url.pathname.startsWith('/api/whatsapp/')) return false;
  const origin = `http://${req.headers.host}`;
  const host = req.headers.host || '';
  if (!/^(?:localhost|127\.0\.0\.1):\d+$/.test(host) || req.headers['x-meufluxo-local'] !== '1' || req.headers.origin && req.headers.origin !== origin || req.headers['sec-fetch-site'] === 'cross-site') { json(res, 403, { error: 'Local access only' }); return true; }
  try {
    if (url.pathname === '/api/whatsapp/inbox' && req.method === 'GET') json(res, 200, { configured: config.configured, items: await inbox.list() });
    else if (url.pathname === '/api/whatsapp/ack' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req, 4096)).toString('utf8'));
      if (typeof body.id !== 'string' || !['imported', 'ignored'].includes(body.status)) json(res, 400, { error: 'Invalid acknowledgment' });
      else { await inbox.acknowledge(body.id, body.status); json(res, 200, { ok: true }); }
    } else json(res, 404, { error: 'Not found' });
  } catch { json(res, 500, { error: 'Could not access inbox' }); }
  return true;
}
