import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { createInbox, whatsappConfig, createWebhookServer, handleLocalWhatsAppApi } from './lib/whatsapp.mjs';

const root = resolve(import.meta.dirname);
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json' };
const port = Number(process.env.PORT || 3000);
const config = whatsappConfig();
const inbox = createInbox(resolve(root, '.data', 'whatsapp-inbox.json'));
const webhookPort = Number(process.env.WHATSAPP_PORT || 3001);
const webhook = createWebhookServer({ config, inbox });
webhook.on('error', () => console.error('Não foi possível iniciar o receptor WhatsApp. Confira WHATSAPP_PORT.'));
webhook.listen(webhookPort, '127.0.0.1', () => console.log(`Receptor WhatsApp: http://127.0.0.1:${webhookPort}/webhooks/whatsapp (${config.configured ? 'configurado' : 'aguardando configuração'})`));
http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (await handleLocalWhatsAppApi(req, res, url, { inbox, config })) return;
    const path = decodeURIComponent(url.pathname);
    const file = resolve(root, '.' + (path === '/' ? '/index.html' : path));
    const relative = file.slice(root.length + 1);
    if (!file.startsWith(root + sep) || relative.split(/[\\/]/).some(p => p.startsWith('.')) || !['.html', '.js', '.css'].includes(extname(file))) {
      res.writeHead(403).end('Acesso negado'); return;
    }
    const content = await readFile(file);
    res.writeHead(200, { 'Content-Type': `${types[extname(file)]}; charset=utf-8`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'" });
    res.end(content);
  } catch { if (!res.headersSent) res.writeHead(404); res.end('Arquivo não encontrado'); }
}).listen(port, '127.0.0.1', () => console.log(`Meu Fluxo: http://localhost:${port}`));
