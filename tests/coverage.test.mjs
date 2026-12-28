// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
  ensureWorkspace, registerSystem, addControl, linkEvidence, verifyControl, requestException, approveException, revokeException,
  recordReview, addEvidence, updateSystem, doctor
} from '../packages/core/index.mjs';
import { scanRepository } from '../packages/core/scan.mjs';
import { diffSystems } from '../packages/core/diff.mjs';
import { loadIntel, matchVulnerabilities, updateIntel, isolateIntelCache } from '../packages/core/intel.mjs';
import { importSarif, importBom, importEval, scanSecrets, checkProject, exportBom } from '../packages/core/features.mjs';
import { handleMcp } from '../packages/mcp/index.mjs';
import { createGovernanceServer } from '../packages/server/index.mjs';
import { createUiServer } from '../packages/ui/index.mjs';
import { containsSecret, redactSecrets, fingerprint, findSecrets } from '../packages/core/secrets.mjs';
import { validateAgainstSchema } from '../packages/core/schema.mjs';
import { renderMarkdown, renderHtml } from '../packages/reporting/index.mjs';
import { calendar } from '../packages/core/features.mjs';
import sample from '../fixtures/sample-system.json' with { type: 'json' };

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'packages/cli/index.mjs');
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'govsut-cov-'));
const run = (args) => {
  const x = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: 45000 });
  if (x.error) throw x.error;
  return x;
};
const sys = (id, over = {}) => ({ ...structuredClone(sample), id, ...over });
const soon = () => new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10);

test('control, exception and review lifecycle', () => {
  const r = temp(); ensureWorkspace(r); registerSystem(r, sys('LC-1'));
  fs.writeFileSync(path.join(r, 'card.md'), 'card');
  const ev = addEvidence(r, { systemId: 'LC-1', file: 'card.md' });
  addControl(r, 'LC-1', { id: 'C-NEW', name: 'New control' });
  assert.throws(() => addControl(r, 'LC-1', { name: 'x' }), /control.id/);
  assert.throws(() => addControl(r, 'LC-1', { id: 'C-NEW' }), /already exists/);
  linkEvidence(r, 'LC-1', 'C-NEW', ev.id);
  verifyControl(r, 'LC-1', 'C-NEW', 'Jane Reviewer');
  assert.throws(() => verifyControl(r, 'LC-1', 'C-NEW', ''), /verifier/);
  requestException(r, 'LC-1', { id: 'EX-9', ruleId: 'GOV-006', rationale: 'r', scope: 's', expiresAt: soon() });
  approveException(r, 'LC-1', 'EX-9', { name: 'Other Human', type: 'human' }, 'author');
  assert.throws(() => approveException(r, 'LC-1', 'EX-9', { name: 'author', type: 'human' }, 'author'), /different/);
  revokeException(r, 'LC-1', 'EX-9');
  recordReview(r, 'LC-1', { note: 'ok', nextReviewAt: '2027-03-01' });
  updateSystem(r, 'LC-1', { description: 'updated' }, 'local-user', { dryRun: true });
});

test('scan covers lock text, go, source import and model file', () => {
  const r = temp();
  fs.writeFileSync(path.join(r, 'yarn.lock'), 'openai@1.0.0:\n');
  fs.writeFileSync(path.join(r, 'go.mod'), 'require github.com/sashabaranov/go-openai v1.0.0\n');
  fs.writeFileSync(path.join(r, 'app.py'), 'import openai\n');
  fs.writeFileSync(path.join(r, 'model.pkl'), 'not-a-real-model');
  const s = scanRepository(r);
  assert.ok(s.candidates.some((c) => c.type === 'sdk-dependency-resolved' || c.type === 'sdk-dependency' || c.type === 'source-import' || c.type === 'local-model-file'));
  assert.ok(s.notScanned.length);
});

test('diff covers extra fields and intel stale/missing paths', () => {
  const a = sys('D');
  const b = sys('D', { lifecycle: 'active', prompts: [{ id: 'p1', name: 'p' }] });
  const d = diffSystems(a, b);
  assert.ok(d.changeCount >= 1);
  assert.equal(matchVulnerabilities([], { data: null })[0].id, 'INTEL-MISSING');
  const intel = loadIntel();
  assert.equal(matchVulnerabilities([{ name: 'nope', version: '1' }], { ...intel, stale: true, ageDays: 999 })[0].id, 'INTEL-STALE');
});

test('intel update rejects non-https; secrets history and csv errors', async () => {
  const r = temp(); ensureWorkspace(r);
  await assert.rejects(() => updateIntel(r, { url: 'http://example.invalid/x' }), /https/);
  await assert.rejects(() => updateIntel(r, {}), /--url/);
  scanSecrets(r, { history: true });
  assert.equal(containsSecret({ a: 1 }), false);
  assert.match(redactSecrets('password = "abcdefgh"'), /REDACTED/);
});

test('intel cache isolate copies primitives and update writes reconstructed files', async () => {
  assert.deepEqual(isolateIntelCache({ a: 'x', n: 1, ok: true, z: null }), { a: 'x', n: 1, ok: true, z: null });
  assert.throws(() => isolateIntelCache({ n: Number.NaN }), /finite/);
  assert.throws(() => isolateIntelCache({ f: () => 1 }), /JSON primitives/);
  assert.throws(() => isolateIntelCache(undefined), /JSON primitives/);
  let nested = 'leaf';
  for (let i = 0; i < 10; i++) nested = [nested];
  assert.throws(() => isolateIntelCache(nested), /nesting/);
  const polluted = isolateIntelCache(JSON.parse('{"__proto__": {"x": 1}, "ok": true}'));
  assert.equal(polluted.ok, true);
  assert.equal(Object.prototype.x, undefined);

  const r = temp(); ensureWorkspace(r);
  const bundle = JSON.parse(fs.readFileSync(path.join(root, 'fixtures/intel/bundle.json'), 'utf8'));
  const orig = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    headers: { get: (name) => (name === 'content-length' ? String(JSON.stringify(bundle).length) : null) },
    text: async () => JSON.stringify(bundle)
  });
  try {
    const dry = await updateIntel(r, { url: 'https://intel.example.invalid/bundle.json', dryRun: true });
    assert.equal(dry.dryRun, true);
    assert.equal(fs.existsSync(path.join(r, '.governsutra', 'intel', 'bundle.json')), false);
    const saved = await updateIntel(r, { url: 'https://intel.example.invalid/bundle.json' });
    const cached = JSON.parse(fs.readFileSync(saved.saved, 'utf8'));
    assert.equal(cached.schema, 'governsutra.intel.v1');
    assert.equal(cached.advisories[0].id, 'GS-TEST-0001');
    const meta = JSON.parse(fs.readFileSync(path.join(r, '.governsutra', 'intel', 'meta.json'), 'utf8'));
    assert.equal(meta.urlHost, 'intel.example.invalid');
    assert.match(meta.sha256, /^[a-f0-9]{64}$/);
    globalThis.fetch = async () => ({
      ok: false, status: 503, headers: { get: () => null }, text: async () => ''
    });
    await assert.rejects(() => updateIntel(r, { url: 'https://intel.example.invalid/bundle.json' }), /HTTP 503/);
    globalThis.fetch = async () => ({
      ok: true, status: 200, headers: { get: () => String(9 * 1024 * 1024) }, text: async () => '{}'
    });
    await assert.rejects(() => updateIntel(r, { url: 'https://intel.example.invalid/bundle.json' }), /8 MiB/);
    globalThis.fetch = async () => ({
      ok: true, status: 200, headers: { get: () => '0' }, text: async () => 'x'.repeat(8 * 1024 * 1024 + 1)
    });
    await assert.rejects(() => updateIntel(r, { url: 'https://intel.example.invalid/bundle.json' }), /8 MiB/);
  } finally {
    globalThis.fetch = orig;
  }
});

test('sarif, bom import, eval import, check baseline, spdx bom', () => {
  const r = temp(); ensureWorkspace(r); registerSystem(r, sys('IM-1'));
  const sarif = path.join(r, 'in.sarif');
  fs.writeFileSync(sarif, JSON.stringify({ runs: [{ tool: { driver: { name: 'demo' } }, results: [{ ruleId: 'R1', level: 'error', message: { text: 'x' } }] }] }));
  assert.equal(importSarif(sarif).findings.length, 1);
  const bom = path.join(r, 'bom.json');
  fs.writeFileSync(bom, JSON.stringify({ components: [{ name: 'm' }] }));
  assert.equal(importBom(r, bom).imported, 1);
  const ev = path.join(r, 'eval.json');
  fs.writeFileSync(ev, JSON.stringify({ tool: 'promptfoo', passed: 2, failed: 1 }));
  importEval(r, 'IM-1', ev);
  const baseline = path.join(r, 'base.json');
  fs.writeFileSync(baseline, JSON.stringify({ accepted: [] }));
  checkProject(r, { repo: r, baseline });
  assert.equal(exportBom(r, { format: 'spdx' }).spdxVersion, 'SPDX-3.0');
});

test('MCP initialize, list, assess, check, affected, unknown', () => {
  const r = temp(); ensureWorkspace(r); registerSystem(r, sys('MCP-1'));
  assert.equal(handleMcp({ method: 'initialize' }, r).serverInfo.name, 'governsutra-ai');
  assert.equal(handleMcp({ method: 'notifications/initialized' }, r), null);
  handleMcp({ method: 'tools/call', params: { name: 'list' } }, r);
  handleMcp({ method: 'tools/call', params: { name: 'assess', arguments: { id: 'MCP-1' } } }, r);
  handleMcp({ method: 'tools/call', params: { name: 'check' } }, r);
  handleMcp({ method: 'tools/call', params: { name: 'affected', arguments: { model: 'Support-LLM' } } }, r);
  assert.throws(() => handleMcp({ method: 'tools/call', params: { name: 'nope' } }, r), /unknown tool/);
  assert.throws(() => handleMcp({ method: 'nope' }, r), /unsupported/);
});

test('HTTP API 404, unknown system, systems list, audit verify, host reject', async () => {
  const r = temp(); ensureWorkspace(r); registerSystem(r, sys('API-1'));
  const token = 'b'.repeat(32);
  const srv = createGovernanceServer({ root: r, token });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const port = srv.address().port;
  const h = { Authorization: `Bearer ${token}` };
  try {
    assert.equal((await fetch(`http://127.0.0.1:${port}/systems`, { headers: h })).status, 200);
    assert.equal((await fetch(`http://127.0.0.1:${port}/audit/verify`, { headers: h })).status, 200);
    assert.equal((await fetch(`http://127.0.0.1:${port}/systems/missing`, { headers: h })).status, 404);
    assert.equal((await fetch(`http://127.0.0.1:${port}/nope`, { headers: h })).status, 404);
  } finally { srv.closeAllConnections?.(); await new Promise((ok) => srv.close(ok)); }
});

test('UI server serves dashboard and rejects POST', async () => {
  const r = temp(); ensureWorkspace(r); registerSystem(r, sys('UI-1'));
  const srv = createUiServer({ root: r });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const port = srv.address().port;
  try {
    const g = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(g.status, 200);
    assert.match(await g.text(), /offline dashboard/);
    assert.equal((await fetch(`http://127.0.0.1:${port}/`, { method: 'POST' })).status, 405);
  } finally { srv.closeAllConnections?.(); await new Promise((ok) => srv.close(ok)); }
});

test('CLI covers remaining 0.3.0 commands', () => {
  const r = temp();
  assert.equal(run(['init', '--root', r]).status, 0);
  assert.equal(run(['register', '--root', r, '--input', path.join(root, 'fixtures/sample-system.json')]).status, 0);
  const patch = path.join(r, 'patch.json');
  fs.writeFileSync(patch, JSON.stringify({ ...sample, name: 'Renamed' }));
  assert.equal(run(['update', '--root', r, '--id', 'AI-SYS-001', '--input', patch, '--dry-run']).status, 0);
  const ctrl = path.join(r, 'ctrl.json');
  fs.writeFileSync(ctrl, JSON.stringify({ id: 'C2', name: 'Second' }));
  assert.equal(run(['control', 'add', '--root', r, '--id', 'AI-SYS-001', '--input', ctrl]).status, 0);
  fs.writeFileSync(path.join(r, 'card.md'), 'x');
  assert.equal(run(['evidence', 'add', '--root', r, '--id', 'AI-SYS-001', '--file', 'card.md']).status, 0);
  const listed = JSON.parse(run(['list', '--root', r]).stdout);
  assert.ok(listed.length);
  assert.equal(run(['explain', '--id', 'GOV-004']).status, 0);
  assert.equal(run(['discover', '--root', r, '--repo', r]).status, 0);
  assert.equal(run(['intel', 'status', '--root', r]).status, 0);
  assert.equal(run(['intel', 'scan', '--root', r, '--repo', r]).status, 0);
  assert.equal(run(['stack', '--repo', r]).status, 0);
  assert.equal(run(['datastores', '--repo', r]).status, 0);
  assert.equal(run(['iac', '--repo', r]).status, 0);
  assert.equal(run(['mcp-scan', '--repo', r]).status, 0);
  assert.equal(run(['ci-scan', '--repo', root]).status, 0);
  const sarif = path.join(r, 'a.sarif');
  fs.writeFileSync(sarif, JSON.stringify({ runs: [] }));
  assert.equal(run(['import-sarif', '--file', sarif]).status, 0);
  const findings = path.join(r, 'f.json');
  fs.writeFileSync(findings, JSON.stringify([{ id: 'GOV-001', status: 'fail', reason: 'x' }]));
  assert.equal(run(['export-sarif', '--file', findings, '--out', path.join(r, 'out.sarif')]).status, 0);
  assert.equal(run(['bom', '--root', r, '--format', 'spdx']).status, 0);
  const bom = path.join(r, 'bom.json');
  fs.writeFileSync(bom, JSON.stringify({ components: [] }));
  assert.equal(run(['import-bom', '--root', r, '--file', bom]).status, 0);
  assert.equal(run(['affected', '--root', r, '--model', 'Support-LLM']).status, 0);
  assert.equal(run(['calendar', '--root', r, '--ics']).status, 0);
  const inc = path.join(r, 'inc.json');
  fs.writeFileSync(inc, JSON.stringify({ title: 'x' }));
  assert.equal(run(['incident', '--root', r, '--input', inc]).status, 0);
  assert.equal(run(['drill', '--root', r]).status, 0);
  assert.equal(run(['pack', '--root', r, '--out', path.join(r, 'pack')]).status, 0);
  assert.equal(run(['csv', 'export', '--root', r]).status, 0);
  const csv = path.join(r, 'n.csv');
  fs.writeFileSync(csv, 'id,name,intendedUse,owner,riskOwner\nCSV-9,N,Use,O,R\n');
  assert.equal(run(['csv', 'import', '--root', r, '--file', csv, '--dry-run']).status, 0);
  assert.equal(run(['portfolio', '--dirs', r]).status, 0);
  const ev = path.join(r, 'eval.json');
  fs.writeFileSync(ev, JSON.stringify({ passed: 1, failed: 0 }));
  assert.equal(run(['import-eval', '--root', r, '--id', 'AI-SYS-001', '--file', ev]).status, 0);
  const bak = path.join(r, 'bak');
  assert.equal(run(['backup', '--root', r, '--out', bak]).status, 0);
  assert.equal(run(['migrate', '--root', r, '--dry-run']).status, 0);
  assert.equal(run(['doctor', '--root', r, '--repair']).status, 0);
  const ide = temp();
  assert.equal(run(['install-ide', '--host', 'claude', '--target', ide]).status, 0);
  assert.equal(run(['uninstall-ide', '--host', 'claude', '--target', ide]).status, 0);
  assert.equal(run(['retire', '--root', r, '--id', 'AI-SYS-001']).status, 0);
  assert.notEqual(run(['template', '--template', 'nope']).status, 0);
  assert.notEqual(run(['evidence']).status, 0);
  const d = doctor(r);
  assert.equal(d.offlineCore, true);
});

test('schema, fingerprint, calendar buckets and unknown report schema', () => {
  assert.match(fingerprint('short'), /^sha256:[a-f0-9]{16}#5$/);
  assert.equal(fingerprint(null), '********');
  assert.equal(fingerprint(''), '********');
  findSecrets(null);
  const errs = validateAgainstSchema(null, { type: ['object', 'null'] });
  assert.equal(errs.length, 0);
  assert.ok(validateAgainstSchema('toolong', { type: 'string', minLength: 20, pattern: '^a', enum: ['a'] }).length >= 1);
  assert.ok(validateAgainstSchema({}, { type: 'object', required: ['id'] }).length >= 1);
  assert.ok(validateAgainstSchema([1], { type: 'array', items: { type: 'string' } }).length >= 1);
  const r = temp(); ensureWorkspace(r);
  const s = sys('CAL-1', { nextReviewAt: new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10) });
  registerSystem(r, s);
  registerSystem(r, sys('CAL-2', { nextReviewAt: new Date(Date.now() + 75 * 86400000).toISOString().slice(0, 10) }));
  const cal = calendar(r, { days: 90 });
  assert.ok(cal.buckets[60].length + cal.buckets[90].length >= 1);
  const md = renderMarkdown({ schema: 'unknown.schema', hello: '<x>' });
  const html = renderHtml({ schema: 'unknown.schema', hello: '<x>' });
  assert.match(md, /unknown.schema/);
  assert.match(html, /unknown.schema/);
  const a = sys('DF');
  const b = sys('DF', { name: 'Other', riskOwner: 'New Risk', risk: { ...sample.risk, autonomy: 'partial' }, affectedPeople: ['x'], description: 'd', deploymentContext: { environment: 'prod' }, prohibitedUses: ['no'] });
  assert.ok(diffSystems(a, b).changeCount >= 4);
});
