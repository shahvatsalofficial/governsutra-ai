#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// IndexNow ping after a Pages deploy. Reads the deployed sitemap and key from the live site,
// so only public URLs are submitted. Report-only: the CLI always exits 0.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MANIFEST, indexNowFile, parseVerification } from './site-verification.mjs';

const DEFAULT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SITE = 'https://shahvatsalofficial.github.io/governsutra-ai/';
export const ENDPOINT = 'https://api.indexnow.org/indexnow';
const MAX_URLS = 10000;

export function indexNowBody(manifest, sitemap) {
  const v = parseVerification(manifest);
  if (!v) throw new Error(`${MANIFEST} is invalid`);
  const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim()).filter((u) => u.startsWith(SITE)).slice(0, MAX_URLS);
  if (!urlList.length) throw new Error('sitemap has no URLs for this site');
  return { host: new URL(SITE).host, key: v.indexNowKey, keyLocation: SITE + indexNowFile(v.indexNowKey), urlList };
}

export function dryRun(root) {
  const html = join(root, 'documents/html');
  const body = indexNowBody(readFileSync(join(html, MANIFEST), 'utf8'), readFileSync(join(html, 'sitemap.xml'), 'utf8'));
  return { ok: true, message: `IndexNow dry run: ${body.urlList.length} URLs` };
}

export async function ping(fetchImpl = fetch) {
  const get = async (file) => {
    const res = await fetchImpl(SITE + file, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`${file} returned HTTP ${res.status}`);
    return res.text();
  };
  try {
    const body = indexNowBody(await get(MANIFEST), await get('sitemap.xml'));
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

export async function main(args, fetchImpl = fetch, root = DEFAULT_ROOT) {
  if (!args.includes('--dry-run')) return ping(fetchImpl);
  try { return dryRun(root); } catch (err) { return { ok: false, message: `IndexNow skipped: ${err.message}` }; }
}

const self = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === resolve(self)) {
  const result = await main(process.argv.slice(2));
  console.log(`${result.message} (report-only)`);
}
