// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { ensureWorkspace, registerSystem, updateSystem, retireSystem, doctor, backupWorkspace, restoreWorkspace, migrateWorkspace, verifyAudit } from '../packages/core/index.mjs';
import { findSecrets, redactSecrets, isSecretPath } from '../packages/core/secrets.mjs';
import { loadIntel, matchVulnerabilities } from '../packages/core/intel.mjs';
import {
  scanSecrets, intelScan, stackInventory, scanDataStores, scanIac, scanMcpSecurity, scanCi, exportSarif, exportBom,
  checkProject, discoverDraft, affected, calendar, exportIcs, statusSummary, explainRule, recordIncident, drill,
  evidencePack, importCsv, exportCsv, initTemplate, portfolio, frameworkPacks
} from '../packages/core/features.mjs';
import { handleMcp } from '../packages/mcp/index.mjs';
import { renderUi } from '../packages/ui/index.mjs';
import { uninstallHost, installHost } from '../packages/core/install.mjs';
import sample from '../fixtures/sample-system.json' with { type: 'json' };

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'packages/cli/index.mjs');
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'govsut-rel-'));
const run = (args, cwd = root) => {
  const x = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8', timeout: 45000 });
  if (x.error) throw x.error;
  return x;
};
const sys = (id, over = {}) => ({ ...structuredClone(sample), id, ...over });

test('secrets never return matched values and redact text', () => {
  const hits = findSecrets('token = "supersecretvalue"', { path: 'a.env' });
  assert.ok(hits.length >= 1);
  assert.ok(!JSON.stringify(hits).includes('supersecretvalue'));
  assert.match(redactSecrets('ghp_' + 'a'.repeat(36)), /REDACTED/);
  assert.equal(isSecretPath('.env'), true);
});

test('update, retire, backup, restore, migrate and doctor repair', () => {
  const r = temp(); ensureWorkspace(r); registerSystem(r, sys('UP-1'));
  updateSystem(r, 'UP-1', { name: 'Renamed Assistant' });
  retireSystem(r, 'UP-1');
  const bak = path.join(r, 'bak');
  backupWorkspace(r, bak);
  restoreWorkspace(r, bak);
  migrateWorkspace(r, { dryRun: true });
  const d = doctor(r, { repair: true });
  assert.equal(d.ok, true);
  assert.equal(verifyAudit(r).valid, true);
});

test('intel bundle loads and fixture advisory matches', () => {
  const intel = loadIntel();
  assert.equal(intel.present, true);
  const hits = matchVulnerabilities([{ name: 'openai', version: '0.0.1-vulnerable' }], intel);
  assert.ok(hits.some((h) => h.id === 'GS-TEST-0001' || h.id === 'INTEL-STALE' || h.id === 'INTEL-MISSING'));
});

test('feature scanners run offline on a temp repo', () => {
  const r = temp();
  fs.writeFileSync(path.join(r, 'package.json'), JSON.stringify({ engines: { node: '18' }, dependencies: { openai: '1.0.0', pg: '8.0.0' } }));
  fs.writeFileSync(path.join(r, 'docker-compose.yml'), 'services:\n  db:\n    image: postgres\n    ports:\n      - "5432:5432"\n');
  fs.mkdirSync(path.join(r, '.github', 'workflows'), { recursive: true });
  fs.writeFileSync(path.join(r, '.github', 'workflows', 'ci.yml'), 'jobs:\n  x:\n    steps:\n      - uses: actions/checkout@v4\n');
  fs.writeFileSync(path.join(r, 'main.tf'), 'resource "aws_s3_bucket" "x" { acl = "public-read" }\n');
  fs.writeFileSync(path.join(r, '.mcp.json'), JSON.stringify({ mcpServers: { x: { command: 'npx', args: ['foo'] } } }));
  fs.writeFileSync(path.join(r, 'leak.txt'), 'AKIA' + 'A'.repeat(16));
  assert.ok(scanSecrets(r).findings.length >= 1);
  assert.ok(!JSON.stringify(scanSecrets(r)).includes('AKIA' + 'A'.repeat(16)));
  intelScan(null, r);
  stackInventory(r);
  assert.ok(scanDataStores(r).stores.length >= 1);
  assert.ok(scanIac(r).findings.length >= 1);
  assert.ok(scanMcpSecurity(r).findings.length >= 1);
  assert.ok(scanCi(r).findings.some((f) => f.issue === 'unpinned-action'));
});

test('check, discover, affected, calendar, pack, csv, templates, mcp, ui', () => {
  const r = temp(); ensureWorkspace(r); registerSystem(r, sys('CK-1'));
  const chk = checkProject(r, { repo: r });
  assert.ok(['FAIL', 'PASS_HUMAN_REVIEW_REQUIRED'].includes(chk.decision));
  const d = discoverDraft(r, r);
  assert.equal(d.draft.lifecycle, 'draft');
  affected(r, { model: 'Support-LLM' });
  const cal = calendar(r, { days: 90 });
  assert.match(exportIcs(cal), /BEGIN:VCALENDAR/);
  statusSummary(r);
  explainRule('GOV-004');
  recordIncident(r, { title: 'drill' });
  drill(r);
  const packDir = path.join(r, 'pack');
  evidencePack(r, packDir);
  const csvPath = path.join(r, 'in.csv');
  fs.writeFileSync(csvPath, 'id,name,intendedUse,owner,riskOwner\nCSV-1,Imported,Assist staff,Owner A,Owner B\n');
  const imp = importCsv(r, csvPath);
  assert.equal(imp.imported.length, 1);
  assert.match(exportCsv(r), /CK-1/);
  assert.equal(initTemplate('rag').lifecycle, 'draft');
  portfolio([r]);
  frameworkPacks();
  const listed = handleMcp({ method: 'tools/list', id: 1 }, r);
  assert.ok(listed.tools.every((t) => !['register', 'approve'].includes(t.name)));
  assert.throws(() => handleMcp({ method: 'tools/call', id: 2, params: { name: 'register' } }, r), /write tools/);
  assert.match(renderUi(r), /GovernSutra AI/);
  const bom = exportBom(r);
  assert.equal(bom.bomFormat, 'CycloneDX');
  assert.equal(exportSarif([{ id: 'GOV-001', status: 'fail', reason: 'x' }]).version, '2.1.0');
});

test('uninstall-ide restores or removes GovernSutra files', () => {
  const t = temp();
  installHost({ host: 'cursor', target: t });
  uninstallHost({ host: 'cursor', target: t });
  assert.equal(fs.existsSync(path.join(t, 'governsutra')), false);
});

test('CLI self-test, check, secrets, template, frameworks', () => {
  const r = temp();
  assert.equal(run(['init', '--root', r]).status, 0);
  assert.equal(run(['register', '--root', r, '--input', path.join(root, 'fixtures/sample-system.json')]).status, 0);
  const st = run(['self-test', '--quiet']);
  assert.equal(st.status, 0, st.stderr);
  const chk = run(['check', '--root', r, '--repo', r]);
  assert.ok(chk.status === 0 || chk.status === 2, chk.stderr);
  assert.equal(run(['secrets', '--repo', r]).status, 0);
  assert.equal(run(['template', '--template', 'agent']).status, 0);
  assert.equal(run(['frameworks']).status, 0);
  assert.equal(run(['status', '--root', r]).status, 0);
});
