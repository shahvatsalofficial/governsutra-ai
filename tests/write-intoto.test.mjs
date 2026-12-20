// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeIntotoFromBundle } from '../scripts/write-intoto.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function bundleFor(statement) {
  return {
    dsseEnvelope: {
      payload: Buffer.from(JSON.stringify(statement), 'utf8').toString('base64'),
    },
  };
}

test('writeIntotoFromBundle writes a parsed in-toto statement', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-intoto-'));
  const bundlePath = path.join(dir, 'bundle.sigstore.json');
  const outPath = path.join(dir, 'pkg.tgz.intoto.jsonl');
  const statement = { _type: 'https://in-toto.io/Statement/v1', subject: [{ name: 'pkg.tgz' }] };
  fs.writeFileSync(bundlePath, JSON.stringify(bundleFor(statement)));
  const parsed = writeIntotoFromBundle(bundlePath, outPath);
  assert.equal(parsed._type, statement._type);
  assert.equal(fs.readFileSync(outPath, 'utf8'), `${JSON.stringify(statement)}\n`);
});

test('writeIntotoFromBundle rejects hostile or incomplete input', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-intoto-bad-'));
  const bundlePath = path.join(dir, 'bundle.sigstore.json');
  const outPath = path.join(dir, 'pkg.tgz.intoto.jsonl');
  assert.throws(() => writeIntotoFromBundle('', outPath), /bundle path/);
  assert.throws(() => writeIntotoFromBundle(bundlePath, ''), /output path/);
  assert.throws(() => writeIntotoFromBundle(bundlePath, 'out.json'), /intoto\.jsonl/);
  fs.writeFileSync(bundlePath, '');
  assert.throws(() => writeIntotoFromBundle(bundlePath, outPath), /empty or too large/);
  fs.writeFileSync(bundlePath, '{}');
  assert.throws(() => writeIntotoFromBundle(bundlePath, outPath), /dsseEnvelope/);
  fs.writeFileSync(bundlePath, JSON.stringify({ dsseEnvelope: { payload: Buffer.from('[1,2,3]').toString('base64') } }));
  assert.throws(() => writeIntotoFromBundle(bundlePath, outPath), /not an object/);
  fs.writeFileSync(bundlePath, JSON.stringify({ dsseEnvelope: { payload: Buffer.from('not-json-payload').toString('base64') } }));
  assert.throws(() => writeIntotoFromBundle(bundlePath, outPath), /Unexpected|JSON/);
  fs.writeFileSync(bundlePath, 'x'.repeat(2_000_001));
  assert.throws(() => writeIntotoFromBundle(bundlePath, outPath), /too large/);
});

test('write-intoto CLI exits 2 without paths and 0 on a valid bundle', () => {
  const usage = spawnSync(process.execPath, ['scripts/write-intoto.mjs'], { cwd: root, encoding: 'utf8' });
  assert.equal(usage.status, 2);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-intoto-cli-'));
  const bundlePath = path.join(dir, 'bundle.sigstore.json');
  const outPath = path.join(dir, 'pkg.tgz.intoto.jsonl');
  fs.writeFileSync(bundlePath, JSON.stringify(bundleFor({ predicateType: 'https://slsa.dev/provenance/v1' })));
  const ok = spawnSync(process.execPath, ['scripts/write-intoto.mjs', bundlePath, outPath], { cwd: root, encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(fs.readFileSync(outPath, 'utf8'), /slsa\.dev\/provenance/);
  const bad = spawnSync(process.execPath, ['scripts/write-intoto.mjs', bundlePath, path.join(dir, 'nope.json')], { cwd: root, encoding: 'utf8' });
  assert.notEqual(bad.status, 0);
});
