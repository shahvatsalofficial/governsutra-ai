// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkAeo } from '../scripts/check-aeo.mjs';
import { checkSeo } from '../scripts/check-seo.mjs';
import { checkDiscoverability } from '../scripts/check-discoverability.mjs';
import { checkRepoSettings } from '../scripts/check-repo-settings.mjs';
import { checkContract } from '../scripts/check-contract.mjs';
import { checkDom } from '../scripts/check-dom.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (script, args = []) => {
  const r = spawnSync(process.execPath, [path.join(root, script), ...args], { cwd: root, encoding: 'utf8', timeout: 30000 });
  if (r.error) throw r.error;
  return r;
};

test('clean AEO, SEO, discoverability, repo settings, contract and DOM checks exit 0', () => {
  for (const script of ['scripts/check-aeo.mjs', 'scripts/check-seo.mjs', 'scripts/check-discoverability.mjs', 'scripts/check-repo-settings.mjs', 'scripts/check-contract.mjs', 'scripts/check-dom.mjs']) {
    const r = run(script);
    assert.equal(r.status, 0, `${script}\n${r.stderr}\n${r.stdout}`);
  }
});

test('check functions pass in-process on the real tree', () => {
  assert.equal(checkAeo(root).errors.length, 0);
  assert.equal(checkSeo(root).errors.length, 0);
  assert.equal(checkDiscoverability(root).length, 0);
  assert.equal(checkRepoSettings(root).length, 0);
  assert.equal(checkContract(root).length, 0);
  assert.equal(checkDom(root).length, 0);
});

test('planted short FAQ lead fails check-aeo', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'govsut-aeo-'));
  fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'documents/html'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'docs/aeo-hype.txt'), 'guarantee\n');
  fs.writeFileSync(path.join(dir, 'docs/faq.json'), JSON.stringify({ updated: '2026-12-28', items: Array.from({ length: 15 }, (_, i) => ({ id: `q${i}`, q: `Q${i}?`, lead: 'Too short.', detail: '' })) }));
  fs.writeFileSync(path.join(dir, 'package.json'), '{"version":"0.3.1"}');
  fs.writeFileSync(path.join(dir, 'README.md'), '# GovernSutra AI\n');
  fs.writeFileSync(path.join(dir, 'llms-full.txt'), 'x');
  assert.ok(checkAeo(dir).errors.length > 0);
  const r = run('scripts/check-aeo.mjs', [`--root=${dir}`]);
  assert.equal(r.status, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('planted missing title fails check-seo', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'govsut-seo-'));
  fs.mkdirSync(path.join(dir, 'documents/html'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'docs/seo'), { recursive: true });
  fs.mkdirSync(path.join(dir, '.github'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'docs/seo/keywords.md'), '- AI governance\n');
  fs.writeFileSync(path.join(dir, 'README.md'), 'AI governance offline\n');
  fs.writeFileSync(path.join(dir, '.github/repo-metadata.json'), JSON.stringify({ description: 'AI governance offline' }));
  fs.writeFileSync(path.join(dir, 'documents/html/index.html'), '<html><body><h1>Home</h1></body></html>');
  fs.writeFileSync(path.join(dir, 'documents/html/sitemap.xml'), '<urlset></urlset>');
  fs.writeFileSync(path.join(dir, 'documents/html/robots.txt'), 'User-agent: *\n');
  fs.writeFileSync(path.join(dir, 'documents/html/404.html'), '<html><head><title>Missing</title></head><body><h1>Missing</h1></body></html>');
  assert.ok(checkSeo(dir).errors.length > 0);
  const r = run('scripts/check-seo.mjs', [`--root=${dir}`]);
  assert.equal(r.status, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('planted ruleset without ci-gate fails check-repo-settings', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'govsut-rules-'));
  fs.mkdirSync(path.join(dir, '.github/rulesets'), { recursive: true });
  fs.mkdirSync(path.join(dir, '.github/workflows'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tests/fixtures'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'tests/fixtures/repo-settings.json'), fs.readFileSync(path.join(root, 'tests/fixtures/repo-settings.json')));
  fs.writeFileSync(path.join(dir, '.github/rulesets/main.json'), JSON.stringify({ rules: [{ type: 'deletion' }] }));
  fs.writeFileSync(path.join(dir, '.github/rulesets/tags.json'), JSON.stringify({ rules: [] }));
  fs.writeFileSync(path.join(dir, '.github/workflows/ci.yml'), 'name: CI\n');
  assert.ok(checkRepoSettings(dir).length > 0);
  const r = run('scripts/check-repo-settings.mjs', [`--root=${dir}`]);
  assert.equal(r.status, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('planted missing discoverability files fail in process', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'govsut-disc-'));
  fs.mkdirSync(path.join(dir, 'docs/seo'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'docs/seo/topics.json'), JSON.stringify({ topics: [] }));
  fs.writeFileSync(path.join(dir, 'README.md'), '# Other\n');
  fs.writeFileSync(path.join(dir, 'CHANGELOG.md'), 'none\n');
  assert.ok(checkDiscoverability(dir).length > 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('planted missing DOM pages fail in process', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'govsut-dom-'));
  fs.mkdirSync(path.join(dir, 'documents/html'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'documents/html/index.html'), '<html><body><h1>A</h1><h1>B</h1></body></html>');
  assert.ok(checkDom(dir).length > 0);
  fs.rmSync(dir, { recursive: true, force: true });
});
