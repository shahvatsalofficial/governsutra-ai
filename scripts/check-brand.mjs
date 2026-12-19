#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Script-only brand checks for README, Pages output and required brand files.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fail = [];
const need = (rel) => { if (!fs.existsSync(path.join(root, rel))) fail.push(`missing ${rel}`); };

for (const rel of [
  'assets/brand/logo-horizontal-light.svg',
  'assets/brand/logo-horizontal-dark.svg',
  'assets/brand/logo-mark.svg',
  'assets/brand/logo-mark-on-dark.svg',
  'assets/brand/favicon.svg',
  'assets/brand/favicon.ico',
  'assets/brand/apple-touch-icon-180.png',
  'assets/brand/icon-192.png',
  'assets/brand/icon-512-maskable.png',
  'assets/brand/social-card.png',
  'assets/brand/github-social-preview.png',
  'docs/brand/brand-kit.html',
  'docs/brand/brand-spec.md',
  'docs/brand/brand-tokens.css'
]) need(rel);

const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
if (!readme.includes('<picture>') || !readme.includes('logo-horizontal-light.svg') || !readme.includes('logo-horizontal-dark.svg')) fail.push('README missing light/dark picture logo');
if (!readme.includes('alt="GovernSutra AI"')) fail.push('README logo alt must be GovernSutra AI');
if (!readme.includes('brand.html')) fail.push('README missing brand page link');

if (process.argv.includes('--built')) {
  const index = path.join(root, 'documents/html/index.html');
  if (!fs.existsSync(index)) fail.push('Pages home missing');
  else {
    const html = fs.readFileSync(index, 'utf8');
    if (!html.includes('logo-horizontal-light.svg') || !html.includes('favicon.svg') || !html.includes('manifest.webmanifest')) fail.push('Pages home missing logo, favicon or manifest');
  }
  if (!fs.existsSync(path.join(root, 'documents/html/brand.html'))) fail.push('Pages brand.html missing');
  if (!fs.existsSync(path.join(root, 'documents/html/manifest.webmanifest'))) fail.push('Pages manifest missing');
}

if (fail.length) {
  console.error(fail.join('\n'));
  process.exit(1);
}
console.log(JSON.stringify({ ok: true, checks: 20 }));
