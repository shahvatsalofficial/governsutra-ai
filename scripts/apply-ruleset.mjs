#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Applies committed rulesets with gh. Maintainer action. Not a pull-request gate.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = process.env.GITHUB_REPOSITORY || 'shahvatsalofficial/governsutra-ai';

function gh(args, input) {
  const r = spawnSync('gh', args, { encoding: 'utf8', input });
  if (r.status !== 0) throw new Error(r.stderr || r.stdout || `gh ${args.join(' ')} failed`);
  return r.stdout;
}

const listed = JSON.parse(gh(['api', `repos/${repo}/rulesets`]) || '[]');
for (const file of ['main.json', 'tags.json']) {
  const body = readFileSync(join(ROOT, '.github/rulesets', file), 'utf8');
  const want = JSON.parse(body);
  const hit = listed.find((r) => r.name === want.name || r.name === 'Protect main' && want.name === 'protect-main');
  if (hit) gh(['api', '--method', 'PUT', `repos/${repo}/rulesets/${hit.id}`, '--input', '-'], body);
  else gh(['api', '--method', 'POST', `repos/${repo}/rulesets`, '--input', '-'], body);
  console.log(`applied ruleset ${want.name}`);
}
