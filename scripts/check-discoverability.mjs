#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export function checkDiscoverability(root = DEFAULT_ROOT, { live = false } = {}) {
  const ROOT = resolve(root);
  const errors = [];
  const metaPath = join(ROOT, '.github/repo-metadata.json');
  if (!existsSync(metaPath)) errors.push('missing .github/repo-metadata.json');
  const meta = existsSync(metaPath) ? JSON.parse(readFileSync(metaPath, 'utf8')) : {};
  if (!meta.description || meta.description.length > 350) errors.push('About text missing or over 350');
  if (!/offline/i.test(meta.description || '')) errors.push('About text missing offline');
  if (!/AI governance/i.test(meta.description || '')) errors.push('About text missing AI governance');
  if (meta.homepage !== 'https://shahvatsalofficial.github.io/governsutra-ai/') errors.push('homepage must be GitHub Pages');
  if (!Array.isArray(meta.topics) || meta.topics.length < 10 || meta.topics.length > 20) errors.push('topics count not in 10-20');
  const recorded = JSON.parse(readFileSync(join(ROOT, 'docs/seo/topics.json'), 'utf8'));
  if (JSON.stringify(meta.topics) !== JSON.stringify(recorded.topics)) errors.push('topics differ from docs/seo/topics.json');

  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  if (!/^# GovernSutra AI/m.test(readme)) errors.push('README missing H1');
  if (!/AI governance/i.test(readme.split('\n').slice(0, 20).join('\n'))) errors.push('README first screen missing AI governance');
  if (!readme.includes('npx governsutra-ai')) errors.push('README missing one-line install');
  if (!readme.includes('## Table of contents')) errors.push('README missing table of contents');
  if (!readme.includes('Compare') || !readme.includes('Benchmarks')) errors.push('README missing Compare or Benchmarks link');
  if (!existsSync(join(ROOT, 'docs/brand/png/github-social-preview.png'))) errors.push('missing social preview');
  else {
    const buf = readFileSync(join(ROOT, 'docs/brand/png/github-social-preview.png'));
    if (buf.toString('ascii', 1, 4) !== 'PNG') errors.push('social preview is not PNG');
    else {
      const w = buf.readUInt32BE(16);
      const h = buf.readUInt32BE(20);
      if (w !== 1280 || h !== 640) errors.push(`social preview ${w}x${h} is not 1280x640`);
    }
  }
  for (const f of ['CITATION.cff', 'LICENSE', 'SECURITY.md', 'CONTRIBUTING.md']) {
    if (!existsSync(join(ROOT, f))) errors.push(`missing ${f}`);
  }
  if (!existsSync(join(ROOT, '.github/ISSUE_TEMPLATE/bug_report.md'))) errors.push('missing bug issue form');
  if (!existsSync(join(ROOT, '.github/ISSUE_TEMPLATE/feature_request.md'))) errors.push('missing feature issue form');
  const changelog = readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8');
  if (!/what changed for me/i.test(changelog)) errors.push('CHANGELOG missing what changed for me line');

  const index = join(ROOT, 'documents/html/index.html');
  if (existsSync(index)) {
    const html = readFileSync(index, 'utf8');
    if (!html.includes('brand/social-card.png') && !html.includes('github-social-preview')) {
      errors.push('Pages og:image missing share card');
    }
  }

  if (live) {
    const repo = process.env.GITHUB_REPOSITORY || 'shahvatsalofficial/governsutra-ai';
    const r = spawnSync('gh', ['api', `repos/${repo}`], { encoding: 'utf8' });
    if (r.status !== 0) errors.push(r.stderr || 'gh api repo failed');
    else {
      const liveRepo = JSON.parse(r.stdout);
      if (liveRepo.description !== meta.description) errors.push('live About text differs from repo-metadata.json');
      if (liveRepo.homepage !== meta.homepage) errors.push('live homepage differs');
    }
  }
  return errors;
}

const self = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === resolve(self)) {
  const argRoot = process.argv.find((a) => a.startsWith('--root='));
  const live = process.argv.includes('--live');
  const errors = checkDiscoverability(argRoot ? argRoot.slice(7) : DEFAULT_ROOT, { live });
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(live ? 0 : 1);
  }
  console.log(live ? 'discoverability live check finished' : 'discoverability files ok');
}
