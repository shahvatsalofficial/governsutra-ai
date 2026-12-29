#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Live Search Console and IndexNow checks. Report-only. Never a merge gate.
// Bing is verified through the Google Search Console import, so the Google files cover it.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MANIFEST, googleMetaTag, indexNowFile, loadVerification, manifestText, parseVerification } from './site-verification.mjs';

const DEFAULT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://shahvatsalofficial.github.io/governsutra-ai/';

export async function checkSeoLive(root, fetchImpl = fetch) {
  const v = loadVerification(root);
  if (v.errors.length) return [...v.errors];
  const notes = [];
  const get = async (file) => {
    try {
      const res = await fetchImpl(SITE + file, { redirect: 'follow', signal: AbortSignal.timeout(15000) });
      return res.ok ? await res.text() : '';
    } catch (err) {
      notes.push(`${SITE}${file}: ${err instanceof Error ? err.message : String(err)}`);
      return '';
    }
  };
  const live = parseVerification(await get(MANIFEST));
  if (!live || manifestText(live) !== manifestText(v)) return [...notes, `${MANIFEST} on the live Pages root does not match the repository`];
  if (!(await get('')).includes(googleMetaTag(v.googleMeta))) notes.push('Google Search Console meta tag is not on the live home page');
  if (!(await get(live.googleFile)).includes(v.googleFile)) notes.push('Google Search Console verification file is not on the live Pages root');
  if ((await get(indexNowFile(live.indexNowKey))).trim() !== v.indexNowKey) notes.push('IndexNow key file is not on the live Pages root');
  if (!(await get('sitemap.xml')).includes(`<loc>${SITE}</loc>`)) notes.push('sitemap.xml is not readable on the live Pages root');
  return notes;
}

export const LIGHTHOUSE_FLOOR = 0.9;

export function lighthouseNotes(file) {
  if (!existsSync(file)) return ['Lighthouse report was not produced'];
  try {
    const categories = JSON.parse(readFileSync(file, 'utf8')).categories ?? {};
    return ['performance', 'accessibility', 'best-practices', 'seo']
      .map((id) => [id, categories[id]?.score ?? 0])
      .filter(([, score]) => score < LIGHTHOUSE_FLOOR)
      .map(([id, score]) => `Lighthouse ${id} is ${Math.round(score * 100)}, below ${LIGHTHOUSE_FLOOR * 100}`);
  } catch {
    return ['Lighthouse report is not valid JSON'];
  }
}

const readOr = (file) => {
  try { return readFileSync(file, 'utf8'); } catch { return ''; }
};

export async function main(args, root = DEFAULT_ROOT, fetchImpl = fetch) {
  const arg = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const report = arg('report');
  if (report) {
    const earlier = readOr(report).split('\n').filter(Boolean);
    const notes = [...earlier, ...lighthouseNotes(arg('lighthouse') ?? '')];
    writeFileSync(report, notes.map((n) => `- ${n}`).join('\n'));
    return notes;
  }
  const notes = await checkSeoLive(root, fetchImpl);
  const out = arg('out');
  if (out) writeFileSync(out, notes.join('\n'));
  return notes;
}

const self = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === resolve(self)) {
  const notes = await main(process.argv.slice(2));
  console.log(notes.length ? notes.join('\n') : 'seo live report-only: nothing to report');
}
