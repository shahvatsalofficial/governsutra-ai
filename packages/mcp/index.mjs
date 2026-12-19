// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Read-only MCP stdio server. No write or approve tools.

import { listSystems, assessSystem, VERSION } from '../core/index.mjs';
import { checkProject, affected } from '../core/features.mjs';

const TOOLS = [
  { name: 'list', description: 'List registered AI systems', inputSchema: { type: 'object', properties: {} } },
  { name: 'assess', description: 'Assess one system by id', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'check', description: 'Governance check of the current project', inputSchema: { type: 'object', properties: {} } },
  { name: 'affected', description: 'Blast radius query', inputSchema: { type: 'object', properties: { package: { type: 'string' }, model: { type: 'string' }, cve: { type: 'string' } } } }
];

export function handleMcp(msg, root = '.') {
  if (msg.method === 'initialize') return { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'governsutra-ai', version: VERSION } };
  if (msg.method === 'tools/list') return { tools: TOOLS };
  if (msg.method === 'tools/call') {
    const name = msg.params?.name;
    const args = msg.params?.arguments || {};
    if (['register', 'approve', 'update', 'delete'].includes(name)) throw new Error('write tools are not available');
    let data;
    if (name === 'list') data = listSystems(root).map((s) => ({ id: s.id, name: s.name, owner: s.owner, lifecycle: s.lifecycle }));
    else if (name === 'assess') data = assessSystem(root, args.id);
    else if (name === 'check') data = checkProject(root, {});
    else if (name === 'affected') data = affected(root, { pkg: args.package, model: args.model, cve: args.cve });
    else throw new Error(`unknown tool ${name}`);
    return { content: [{ type: 'text', text: JSON.stringify(data) }] };
  }
  if (msg.method === 'notifications/initialized') return null;
  throw new Error(`unsupported method ${msg.method}`);
}

function writeMcp(msg) {
  const body = JSON.stringify(msg);
  process.stdout.write(`Content-Length: ${Buffer.byteLength(body, 'utf8')}\r\n\r\n${body}`);
}

export function startMcpStdio(root = '.') {
  let buf = Buffer.alloc(0);
  process.stdin.on('data', (chunk) => {
    buf = Buffer.concat([buf, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)]);
    for (;;) {
      const headerEnd = buf.indexOf('\r\n\r\n');
      if (headerEnd !== -1) {
        const header = buf.slice(0, headerEnd).toString('utf8');
        const m = header.match(/Content-Length:\s*(\d+)/i);
        if (!m) { buf = buf.slice(headerEnd + 4); continue; }
        const len = Number(m[1]);
        if (buf.length < headerEnd + 4 + len) return;
        const raw = buf.slice(headerEnd + 4, headerEnd + 4 + len).toString('utf8');
        buf = buf.slice(headerEnd + 4 + len);
        dispatchMcp(raw, root, true);
        continue;
      }
      const nl = buf.indexOf('\n');
      if (nl === -1) return;
      const line = buf.slice(0, nl).toString('utf8').trim();
      buf = buf.slice(nl + 1);
      if (line) dispatchMcp(line, root, false);
    }
  });
}

function dispatchMcp(raw, root, framed) {
  let msg;
  try { msg = JSON.parse(raw); } catch { return; }
  try {
    const result = handleMcp(msg, root);
    if (msg.id !== undefined && result !== null) {
      const payload = { jsonrpc: '2.0', id: msg.id, result };
      if (framed) writeMcp(payload); else process.stdout.write(JSON.stringify(payload) + '\n');
    }
  } catch (e) {
    if (msg.id !== undefined) {
      const payload = { jsonrpc: '2.0', id: msg.id, error: { code: -32000, message: e.message } };
      if (framed) writeMcp(payload); else process.stdout.write(JSON.stringify(payload) + '\n');
    }
  }
}
