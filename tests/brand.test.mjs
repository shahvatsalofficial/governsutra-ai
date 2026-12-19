// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { renderHtml } from '../packages/reporting/index.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('brand checker passes for required logo and README picture', () => {
  const r = spawnSync(process.execPath, [path.join(root, 'scripts/check-brand.mjs')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr || r.stdout);
});

test('HTML reports embed logo, favicon and theme bootstrap', () => {
  const html = renderHtml({ schema: 'unknown.schema', hello: 'x' });
  assert.match(html, /data:image\/svg\+xml;base64,/);
  assert.match(html, /alt="GovernSutra AI"/);
  assert.match(html, /data-theme-choice/);
  assert.match(html, /gs-theme/);
});

test('CLI --version honours NO_COLOR and still prints the version', () => {
  const env = { ...process.env, NO_COLOR: '1' };
  const r = spawnSync(process.execPath, [path.join(root, 'packages/cli/index.mjs'), '--version'], { encoding: 'utf8', env });
  assert.equal(r.status, 0);
  assert.equal(r.stdout.includes('\u001b['), false);
  assert.match(r.stdout, /GovernSutra AI/);
  assert.match(r.stdout, /0\.3\.0/);
});

test('README picture files exist on disk', () => {
  assert.ok(fs.existsSync(path.join(root, 'assets/brand/logo-horizontal-light.svg')));
  assert.ok(fs.existsSync(path.join(root, 'assets/brand/logo-horizontal-dark.svg')));
});
