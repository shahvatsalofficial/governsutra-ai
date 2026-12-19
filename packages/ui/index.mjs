// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Offline read-only dashboard. Binds loopback only.

import http from 'node:http';
import { listSystems, assessSystem } from '../core/index.mjs';
import { statusSummary } from '../core/features.mjs';
import { VERSION } from '../core/version.mjs';

export function renderUi(root) {
  const summary = statusSummary(root);
  const rows = listSystems(root).map((s) => {
    const a = assessSystem(root, s.id);
    return `<tr><td>${esc(s.id)}</td><td>${esc(s.name)}</td><td>${esc(s.owner)}</td><td>${esc(s.lifecycle)}</td><td>${a.rules.filter((r) => r.status === 'fail').length}</td><td>${a.rules.filter((r) => r.status === 'unknown').length}</td></tr>`;
  }).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GovernSutra AI</title>
<style>body{font:16px/1.5 system-ui;margin:0;background:#FBF8FE;color:#170F20}header{background:#100A18;color:#F1EAF9;padding:1rem}main{padding:1rem;max-width:960px;margin:auto}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #E4DAEE;padding:.5rem;text-align:left}@media(max-width:640px){table,thead,tbody,tr,td,th{display:block}th{display:none}}</style></head>
<body><header><strong>GovernSutra AI ${esc(VERSION)}</strong> · offline dashboard · not legal advice</header>
<main><p>${summary.systems} systems · ${summary.fail} failing rules · ${summary.unknown} unknown. Next: ${esc(summary.next)}</p>
<table><thead><tr><th>ID</th><th>Name</th><th>Owner</th><th>Lifecycle</th><th>Fail</th><th>Unknown</th></tr></thead><tbody>${rows || '<tr><td colspan="6">No systems registered.</td></tr>'}</tbody></table>
<p>Read-only. No network. Humans decide.</p></main></body></html>`;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function createUiServer({ root = '.' }) {
  return http.createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const ip = req.socket.remoteAddress || '';
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip)) { res.writeHead(403); return res.end('loopback clients only'); }
    const host = String(req.headers.host || '');
    if (!host || !/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host)) { res.writeHead(403); return res.end('invalid Host header'); }
    if (req.headers.origin) { res.writeHead(403); return res.end('CORS disabled'); }
    if (req.method !== 'GET') { res.writeHead(405); return res.end('read-only'); }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(renderUi(root));
  });
}
