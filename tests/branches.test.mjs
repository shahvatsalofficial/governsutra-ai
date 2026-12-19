// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ensureWorkspace, registerSystem, addControl, linkEvidence, verifyControl, doctor, addEvidence } from '../packages/core/index.mjs';
import { diffSystems } from '../packages/core/diff.mjs';
import { updateIntel, matchVulnerabilities, loadIntel } from '../packages/core/intel.mjs';
import { scanSecrets, scanMcpSecurity, importCsv, checkProject, calendar, scanCi, scanIac, scanDataStores } from '../packages/core/features.mjs';
import { createGovernanceServer } from '../packages/server/index.mjs';
import sample from '../fixtures/sample-system.json' with { type: 'json' };

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'govsut-br-'));
const sys = (id, over = {}) => ({ ...structuredClone(sample), id, ...over });

test('diff MCP metadata, invalid URL, missing lists', () => {
  const a = sys('M1', { tools: [{ name: 'T', command: 'node', url: 'https://mcp.example/x', env: { TOKEN: 'x' }, permissions: ['read'] }] });
  const b = sys('M1', { tools: [{ name: 'T', command: 'node', url: 'not a url', env: { TOKEN: 'y' }, permissions: ['read'] }] });
  assert.ok(diffSystems(a, b).changeCount >= 1);
  const c = { id: 'Z', name: 'Z', intendedUse: 'u' };
  const d = { id: 'Z', name: 'Z2', intendedUse: 'u' };
  assert.ok(diffSystems(c, d).changeCount >= 1);
});

test('intel update network failure and kev match', async () => {
  const r = temp(); ensureWorkspace(r);
  await assert.rejects(() => updateIntel(r, { url: 'https://127.0.0.1:1/bundle.json' }));
  const intel = loadIntel();
  const hits = matchVulnerabilities([{ name: 'evil-pkg', version: '1.0.0' }], intel);
  assert.ok(hits.length >= 1);
});

test('secret history, hidden unicode, csv skip and formula, ci extra findings', () => {
  const r = temp();
  spawnSync('git', ['init'], { cwd: r });
  spawnSync('git', ['config', 'user.email', 't@example.invalid'], { cwd: r });
  spawnSync('git', ['config', 'user.name', 't'], { cwd: r });
  fs.writeFileSync(path.join(r, 'old.txt'), 'ghp_' + 'b'.repeat(36));
  spawnSync('git', ['add', 'old.txt'], { cwd: r });
  spawnSync('git', ['commit', '-m', 'x'], { cwd: r });
  fs.writeFileSync(path.join(r, 'old.txt'), 'clean');
  scanSecrets(r, { history: true });
  fs.writeFileSync(path.join(r, 'AGENTS.md'), 'hello\u200bworld');
  fs.writeFileSync(path.join(r, '.mcp.json'), JSON.stringify({ mcpServers: { remote: { url: 'https://example.invalid/mcp' }, npx: { command: 'npx', args: ['x'] } } }));
  assert.ok(scanMcpSecurity(r).findings.length >= 1);
  fs.mkdirSync(path.join(r, '.github', 'workflows'), { recursive: true });
  fs.writeFileSync(path.join(r, '.github', 'workflows', 'bad.yml'), 'on: pull_request_target\npermissions: write-all\njobs:\n  x:\n    steps:\n      - uses: actions/checkout@main\n      - run: echo ${{ github.event.pull_request.title }}\n');
  const ci = scanCi(r);
  assert.ok(ci.findings.length >= 2);
  fs.writeFileSync(path.join(r, 'Dockerfile'), 'FROM node:latest\n');
  scanIac(r);
  fs.writeFileSync(path.join(r, '.env.example'), 'X=1');
  scanDataStores(r);
  ensureWorkspace(r);
  const csv = path.join(r, 'a.csv');
  fs.writeFileSync(csv, 'id,name,intendedUse,owner,riskOwner\nCSV-1,N,U,O,R\nCSV-1,N,U,O,R\n');
  const first = importCsv(r, csv);
  assert.equal(first.imported.length, 1);
  assert.equal(first.skipped.length, 1);
  assert.throws(() => importCsv(r, path.join(r, 'missing.csv')));
  const bad = path.join(r, 'bad.csv');
  fs.writeFileSync(bad, 'id,name\nA,B\n');
  assert.throws(() => importCsv(r, bad), /missing column/);
});

test('control errors, evidence secret body, doctor torn audit, check baseline hit', () => {
  const r = temp(); ensureWorkspace(r); registerSystem(r, sys('BR-1'));
  assert.throws(() => linkEvidence(r, 'BR-1', 'nope', 'E'), /Unknown control/);
  addControl(r, 'BR-1', { id: 'C1', name: 'c' });
  assert.throws(() => linkEvidence(r, 'BR-1', 'C1', 'missing'), /Unknown evidence/);
  assert.throws(() => verifyControl(r, 'BR-1', 'C1', 'Jane'), /no linked evidence/);
  fs.writeFileSync(path.join(r, 'sec.md'), 'token = "abcdefghijk"');
  assert.throws(() => addEvidence(r, { systemId: 'BR-1', file: 'sec.md' }), /secret-like/);
  const audit = path.join(r, '.governsutra', 'audit.jsonl');
  fs.appendFileSync(audit, '{torn');
  const d = doctor(r, { repair: true });
  assert.ok(d.checks.some((c) => c.id === 'repair'));
  const baseline = path.join(r, 'base.json');
  fs.writeFileSync(path.join(r, 'package.json'), JSON.stringify({ dependencies: { openai: '1.0.0' } }));
  const chk = checkProject(r, { repo: r });
  const accepted = chk.undeclared.map((g) => `${g.type}:${g.name}`);
  fs.writeFileSync(baseline, JSON.stringify({ accepted }));
  checkProject(r, { repo: r, baseline });
  registerSystem(r, sys('BR-2', { models: [{ provider: 'Example Model Provider', name: 'Support-LLM', version: '2024-01-01', deployment: 'hosted-api' }], nextReviewAt: new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10) }));
  calendar(r, { days: 90 });
});

test('API missing workspace 404 and MCP stdio initialize', async () => {
  const empty = temp();
  const token = 'c'.repeat(32);
  const srv = createGovernanceServer({ root: empty, token });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const port = srv.address().port;
  try {
    const res = await fetch(`http://127.0.0.1:${port}/health`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(res.status, 404);
  } finally { srv.closeAllConnections?.(); await new Promise((ok) => srv.close(ok)); }

  const r = temp(); ensureWorkspace(r);
  const child = spawn(process.execPath, [path.join(root, 'packages/cli/index.mjs'), 'mcp', '--root', r], { stdio: ['pipe', 'pipe', 'pipe'] });
  const out = await new Promise((resolve, reject) => {
    let buf = '';
    const t = setTimeout(() => { child.kill(); reject(new Error('mcp timeout')); }, 8000);
    child.stdout.on('data', (c) => { buf += c; if (buf.includes('\n')) { clearTimeout(t); child.kill(); resolve(buf); } });
    child.on('error', reject);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) + '\n');
  });
  assert.match(out, /governsutra-ai/);
});
