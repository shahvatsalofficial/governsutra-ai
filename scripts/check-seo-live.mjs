#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Live Search Console, Bing, and Lighthouse checks. Report-only. Never a merge gate.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { googleMetaTag, loadVerification } from './site-verification.mjs';

const SITE = 'https://shahvatsalofficial.github.io/governsutra-ai/';
const VERIFY = loadVerification(join(dirname(fileURLToPath(import.meta.url)), '..'));
const notes = [];

async function exists(url) {
  try {
    const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(15000) });
    return res.ok;
  } catch (err) {
    notes.push(`${url}: ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}

const bing = await exists(`${SITE}BingSiteAuth.xml`);
if (!bing) notes.push('BingSiteAuth.xml is not on the live Pages root');

const home = await fetch(SITE, { signal: AbortSignal.timeout(15000) }).then((r) => r.text()).catch(() => '');
if (VERIFY.errors.length) {
  notes.push(...VERIFY.errors);
} else {
  if (!(await exists(`${SITE}${VERIFY.googleFile}`))) notes.push('Google Search Console verification file is not on the live Pages root');
  if (!home.includes(googleMetaTag(VERIFY.googleMeta))) notes.push('Google Search Console meta tag is not on the live home page');
}

if (notes.length) {
  console.log(notes.join('\n'));
  console.log('seo live report-only: owner tokens still missing or live check incomplete');
} else {
  console.log('seo live report-only: verification files present');
}
process.exit(0);
