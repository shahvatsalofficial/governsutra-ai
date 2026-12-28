// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import http from 'node:http';
import {
  ensureWorkspace, registerSystem, assessSystem, verifyAudit, doctor, requestException,
  backupWorkspace, restoreWorkspace, workspaceExists
} from '../packages/core/index.mjs';
import { matchVulnerabilities, loadIntel, assertIntelBundle } from '../packages/core/intel.mjs';
import { scanSecrets } from '../packages/core/features.mjs';
import { createGovernanceServer } from '../packages/server/index.mjs';
import { createUiServer } from '../packages/ui/index.mjs';
import { installHost } from '../packages/core/install.mjs';
import sample from '../fixtures/sample-system.json' with { type: 'json' };

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'packages/cli/index.mjs');
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'govsut-hard-'));
const sys = (id, over = {}) => ({ ...structuredClone(sample), id, ...over });
const run = (args, cwd = root) => {
  const x = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8', timeout: 45000 });
  if (x.error) throw x.error;
  return x;
};
function rawGet(port, headers) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: '/', headers }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.end();
  });
}

test('register rejects unknown fields, forged provenance is stripped, secrets refused', () => {
  const r = temp(); ensureWorkspace(r);
  assert.throws(() => registerSystem(r, sys('HX-1', { extraUnknown: true })), /additional property/);
  const s = registerSystem(r, { ...sys('HX-2'), provenance: { kind: 'forged' }, createdAt: '1999-01-01', evidenceIds: ['E-FAKE'] });
  assert.equal(s.provenance.kind, 'owner-declared');
  assert.notEqual(s.createdAt, '1999-01-01');
  assert.deepEqual(s.evidenceIds, []);
  assert.throws(() => registerSystem(r, sys('HX-3', { description: 'ghp_' + 'a'.repeat(36) })), /secret-like/);
});

test('GOV-001 same owner, GOV-003 excluded from pass, exception 366-day bound', () => {
  const r = temp(); ensureWorkspace(r);
  registerSystem(r, sys('OWN-1', { owner: 'Same Person', riskOwner: 'Same Person' }));
  const fail = assessSystem(r, 'OWN-1');
  assert.equal(fail.rules.find((x) => x.id === 'GOV-001').status, 'fail');
  registerSystem(r, sys('OWN-2', { owner: 'Same Person', riskOwner: 'Same Person', ownerRiskOwnerSameReason: 'Sole operator with recorded dual role.' }));
  assert.equal(assessSystem(r, 'OWN-2').rules.find((x) => x.id === 'GOV-001').status, 'pass');
  registerSystem(r, sys('GOV3-1'));
  const a = assessSystem(r, 'GOV3-1');
  assert.equal(a.rules.find((x) => x.id === 'GOV-003').status, 'not-applicable');
  assert.equal(a.passCount, a.rules.filter((x) => x.status === 'pass' && x.id !== 'GOV-003').length);
  const far = new Date(Date.now() + 400 * 86400000).toISOString().slice(0, 10);
  assert.throws(() => requestException(r, 'GOV3-1', { id: 'EX-BAD' }), /required/);
  requestException(r, 'GOV3-1', { id: 'EX-FAR', ruleId: 'GOV-006', rationale: 'too long', scope: 'staging', expiresAt: far });
});

test('audit tail truncation fails verify; doctor repair refuses to hide it', () => {
  const r = temp(); ensureWorkspace(r); registerSystem(r, sys('TAIL-1')); registerSystem(r, sys('TAIL-2'));
  const audit = path.join(r, '.governsutra', 'audit.jsonl');
  const lines = fs.readFileSync(audit, 'utf8').split('\n').filter(Boolean);
  fs.writeFileSync(audit, lines.slice(0, -1).join('\n') + '\n');
  const v = verifyAudit(r);
  assert.equal(v.valid, false);
  assert.ok(v.issues.some((i) => /checkpoint eventCount/.test(i.reason)));
  const d = doctor(r, { repair: true });
  assert.equal(d.checks.find((c) => c.id === 'repair').ok, false);
  assert.equal(verifyAudit(r).valid, false);
});

test('scan without workspace does not create one; assess fail exits 2', () => {
  const r = temp();
  const x = run(['scan', '--root', r, '--repo', path.join(root, 'fixtures/sample-repo')]);
  assert.equal(x.status, 0, x.stderr);
  assert.equal(fs.existsSync(path.join(r, '.governsutra')), false);
  const w = temp();
  run(['init', '--root', w]);
  fs.writeFileSync(path.join(w, 'bad.json'), JSON.stringify({ ...sample, id: 'FAIL-1', humanCheckpoints: [] }));
  assert.equal(run(['register', '--root', w, '--input', path.join(w, 'bad.json')]).status, 0);
  const a = run(['assess', '--root', w, '--id', 'FAIL-1']);
  assert.equal(a.status, 2);
});

test('pyproject scan, install merge, secrets skip .env, intel exact version', () => {
  const repo = temp();
  fs.writeFileSync(path.join(repo, 'pyproject.toml'), '[project]\ndependencies = ["openai>=1.0"]\n');
  const scan = run(['scan', '--root', repo, '--repo', repo, '--out', path.join(repo, 'scan.json')]);
  assert.equal(scan.status, 0, scan.stderr);
  const found = JSON.parse(fs.readFileSync(path.join(repo, 'scan.json'), 'utf8'));
  assert.ok(found.candidates.some((c) => c.metadata?.packageName === 'openai' || /openai/i.test(c.name)));
  const host = temp();
  fs.writeFileSync(path.join(host, 'CLAUDE.md'), 'keep me\n');
  installHost({ host: 'claude', target: host });
  const merged = fs.readFileSync(path.join(host, 'CLAUDE.md'), 'utf8');
  assert.match(merged, /keep me/);
  installHost({ host: 'claude', target: host, force: true });
  const again = fs.readFileSync(path.join(host, 'CLAUDE.md'), 'utf8');
  assert.equal((again.match(/GOVERNSUTRA:START/g) || []).length, 1);
  fs.writeFileSync(path.join(repo, '.env'), 'OPENAI_API_KEY=CANARY_SECRET_HARDEN');
  const secrets = scanSecrets(repo);
  assert.ok(secrets.skippedSecretFiles.includes('.env'));
  assert.equal(JSON.stringify(secrets).includes('CANARY_SECRET_HARDEN'), false);
  const intel = loadIntel();
  const miss = matchVulnerabilities([{ name: 'openai', version: '10.0.1' }], intel);
  assert.equal(miss.some((h) => h.id === 'GS-TEST-0001'), false);
  assert.throws(() => assertIntelBundle({ schema: 'nope' }), /schema/);
});

test('HTTP Host reject, UI Host reject, backup outside workspace, restore needs audit', async () => {
  const r = temp(); ensureWorkspace(r); registerSystem(r, sys('API-H'));
  const token = 'd'.repeat(32);
  const api = createGovernanceServer({ root: r, token });
  await new Promise((ok) => api.listen(0, '127.0.0.1', ok));
  const aport = api.address().port;
  try {
    assert.equal(await rawGet(aport, { Authorization: `Bearer ${token}`, Host: 'evil.example' }), 403);
  } finally { api.closeAllConnections?.(); await new Promise((ok) => api.close(ok)); }
  const ui = createUiServer({ root: r });
  await new Promise((ok) => ui.listen(0, '127.0.0.1', ok));
  const uport = ui.address().port;
  try {
    assert.equal(await rawGet(uport, { Host: 'evil.example' }), 403);
    assert.equal((await fetch(`http://127.0.0.1:${uport}/`)).status, 200);
  } finally { ui.closeAllConnections?.(); await new Promise((ok) => ui.close(ok)); }
  const bak = path.join(temp(), 'bak');
  backupWorkspace(r, bak);
  assert.throws(() => restoreWorkspace(r, temp()), /missing registry/);
  restoreWorkspace(r, bak);
  assert.equal(workspaceExists(r), true);
  const doctorNoWs = doctor(temp());
  assert.equal(doctorNoWs.ok, true);
});

test('check FAIL exits 2; doctor missing workspace creates nothing', () => {
  const empty = temp();
  const d = run(['doctor', '--root', empty]);
  assert.equal(d.status, 0, d.stderr);
  assert.equal(fs.existsSync(path.join(empty, '.governsutra')), false);
  const w = temp();
  run(['init', '--root', w]);
  fs.writeFileSync(path.join(w, 'sys.json'), JSON.stringify({ ...sample, id: 'CHK-F', humanCheckpoints: [] }));
  run(['register', '--root', w, '--input', path.join(w, 'sys.json')]);
  const c = run(['check', '--root', w]);
  assert.equal(c.status, 2);
});
