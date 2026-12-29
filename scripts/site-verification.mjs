// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Owner-issued search engine verification for the Pages site. These values are public by design.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const VERIFICATION_DIR = 'documents/site/verification';
const META = /^[A-Za-z0-9_-]{20,100}$/;
const GOOGLE_FILE = /^google[0-9a-f]{16}\.html$/;

export const googleMetaTag = (token) => `<meta name="google-site-verification" content="${token}" />`;

export function loadVerification(root) {
  const dir = join(root, VERIFICATION_DIR);
  const config = join(dir, 'verification.json');
  if (!existsSync(config)) return { errors: [`missing ${VERIFICATION_DIR}/verification.json`] };
  let data;
  try {
    data = JSON.parse(readFileSync(config, 'utf8'));
  } catch {
    return { errors: ['verification.json is not valid JSON'] };
  }
  const errors = [];
  const { googleMeta, googleFile } = data ?? {};
  if (typeof googleMeta !== 'string' || !META.test(googleMeta)) errors.push('invalid googleMeta verification token');
  if (typeof googleFile !== 'string' || !GOOGLE_FILE.test(googleFile)) {
    errors.push('invalid googleFile verification name');
  } else if (!existsSync(join(dir, googleFile))) {
    errors.push(`missing ${VERIFICATION_DIR}/${googleFile}`);
  } else if (readFileSync(join(dir, googleFile), 'utf8').trim() !== `google-site-verification: ${googleFile}`) {
    errors.push(`${googleFile} content does not match its name`);
  }
  return { errors, dir, googleMeta, googleFile };
}

export function checkBuiltVerification(root, htmlDir, home) {
  const v = loadVerification(root);
  if (v.errors.length) return v.errors;
  const errors = [];
  const built = join(htmlDir, v.googleFile);
  if (!existsSync(built) || readFileSync(built, 'utf8') !== readFileSync(join(v.dir, v.googleFile), 'utf8')) {
    errors.push(`Pages root missing ${v.googleFile}`);
  }
  const head = home.split('</head>')[0];
  if (!head.includes(googleMetaTag(v.googleMeta))) errors.push('home head missing google-site-verification meta tag');
  return errors;
}
