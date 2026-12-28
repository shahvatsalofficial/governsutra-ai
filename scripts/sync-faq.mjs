#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Writes llms-full.txt from faq.json. README FAQ block is checked, not rewritten, so review stays readable.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const faq = JSON.parse(readFileSync(join(ROOT, 'docs/faq.json'), 'utf8'));
const lines = [
  '# GovernSutra AI',
  '',
  `Updated ${faq.updated}. Answers below match docs/faq.json.`,
  '',
  'GovernSutra AI is a local-first AI governance CLI. It is not legal advice.',
  ''
];
for (const item of faq.items) {
  lines.push(`## ${item.q}`, '', item.lead, '', item.detail ?? '', '');
}
writeFileSync(join(ROOT, 'llms-full.txt'), lines.join('\n'));
console.log(`wrote llms-full.txt (${faq.items.length} answers)`);
