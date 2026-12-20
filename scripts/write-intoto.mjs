#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Write the in-toto statement Scorecard looks for on a GitHub release.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_PAYLOAD = 1_000_000;

/**
 * @param {string} bundlePath
 * @param {string} outPath
 */
export function writeIntotoFromBundle(bundlePath, outPath) {
  if (typeof bundlePath !== 'string' || bundlePath.length < 1 || bundlePath.length > 4096) {
    throw new Error('bundle path is missing or too long');
  }
  if (typeof outPath !== 'string' || outPath.length < 1 || outPath.length > 4096) {
    throw new Error('output path is missing or too long');
  }
  if (!outPath.endsWith('.intoto.jsonl')) {
    throw new Error('output path must end with .intoto.jsonl');
  }
  const raw = readFileSync(bundlePath, 'utf8');
  if (raw.length < 2 || raw.length > MAX_PAYLOAD * 2) {
    throw new Error('attestation bundle is empty or too large');
  }
  const bundle = JSON.parse(raw);
  const payloadB64 = bundle?.dsseEnvelope?.payload;
  if (typeof payloadB64 !== 'string' || payloadB64.length < 8 || payloadB64.length > MAX_PAYLOAD) {
    throw new Error('attestation bundle is missing a bounded dsseEnvelope.payload');
  }
  const payload = Buffer.from(payloadB64, 'base64').toString('utf8').trim();
  if (payload.length < 2 || payload.length > MAX_PAYLOAD) {
    throw new Error('decoded intoto payload is empty or too large');
  }
  const parsed = JSON.parse(payload);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('intoto payload is not an object');
  }
  writeFileSync(outPath, `${payload}\n`);
  return parsed;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const bundlePath = process.argv[2];
  const outPath = process.argv[3];
  if (!bundlePath || !outPath) {
    console.error('Usage: node scripts/write-intoto.mjs <bundle.sigstore.json> <file.intoto.jsonl>');
    process.exit(2);
  }
  writeIntotoFromBundle(bundlePath, outPath);
}
