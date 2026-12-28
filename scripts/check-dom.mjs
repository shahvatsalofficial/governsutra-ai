#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Offline DOM check for built Pages. Geometry and axe stay report-only until a pinned browser job exists.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export function checkDom(root = DEFAULT_ROOT) {
  const ROOT = resolve(root);
  const errors = [];
  const pages = ['index.html', '11-roadmap-and-faq.html', 'compare.html', 'benchmarks.html', '404.html'];
  for (const name of pages) {
    const p = join(ROOT, 'documents/html', name);
    if (!existsSync(p)) {
      errors.push(`missing ${name}`);
      continue;
    }
    const html = readFileSync(p, 'utf8');
    if (!html.includes('<main')) errors.push(`${name}: missing main`);
    if (!html.includes('lang="en"')) errors.push(`${name}: missing lang`);
    if ((html.match(/<h1[\s>]/g) ?? []).length !== 1) errors.push(`${name}: need one h1`);
  }
  return errors;
}

const self = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === resolve(self)) {
  const errors = checkDom(DEFAULT_ROOT);
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  console.log('dom ok');
}
