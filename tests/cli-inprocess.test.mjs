// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// In-process CLI coverage. Spawned CLI runs are not counted by the coverage reporter.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, main } from '../packages/cli/index.mjs';
import sample from '../fixtures/sample-system.json' with { type: 'json' };

const rootPkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'govsut-inp-'));

async function capture(argv) {
  const logs = [];
  const errs = [];
  const orig = console.log;
  const origErr = console.error;
  console.log = (...a) => logs.push(a.join(' '));
  console.error = (...a) => errs.push(a.join(' '));
  const prev = process.exitCode;
  process.exitCode = 0;
  try {
    await main(argv);
    return { logs: logs.join('\n'), errs: errs.join('\n'), code: process.exitCode || 0 };
  } finally {
    console.log = orig;
    console.error = origErr;
    process.exitCode = prev;
  }
}

test('parse rejects empty, unknown, duplicate and missing values', () => {
  assert.throws(() => parse(['--']), /Invalid argument/);
  assert.throws(() => parse(['--nope']), /Unknown option/);
  assert.throws(() => parse(['--root', 'a', '--root', 'b']), /Duplicate/);
  assert.throws(() => parse(['--root']), /Missing value/);
  const o = parse(['list', '--root', '.', '--force']);
  assert.equal(o.force, true);
});

test('in-process CLI walks register, mutate, intel and export commands', async () => {
  const r = temp();
  await capture(['init', '--root', r]);
  const input = path.join(r, 'sys.json');
  fs.writeFileSync(input, JSON.stringify(sample));
  await capture(['register', '--root', r, '--input', input]);
  await capture(['list', '--root', r]);
  await capture(['assess', '--root', r, '--id', 'AI-SYS-001', '--format', 'md']);
  await capture(['assess', '--root', r, '--id', 'AI-SYS-001', '--format', 'html']);
  await assert.rejects(() => capture(['assess', '--root', r, '--id', 'AI-SYS-001', '--format', 'pdf']), /json, md or html/);
  const out = path.join(r, 'rep');
  await capture(['report', '--root', r, '--id', 'AI-SYS-001', '--out', out]);
  fs.writeFileSync(path.join(r, 'card.md'), 'card');
  await capture(['evidence', 'add', '--root', r, '--id', 'AI-SYS-001', '--file', 'card.md', '--verifier', 'Jane']);
  await capture(['evidence', 'verify', '--root', r, '--id', 'AI-SYS-001']);
  await assert.rejects(() => capture(['evidence', '--root', r]), /evidence add/);
  const ctrl = path.join(r, 'c.json');
  fs.writeFileSync(ctrl, JSON.stringify({ id: 'C9', name: 'Nine' }));
  await capture(['control', 'add', '--root', r, '--id', 'AI-SYS-001', '--input', ctrl]);
  await assert.rejects(() => capture(['control', '--root', r]), /control add/);
  const ex = path.join(r, 'ex.json');
  const soon = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
  fs.writeFileSync(ex, JSON.stringify({ id: 'EX-2', ruleId: 'GOV-006', rationale: 'r', scope: 's', expiresAt: soon }));
  await capture(['exception', 'request', '--root', r, '--id', 'AI-SYS-001', '--input', ex]);
  await capture(['exception', 'approve', '--root', r, '--id', 'AI-SYS-001', '--exception', 'EX-2', '--approver', 'Other Human', '--actor', 'author']);
  await capture(['exception', 'revoke', '--root', r, '--id', 'AI-SYS-001', '--exception', 'EX-2']);
  await assert.rejects(() => capture(['exception', '--root', r]), /exception request/);
  const rev = path.join(r, 'rev.json');
  fs.writeFileSync(rev, JSON.stringify({ note: 'ok', nextReviewAt: '2027-04-01' }));
  await capture(['review', '--root', r, '--id', 'AI-SYS-001', '--input', rev]);
  const patch = path.join(r, 'p.json');
  fs.writeFileSync(patch, JSON.stringify({ ...sample, name: 'Renamed' }));
  await capture(['update', '--root', r, '--id', 'AI-SYS-001', '--input', patch, '--dry-run']);
  await capture(['scan', '--root', r, '--repo', path.join(rootPkg, 'fixtures/sample-repo'), '--out', path.join(r, 'scan.json')]);
  await capture(['diff', '--a', input, '--b', patch, '--format', 'md']);
  await capture(['audit', 'verify', '--root', r]);
  await capture(['self-test', '--quiet']);
  await capture(['check', '--root', r, '--repo', r]);
  await capture(['status', '--root', r]);
  await capture(['explain', '--id', 'GOV-001']);
  await capture(['discover', '--root', r, '--repo', r]);
  await capture(['secrets', '--repo', r, '--history']);
  await capture(['intel', 'status', '--root', r]);
  await capture(['intel', 'scan', '--root', r, '--repo', r]);
  await assert.rejects(() => capture(['intel', 'nope', '--root', r]), /intel status/);
  await capture(['stack', '--repo', r]);
  await capture(['datastores', '--repo', r]);
  await capture(['iac', '--repo', r]);
  await capture(['mcp-scan', '--repo', r]);
  await capture(['ci-scan', '--repo', rootPkg]);
  const sarif = path.join(r, 'x.sarif');
  fs.writeFileSync(sarif, JSON.stringify({ runs: [] }));
  await capture(['import-sarif', '--file', sarif]);
  const findings = path.join(r, 'f.json');
  fs.writeFileSync(findings, JSON.stringify({ findings: [{ id: 'A', status: 'fail', reason: 'x' }] }));
  await capture(['export-sarif', '--file', findings]);
  await capture(['bom', '--root', r]);
  await capture(['bom', '--root', r, '--format', 'spdx', '--out', path.join(r, 'bom.json')]);
  await capture(['import-bom', '--root', r, '--file', path.join(r, 'bom.json')]);
  await capture(['affected', '--root', r, '--package', 'openai', '--cve', 'CVE-0']);
  await capture(['calendar', '--root', r, '--days', '30']);
  const inc = path.join(r, 'i.json');
  fs.writeFileSync(inc, JSON.stringify({ title: 't' }));
  await capture(['incident', '--root', r, '--input', inc]);
  await capture(['drill', '--root', r]);
  await capture(['pack', '--root', r, '--out', path.join(r, 'pack'), '--as-of', '2026-12-20']);
  await capture(['csv', 'export', '--root', r, '--out', path.join(r, 'out.csv')]);
  await assert.rejects(() => capture(['csv', '--root', r]), /csv import/);
  await capture(['template', '--template', 'saas-assistant']);
  await capture(['portfolio', '--dirs', r]);
  const ev = path.join(r, 'e.json');
  fs.writeFileSync(ev, JSON.stringify({ results: { passed: 1, failed: 0 } }));
  await capture(['import-eval', '--root', r, '--id', 'AI-SYS-001', '--file', ev]);
  await capture(['frameworks']);
  const bak = path.join(r, 'bak');
  await capture(['backup', '--root', r, '--out', bak]);
  await capture(['migrate', '--root', r, '--dry-run']);
  await capture(['doctor', '--root', r, '--repair']);
  const ide = temp();
  await capture(['install-ide', '--host', 'gemini', '--target', ide, '--dry-run']);
  await capture(['install-ide', '--host', 'gemini', '--target', ide]);
  await capture(['uninstall-ide', '--host', 'gemini', '--target', ide, '--dry-run']);
  await capture(['uninstall-ide', '--host', 'gemini', '--target', ide]);
  await capture(['retire', '--root', r, '--id', 'AI-SYS-001', '--dry-run']);
  await capture(['help']);
  await capture(['--version']);
  await capture(['version']);
  await assert.rejects(() => capture(['no-such']), /Unknown command/);
  await assert.rejects(() => capture(['serve', '--root', r]), /24 characters/);
});
