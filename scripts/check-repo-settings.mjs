#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Offline: committed ruleset files vs recorded fixture. --live talks to GitHub and is report-only.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export function checkRepoSettings(root = DEFAULT_ROOT, { live = false } = {}) {
  const ROOT = resolve(root);
  const errors = [];
  const fixture = JSON.parse(readFileSync(join(ROOT, 'tests/fixtures/repo-settings.json'), 'utf8'));

  for (const file of ['main.json', 'tags.json']) {
    const p = join(ROOT, '.github/rulesets', file);
    if (!existsSync(p)) errors.push(`missing .github/rulesets/${file}`);
  }

  const main = existsSync(join(ROOT, '.github/rulesets/main.json'))
    ? JSON.parse(readFileSync(join(ROOT, '.github/rulesets/main.json'), 'utf8'))
    : { rules: [] };
  const types = (main.rules ?? []).map((r) => r.type);
  for (const t of ['deletion', 'non_fast_forward', 'required_linear_history', 'pull_request', 'required_status_checks']) {
    if (!types.includes(t)) errors.push(`main ruleset missing ${t}`);
  }
  const pr = (main.rules ?? []).find((r) => r.type === 'pull_request')?.parameters ?? {};
  if (pr.required_approving_review_count !== fixture.approvals) errors.push('approvals must stay 0');
  if (pr.required_review_thread_resolution !== fixture.conversationResolution) errors.push('conversation resolution must stay off');
  const checks = (main.rules ?? []).find((r) => r.type === 'required_status_checks')?.parameters ?? {};
  if (checks.strict_required_status_checks_policy !== fixture.strictUpToDate) errors.push('branch must be up to date');
  const contexts = (checks.required_status_checks ?? []).map((c) => c.context);
  if (!contexts.includes(fixture.requiredCheck)) errors.push('required check must be ci-gate');

  const tags = existsSync(join(ROOT, '.github/rulesets/tags.json'))
    ? JSON.parse(readFileSync(join(ROOT, '.github/rulesets/tags.json'), 'utf8'))
    : { rules: [] };
  const tagTypes = (tags.rules ?? []).map((r) => r.type);
  for (const t of ['deletion', 'non_fast_forward', 'update']) {
    if (!tagTypes.includes(t)) errors.push(`tag ruleset missing ${t}`);
  }

  const ci = readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8');
  if (!/name:\s*ci-gate/.test(ci)) errors.push('ci.yml missing ci-gate job');

  const wfDir = join(ROOT, '.github/workflows');
  for (const name of readdirSync(wfDir).filter((n) => n.endsWith('.yml'))) {
    const text = readFileSync(join(wfDir, name), 'utf8');
    if (/pull_request_target/.test(text)) errors.push(`${name}: pull_request_target is not allowed`);
    for (const m of text.matchAll(/uses:\s*([^\s#]+)/g)) {
      const spec = m[1];
      if (spec.startsWith('./')) continue;
      if (!/@[0-9a-f]{40}$/.test(spec)) errors.push(`${name}: action not SHA-pinned: ${spec}`);
    }
  }

  if (live) {
    const repo = process.env.GITHUB_REPOSITORY || 'shahvatsalofficial/governsutra-ai';
    const r = spawnSync('gh', ['api', `repos/${repo}/rulesets`], { encoding: 'utf8' });
    if (r.status !== 0) errors.push(r.stderr || 'gh api rulesets failed');
    else {
      const listed = JSON.parse(r.stdout || '[]');
      if (!listed.some((x) => x.name === 'protect-main' || x.name === 'Protect main')) errors.push('live ruleset protect-main missing');
      if (!listed.some((x) => x.name === 'protect-release-tags')) errors.push('live ruleset protect-release-tags missing');
    }
  }
  return errors;
}

const self = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === resolve(self)) {
  const argRoot = process.argv.find((a) => a.startsWith('--root='));
  const live = process.argv.includes('--live');
  const errors = checkRepoSettings(argRoot ? argRoot.slice(7) : DEFAULT_ROOT, { live });
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(live ? 0 : 1);
  }
  console.log(live ? 'repo settings live check finished' : 'repo settings files ok');
}
