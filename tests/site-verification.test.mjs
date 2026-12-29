// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VERIFICATION_DIR, checkBuiltVerification, googleMetaTag, loadVerification } from '../scripts/site-verification.mjs';
import { checkSeo } from '../scripts/check-seo.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = 'google0123456789abcdef.html';
const META = 'fixture-verification-token-0000';
const BODY = `google-site-verification: ${FILE}`;

function fixture(config = { googleMeta: META, googleFile: FILE }, body = BODY) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'govsut-verify-'));
  const src = path.join(dir, VERIFICATION_DIR);
  const out = path.join(dir, 'documents/html');
  fs.mkdirSync(src, { recursive: true });
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(src, 'verification.json'), typeof config === 'string' ? config : JSON.stringify(config));
  if (body !== null) fs.writeFileSync(path.join(src, FILE), body);
  return { dir, src, out };
}

test('committed Google verification is on the built Pages site', () => {
  const v = loadVerification(root);
  assert.deepEqual(v.errors, []);
  const html = path.join(root, 'documents/html');
  assert.deepEqual(checkBuiltVerification(root, html, fs.readFileSync(path.join(html, 'index.html'), 'utf8')), []);
  assert.ok(!fs.readFileSync(path.join(html, 'sitemap.xml'), 'utf8').includes(v.googleFile));
  assert.ok(!checkSeo(root).errors.some((e) => e.includes(v.googleFile)));
});

test('planted bad verification sources fail', () => {
  const cases = [
    ['{', BODY, 'not valid JSON'],
    ['null', BODY, 'invalid googleMeta'],
    [{ googleMeta: '"><script>', googleFile: FILE }, BODY, 'invalid googleMeta'],
    [{ googleMeta: META, googleFile: '../index.html' }, BODY, 'invalid googleFile'],
    [{ googleMeta: META }, BODY, 'invalid googleFile'],
    [{ googleMeta: META, googleFile: FILE }, null, 'missing'],
    [{ googleMeta: META, googleFile: FILE }, 'wrong', 'does not match'],
  ];
  for (const [config, body, expected] of cases) {
    const f = fixture(config, body);
    const errors = checkBuiltVerification(f.dir, f.out, '');
    assert.ok(errors.some((e) => e.includes(expected)), `${expected}: ${errors.join(', ')}`);
    fs.rmSync(f.dir, { recursive: true, force: true });
  }
});

test('planted missing built verification fails', () => {
  const f = fixture();
  const home = `<html><head>${googleMetaTag(META)}</head><body></body></html>`;
  assert.equal(checkBuiltVerification(f.dir, f.out, `<html><head></head><body>${googleMetaTag(META)}</body></html>`).length, 2);
  fs.writeFileSync(path.join(f.out, FILE), 'stale');
  assert.deepEqual(checkBuiltVerification(f.dir, f.out, home), [`Pages root missing ${FILE}`]);
  fs.writeFileSync(path.join(f.out, FILE), BODY);
  assert.deepEqual(checkBuiltVerification(f.dir, f.out, home), []);
  fs.rmSync(path.join(f.src, 'verification.json'));
  assert.ok(loadVerification(f.dir).errors[0].includes('verification.json'));
  fs.rmSync(f.dir, { recursive: true, force: true });
});
