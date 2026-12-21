// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { compareFloor, extractResult, loadFloor, round1 } from '../scripts/scorecard-floor.mjs';
import sample from '../fixtures/sample-system.json' with { type: 'json' };

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

test('extracts OpenSSF JSON and SARIF properties.scorecard', () => {
  const json = extractResult({
    date: '2026-12-20T16:57:23Z',
    repo: { name: 'github.com/shahvatsalofficial/governsutra-ai', commit: '964ca80' },
    score: 6.5,
    checks: [
      { name: 'Pinned-Dependencies', score: 7 },
      { name: 'Fuzzing', score: 0 },
      { name: 'Branch-Protection', score: -1 },
      null,
      { score: 1 },
    ],
  });
  assert.equal(json.score, 6.5);
  assert.equal(json.checks['Pinned-Dependencies'], 7);
  assert.equal(json.checks['Branch-Protection'], -1);
  assert.equal(json.commit, '964ca80');
  const sarif = extractResult({
    runs: [{
      properties: {
        scorecard: {
          score: 6.5,
          commit: 'abc',
          date: '2026-12-20',
          checks: [{ name: 'License', score: 10 }, null, { score: 1 }],
        },
      },
      results: [
        { ruleId: 'Token-Permissions', properties: { score: 10 } },
        { ruleId: 'SAST', properties: { nested: { score: 10 } } },
        { ruleId: 'License', properties: { score: 9 } },
        null,
        { properties: { score: 1 } },
      ],
    }],
  });
  assert.equal(sarif.score, 6.5);
  assert.equal(sarif.checks.License, 10);
  assert.equal(sarif.checks['Token-Permissions'], 10);
  assert.equal(sarif.checks.SAST, 10);
});

test('extractResult rejects unreadable Scorecard payloads', () => {
  assert.throws(() => extractResult(null), /not an object/);
  assert.throws(() => extractResult('x'), /not an object/);
  assert.throws(() => extractResult({}), /no runs/);
  assert.throws(() => extractResult({ runs: [{}] }), /Could not read overall Scorecard score/);
});

test('fails a drop, allows an equal score, and notices a rise', () => {
  const floor = { minScore: 6.5, checks: { License: 10, Fuzzing: 0, 'Branch-Protection': -1 } };
  const drop = compareFloor(floor, { score: 6.4, checks: { License: 10, Fuzzing: 0, 'Branch-Protection': -1 } });
  assert.deepEqual(drop.problems, ['overall 6.4 is below floor 6.5']);
  const checkDrop = compareFloor(floor, { score: 6.5, checks: { License: 9, Fuzzing: 0, 'Branch-Protection': -1 } });
  assert.deepEqual(checkDrop.problems, ['check License 9 is below floor 10']);
  const same = compareFloor(floor, { score: 6.5, checks: { License: 10, Fuzzing: 0, 'Branch-Protection': -1 } });
  assert.equal(same.problems.length, 0);
  assert.equal(same.notices.length, 0);
  const rise = compareFloor(floor, { score: 6.8, checks: { License: 10, Fuzzing: 10, 'Branch-Protection': 3 } });
  assert.equal(rise.problems.length, 0);
  assert.ok(rise.notices.some((n) => n.includes('overall 6.8')));
  assert.ok(rise.notices.some((n) => n.includes('Fuzzing')));
  const missing = compareFloor(floor, { score: 6.5, checks: { License: 10 } });
  assert.ok(missing.problems.some((p) => p.includes('Fuzzing missing')));
});

test('committed floor is the 2026-12-21 refreshed result and cannot be lowered in silence', () => {
  const floor = loadFloor();
  assert.equal(round1(floor.minScore), 7.8);
  assert.equal(floor.commit, '8b24035e44e85864edf6f2cfe22e93c82aaf4693');
  assert.equal(floor.date, '2026-12-21T19:41:30Z');
  assert.equal(Object.keys(floor.checks).length, 18);
  assert.equal(floor.checks['Code-Review'], 0);
  assert.equal(floor.checks['CII-Best-Practices'], 5);
  assert.equal(floor.checks['Pinned-Dependencies'], 10);
  assert.equal(floor.checks['Signed-Releases'], 10);
  assert.equal(floor.checks['Token-Permissions'], 10);
  assert.equal(floor.checks['Branch-Protection'], 4);
  assert.equal(floor.checks.Fuzzing, 10);
  assert.equal(floor.checks.Maintained, 0);
  assert.equal(floor.checks.Contributors, 0);
  assert.equal(floor.checks.License, 10);
  assert.equal(floor.checks.SAST, 10);
  assert.match(floor.policy, /Never lower/);
  assert.match(floor.policy, /8 or higher is not required/);
});

test('the floor script exits 0 on the committed score and 1 on a drop', () => {
  const floor = loadFloor();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-scorecard-'));
  const ok = path.join(dir, 'ok.json');
  const bad = path.join(dir, 'bad.json');
  const checks = Object.entries(floor.checks).map(([name, score]) => ({ name, score }));
  fs.writeFileSync(ok, JSON.stringify({ score: floor.minScore, date: floor.date, repo: { commit: floor.commit }, checks }));
  fs.writeFileSync(bad, JSON.stringify({ score: 7.7, date: floor.date, repo: { commit: floor.commit }, checks }));
  const pass = spawnSync(process.execPath, ['scripts/scorecard-floor.mjs', ok], { cwd: root, encoding: 'utf8' });
  assert.equal(pass.status, 0, pass.stderr);
  assert.match(pass.stdout, /meets floor 7\.8/);
  const fail = spawnSync(process.execPath, ['scripts/scorecard-floor.mjs', bad], { cwd: root, encoding: 'utf8' });
  assert.equal(fail.status, 1);
  assert.match(fail.stderr, /overall 7\.7 is below floor 7\.8/);
  const usage = spawnSync(process.execPath, ['scripts/scorecard-floor.mjs'], { cwd: root, encoding: 'utf8' });
  assert.equal(usage.status, 2);
});

test('Scorecard workflow pins, floor command, and no unpinned npm install', () => {
  const scorecard = fs.readFileSync(path.join(root, '.github/workflows/scorecard.yml'), 'utf8');
  for (const pin of [
    'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
    'ossf/scorecard-action@23f22cd43608bae7a1f1fa2603d7314dee9538a5',
    'github/codeql-action/upload-sarif@536ab0cf61cdc964bbc218ac93b5274e7c297b2c',
    'actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9',
    'actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333',
    'node scripts/scorecard-floor.mjs results.json',
    'results_format: sarif',
    'results_format: json',
    'fail_on_publish_error:',
    'secrets.SCORECARD_TOKEN || github.token',
  ]) {
    assert.ok(scorecard.includes(pin), `scorecard workflow missing ${pin}`);
  }
  const analysis = scorecard.split('  floor:')[0];
  assert.equal(analysis.includes('actions/setup-node'), false, 'publishing job must not use setup-node');
  assert.equal(/\n\s+run:/.test(analysis), false, 'publishing job must not use run steps');
  assert.match(scorecard, /\n {2}floor:/);
  const sign = fs.readFileSync(path.join(root, '.github/workflows/sign-releases.yml'), 'utf8');
  const release = fs.readFileSync(path.join(root, '.github/workflows/release.yml'), 'utf8');
  for (const text of [sign, release]) {
    assert.match(text, /actions\/attest-build-provenance@4d101475d8b20a2381f78447822ac1eab6504dd8/);
    assert.match(text, /\.intoto\.jsonl/);
    assert.match(text, /scripts\/write-intoto\.mjs/);
  }
  for (const file of ['ci.yml', 'release.yml', 'scorecard.yml', 'cflite.yml', 'sign-releases.yml']) {
    const text = fs.readFileSync(path.join(root, '.github/workflows', file), 'utf8');
    assert.equal(/\bnpm install\b/.test(text), false, `${file} must not run unpinned npm install`);
  }
  const ci = fs.readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8');
  assert.match(ci, /npm ci --ignore-scripts --no-audit --no-fund/);
  assert.match(ci, /npm run lint/);
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.devDependencies.eslint, '10.17.0');
  assert.equal(pkg.devDependencies['@eslint/js'], '10.0.1');
  assert.equal(pkg.scripts.lint, 'eslint . --max-warnings 0');
  const rootLock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.equal(rootLock.packages['node_modules/eslint'].version, '10.17.0');
  assert.equal(rootLock.packages['node_modules/@eslint/js'].version, '10.0.1');
  assert.match(rootLock.packages['node_modules/eslint'].integrity, /^sha512-/);
  assert.match(rootLock.packages['node_modules/@eslint/js'].integrity, /^sha512-/);
  const dockerfile = fs.readFileSync(path.join(root, '.clusterfuzzlite/Dockerfile'), 'utf8');
  assert.match(dockerfile, /base-builder-javascript@sha256:[0-9a-f]{64}/);
  assert.match(dockerfile, /^FROM /m);
  const cflite = fs.readFileSync(path.join(root, '.github/workflows/cflite.yml'), 'utf8');
  assert.match(cflite, /actions\/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce/);
  assert.match(cflite, /npm ci --no-audit --no-fund/);
  assert.match(cflite, /fuzz_validate_system\.cjs/);
  assert.match(cflite, /-max_total_time=60/);
  const lock = JSON.parse(fs.readFileSync(path.join(root, '.clusterfuzzlite/jazzer/package-lock.json'), 'utf8'));
  assert.equal(lock.packages['node_modules/@jazzer.js/core'].version, '4.0.0');
  assert.equal(lock.packages['node_modules/tar'].version, '8.1.10');
  assert.match(lock.packages['node_modules/@jazzer.js/core'].integrity, /^sha512-/);
  assert.match(lock.packages['node_modules/tar'].integrity, /^sha512-/);
});

test('ClusterFuzzLite target rejects hostile JSON without throwing on parse errors', async () => {
  const target = require('../.clusterfuzzlite/fuzz_validate_system.cjs');
  await target.fuzz(Buffer.from('not-json'));
  await target.fuzz(Buffer.from('{"id":1}'));
  await target.fuzz(Buffer.from(JSON.stringify(sample)));
});
