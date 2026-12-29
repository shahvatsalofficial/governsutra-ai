#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// IndexNow ping after a Pages deploy. Report-only: the CLI always exits 0.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { indexNowFile, loadVerification } from './site-verification.mjs';

const DEFAULT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SITE = 'https://shahvatsalofficial.github.io/governsutra-ai/';
export const ENDPOINT = 'https://api.indexnow.org/indexnow';
const MAX_URLS = 10000;

export function indexNowBody(root) {
  const v = loadVerification(root);
  if (v.errors.length) throw new Error(v.errors.join('; '));
  const sitemap = readFileSync(join(root, 'documents/html/sitemap.xml'), 'utf8');
  const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim()).filter((u) => u.startsWith(SITE)).slice(0, MAX_URLS);
  if (!urlList.length) throw new Error('sitemap has no URLs for this site');
  return { host: new URL(SITE).host, key: v.indexNowKey, keyLocation: SITE + indexNowFile(v.indexNowKey), urlList };
}

export async function ping(root, { fetchImpl = fetch, dryRun = false } = {}) {
  try {
    const body = indexNowBody(root);
    if (dryRun) return { ok: true, message: `IndexNow dry run: ${body.urlList.length} URLs`, body };
    const res = await fetchImpl(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const ok = res.status === 200 || res.status === 202;
    return { ok, message: `IndexNow ${ok ? 'accepted' : 'rejected'} ${body.urlList.length} URLs (HTTP ${res.status})` };
  } catch (err) {
    return { ok: false, message: `IndexNow skipped: ${err instanceof Error ? err.message : String(err)}` };
  }
}

const self = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === resolve(self)) {
  const result = await ping(DEFAULT_ROOT, { dryRun: process.argv.includes('--dry-run') });
  console.log(`${result.message} (report-only)`);
}
