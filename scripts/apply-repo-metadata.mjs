#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Sets GitHub About, homepage, and topics from .github/repo-metadata.json.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = process.env.GITHUB_REPOSITORY || 'shahvatsalofficial/governsutra-ai';
const meta = JSON.parse(readFileSync(join(ROOT, '.github/repo-metadata.json'), 'utf8'));
if (typeof meta.description !== 'string' || meta.description.length < 20 || meta.description.length > 350) {
  throw new Error('description must be 20-350 characters');
}
if (!/offline/i.test(meta.description)) throw new Error('description must include offline');
if (!Array.isArray(meta.topics) || meta.topics.length < 10 || meta.topics.length > 20) {
  throw new Error('topics must contain 10 to 20 items');
}

function gh(args, input) {
  const r = spawnSync('gh', args, { encoding: 'utf8', input });
  if (r.status !== 0) throw new Error(r.stderr || r.stdout || `gh ${args.join(' ')} failed`);
  return r.stdout;
}

gh(['api', '--method', 'PATCH', `repos/${repo}`, '-f', `description=${meta.description}`, '-f', `homepage=${meta.homepage}`]);
gh(['api', '--method', 'PUT', `repos/${repo}/topics`, '--input', '-'], JSON.stringify({ names: meta.topics }));
console.log('repo metadata applied');
