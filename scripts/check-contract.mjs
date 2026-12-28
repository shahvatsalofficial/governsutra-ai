#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { ensureWorkspace, registerSystem, assessSystem } from '../packages/core/index.mjs';

const DEFAULT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export function checkContract(root = DEFAULT_ROOT) {
  const ROOT = resolve(root);
  const errors = [];
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  if (!pkg.exports || !pkg.exports['.']) errors.push('package.json missing exports');
  if (pkg.types !== './packages/index.d.ts') errors.push('package.json missing types');
  if (!existsSync(join(ROOT, 'packages/index.d.ts'))) errors.push('missing packages/index.d.ts');
  if (!existsSync(join(ROOT, 'schemas/assessment.schema.json'))) errors.push('missing assessment schema');
  if (!existsSync(join(ROOT, 'docs/CONTRACT.md'))) errors.push('missing docs/CONTRACT.md');

  const schema = JSON.parse(readFileSync(join(ROOT, 'schemas/assessment.schema.json'), 'utf8'));
  const required = schema.required ?? [];
  const sample = JSON.parse(readFileSync(join(ROOT, 'fixtures/sample-system.json'), 'utf8'));
  const dir = mkdtempSync(join(tmpdir(), 'govsut-contract-'));
  try {
    ensureWorkspace(dir);
    registerSystem(dir, sample);
    const report = assessSystem(dir, sample.id);
    for (const key of required) {
      if (!(key in report)) errors.push(`assessment missing field ${key}`);
    }
    if (report.schema !== 'governsutra.assessment.v2') errors.push('assessment schema name changed');
    if (report.decision !== 'HUMAN_REVIEW_REQUIRED') errors.push('decision field changed');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return errors;
}

const self = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === resolve(self)) {
  const errors = checkContract(DEFAULT_ROOT);
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  console.log('contract ok');
}
