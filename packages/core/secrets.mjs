// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Secret-pattern scan. Matched values are never returned, logged or stored.

import crypto from 'node:crypto';

const PATTERNS = [
  { type: 'aws-access-key', re: /\bAKIA[0-9A-Z]{16}\b/g },
  { type: 'aws-secret-key', re: /\b(?:aws_secret_access_key|AWS_SECRET_ACCESS_KEY)\s*[:=]\s*['"]?[A-Za-z0-9/+=]{40}/g },
  { type: 'github-pat', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}\b/g },
  { type: 'github-fine-grained', re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g },
  { type: 'npm-token', re: /\bnpm_[A-Za-z0-9]{36}\b/g },
  { type: 'slack-token', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { type: 'openai-key', re: /\bsk-(?:proj-|live-|ant-)?[A-Za-z0-9_-]{20,}\b/g },
  { type: 'anthropic-key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g },
  { type: 'google-api-key', re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { type: 'private-key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { type: 'database-url', re: /\b(?:postgres|mysql|mongodb|redis|mssql):\/\/[^:\s]+:[^@\s]+@/gi },
  { type: 'generic-password-assignment', re: /\b(?:password|passwd|pwd|secret|api[_-]?key|token)\s*[:=]\s*['"][^'"]{8,}['"]/gi }
];

export const SECRET_FILE_NAMES = [
  /^\.env(?:\.|$)/i, /^\.envrc$/i, /^secrets?(?:\.|$)/i, /^credentials?(?:\.|$)/i,
  /^\.npmrc$/i, /^\.git-credentials$/i, /^id_rsa(?:\.pub)?$/i, /^id_ed25519(?:\.pub)?$/i,
  /^service-account.*\.json$/i, /^terraform\.tfstate(?:\.backup)?$/i, /\.(?:pem|key|p12|pfx)$/i
];

export function isSecretPath(rel) {
  const base = String(rel || '').split(/[/\\]/).pop() || '';
  const norm = String(rel || '').replace(/\\/g, '/');
  if (/(^|\/)(\.ssh|\.aws|\.gnupg)(\/|$)/i.test(norm)) return true;
  return SECRET_FILE_NAMES.some((re) => re.test(base));
}

export function findSecrets(text, { path: filePath = null, maxHits = 50 } = {}) {
  const src = String(text ?? '');
  const hits = [];
  for (const { type, re } of PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(src)) && hits.length < maxHits) {
      const line = src.slice(0, m.index).split('\n').length;
      hits.push({ type, line, path: filePath, fingerprint: fingerprint(m[0]) });
    }
  }
  return hits;
}

export function fingerprint(value) {
  const s = String(value ?? '');
  if (!s) return '********';
  return `sha256:${crypto.createHash('sha256').update(s).digest('hex').slice(0, 16)}#${s.length}`;
}

export function redactSecrets(text) {
  let out = String(text ?? '');
  for (const { re } of PATTERNS) {
    re.lastIndex = 0;
    out = out.replace(re, '[REDACTED-SECRET]');
  }
  return out;
}

export function containsSecret(value) {
  if (value == null) return false;
  if (typeof value === 'string') return findSecrets(value, { maxHits: 1 }).length > 0;
  if (Array.isArray(value)) return value.some(containsSecret);
  if (typeof value === 'object') return Object.values(value).some(containsSecret);
  return false;
}

export function assertNoSecrets(value, label = 'input') {
  if (containsSecret(value)) throw new Error(`${label} contains a secret-like value; remove it and retry. The matched value is not shown.`);
}
