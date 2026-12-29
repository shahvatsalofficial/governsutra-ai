// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Owner-issued search engine verification for the Pages site. These values are public by design.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const VERIFICATION_DIR = 'documents/site/verification';
const META = /^[A-Za-z0-9_-]{20,100}$/;
const GOOGLE_FILE = /^google[0-9a-f]{16}\.html$/;
const INDEXNOW_KEY = /^[a-f0-9]{32}$/;
// Bing Webmaster Tools verified the site through its Google Search Console import, so no BingSiteAuth.xml exists.
export const BING_IMPORT = 'imported-from-google';

export const googleMetaTag = (token) => `<meta name="google-site-verification" content="${token}" />`;
export const indexNowFile = (key) => `${key}.txt`;
export const MANIFEST = 'site-verification.json';

// Public copy at the Pages root, so network checks read the deployed values from the site itself.
export function parseVerification(text) {
  let data;
  try { data = JSON.parse(text); } catch { return null; }
  const { googleMeta, googleFile, indexNowKey } = data ?? {};
  if (typeof googleMeta !== 'string' || !META.test(googleMeta)) return null;
  if (typeof googleFile !== 'string' || !GOOGLE_FILE.test(googleFile)) return null;
  if (typeof indexNowKey !== 'string' || !INDEXNOW_KEY.test(indexNowKey)) return null;
  return { googleMeta, googleFile, indexNowKey };
}

export const manifestText = (v) => JSON.stringify({ googleMeta: v.googleMeta, googleFile: v.googleFile, indexNowKey: v.indexNowKey }, null, 2) + '\n';

export function loadVerification(root) {
  const dir = join(root, VERIFICATION_DIR);
  const config = join(dir, 'verification.json');
  if (!existsSync(config)) return { errors: [`missing ${VERIFICATION_DIR}/verification.json`] };
  let data;
  try { data = JSON.parse(readFileSync(config, 'utf8')); } catch { return { errors: ['verification.json is not valid JSON'] }; }
  const errors = [];
  const { googleMeta, googleFile, bing, indexNowKey } = data ?? {};
  if (typeof googleMeta !== 'string' || !META.test(googleMeta)) errors.push('invalid googleMeta verification token');
  if (typeof googleFile !== 'string' || !GOOGLE_FILE.test(googleFile)) errors.push('invalid googleFile verification name');
  else if (!existsSync(join(dir, googleFile))) errors.push(`missing ${VERIFICATION_DIR}/${googleFile}`);
  else if (readFileSync(join(dir, googleFile), 'utf8').trim() !== `google-site-verification: ${googleFile}`) errors.push(`${googleFile} content does not match its name`);
  if (bing !== BING_IMPORT) errors.push(`bing verification must be ${BING_IMPORT}`);
  if (typeof indexNowKey !== 'string' || !INDEXNOW_KEY.test(indexNowKey)) errors.push('invalid indexNowKey');
  return { errors, dir, googleMeta, googleFile, bing, indexNowKey };
}

export function checkBuiltVerification(root, htmlDir, home) {
  const v = loadVerification(root);
  if (v.errors.length) return v.errors;
  const errors = [];
  const built = join(htmlDir, v.googleFile);
  if (!existsSync(built) || readFileSync(built, 'utf8') !== readFileSync(join(v.dir, v.googleFile), 'utf8')) errors.push(`Pages root missing ${v.googleFile}`);
  const head = home.split('</head>')[0];
  if (!head.includes(googleMetaTag(v.googleMeta))) errors.push('home head missing google-site-verification meta tag');
  const keyFile = join(htmlDir, indexNowFile(v.indexNowKey));
  if (!existsSync(keyFile) || readFileSync(keyFile, 'utf8') !== v.indexNowKey) errors.push('Pages root missing IndexNow key file');
  const manifest = join(htmlDir, MANIFEST);
  if (!existsSync(manifest) || readFileSync(manifest, 'utf8') !== manifestText(v)) errors.push(`Pages root missing ${MANIFEST}`);
  return errors;
}
