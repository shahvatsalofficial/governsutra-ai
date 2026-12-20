// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Offline intelligence bundle. Core commands never fetch the network.
// Optional `intel update` is the only network path and is opt-in.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256, canonical, now } from './util.mjs';
import { workspacePath, requireWorkspace } from './store.mjs';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const BUNDLE_MAX_AGE_DAYS = 90;

export function bundledIntelPath() {
  return path.join(PKG_ROOT, 'fixtures', 'intel', 'bundle.json');
}

export function loadIntel(root) {
  const local = root ? workspacePath(root, 'intel', 'bundle.json') : null;
  const p = local && fs.existsSync(local) ? local : bundledIntelPath();
  if (!fs.existsSync(p)) return { present: false, stale: true, ageDays: null, data: null, digest: null };
  const raw = fs.readFileSync(p);
  const data = assertIntelBundle(JSON.parse(raw.toString('utf8')));
  const digest = sha256(raw);
  const expected = data.sha256;
  const body = { ...data };
  delete body.sha256;
  const computed = sha256(Buffer.from(canonical(body)));
  const dated = Date.parse(data.generatedAt || 0);
  const ageDays = Number.isFinite(dated) ? Math.floor((Date.now() - dated) / 86400000) : null;
  const digestMismatch = Boolean(expected) && expected !== computed;
  const stale = ageDays == null || ageDays > BUNDLE_MAX_AGE_DAYS || digestMismatch;
  return { present: true, stale, ageDays, data, digest, path: p, signatureOk: !expected || expected === computed, unsigned: !expected };
}

// Copy only JSON primitives into new objects so the cache write is a local value, not the HTTP body.
export function isolateIntelCache(value, depth = 0) {
  if (depth > 8) throw new Error('intel cache nesting exceeds 8');
  if (value === null) return null;
  const kind = typeof value;
  if (kind === 'string') return String(value);
  if (kind === 'boolean') return Boolean(value);
  if (kind === 'number') {
    if (!Number.isFinite(value)) throw new Error('intel cache numbers must be finite');
    return Number(value);
  }
  if (Array.isArray(value)) return value.map((item) => isolateIntelCache(item, depth + 1));
  if (kind === 'object') {
    const out = {};
    for (const key of Object.keys(value)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      out[key] = isolateIntelCache(value[key], depth + 1);
    }
    return out;
  }
  throw new Error('intel cache values must be JSON primitives, arrays or objects');
}

export function assertIntelBundle(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('intel bundle must be a JSON object');
  if (data.schema !== 'governsutra.intel.v1') throw new Error('intel bundle schema must be governsutra.intel.v1');
  if (!data.generatedAt || !Number.isFinite(Date.parse(data.generatedAt))) throw new Error('intel bundle generatedAt must be an ISO date');
  if (!Array.isArray(data.advisories)) throw new Error('intel bundle advisories must be an array');
  if (data.eol !== undefined && !Array.isArray(data.eol)) throw new Error('intel bundle eol must be an array');
  if (data.modelRetirements !== undefined && !Array.isArray(data.modelRetirements)) throw new Error('intel bundle modelRetirements must be an array');
  if (data.sha256 !== undefined && data.sha256 !== '' && !/^[a-f0-9]{64}$/.test(String(data.sha256))) throw new Error('intel bundle sha256 must be empty or a 64-char hex digest');
  if (data.sha256) {
    const body = { ...data };
    delete body.sha256;
    const computed = sha256(Buffer.from(canonical(body)));
    if (computed !== data.sha256) throw new Error('intel bundle sha256 does not match canonical body');
  }
  return data;
}

export function matchVulnerabilities(packages, intel) {
  if (!intel?.data) return [{ id: 'INTEL-MISSING', status: 'unknown', reason: 'No intelligence bundle loaded. Findings that need vulnerability data stay unknown.' }];
  if (intel.stale) return [{ id: 'INTEL-STALE', status: 'unknown', reason: `Intelligence bundle is stale or digest-mismatched (ageDays=${intel.ageDays}).`, dataAgeDays: intel.ageDays }];
  const out = [];
  for (const pkg of packages) {
    for (const adv of intel.data.advisories || []) {
      const versionOk = !adv.version || pkg.version === 'declared' || pkg.version === adv.version;
      if (adv.package === pkg.name && versionOk) {
        out.push({ id: adv.id, package: pkg.name, version: pkg.version, severity: adv.severity, kev: !!adv.kev, malicious: !!adv.malicious, source: adv.source, dataAgeDays: intel.ageDays, status: 'fail' });
      }
    }
  }
  return out;
}

export async function updateIntel(root, { url, dryRun = false } = {}) {
  requireWorkspace(root);
  if (!url) throw new Error('intel update requires --url of a dated bundle. Core commands stay offline.');
  if (!/^https:\/\//.test(url)) throw new Error('intel update only accepts https URLs');
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 15000);
  let res;
  try { res = await fetch(url, { redirect: 'error', signal: ac.signal }); }
  catch (e) { throw new Error(`intel update failed: ${e.name === 'AbortError' ? 'timed out' : e.message}`, { cause: e }); }
  finally { clearTimeout(timer); }
  if (!res.ok) throw new Error(`intel update failed: HTTP ${res.status}`);
  const declared = Number(res.headers.get('content-length') || 0);
  if (declared > 8 * 1024 * 1024) throw new Error('intel bundle exceeds 8 MiB');
  const text = await res.text();
  if (text.length > 8 * 1024 * 1024) throw new Error('intel bundle exceeds 8 MiB');
  const parsed = assertIntelBundle(JSON.parse(text));
  const asText = (v, max = 200) => String(v ?? '').slice(0, max);
  const data = {
    schema: 'governsutra.intel.v1',
    generatedAt: asText(parsed.generatedAt, 40),
    advisories: parsed.advisories.map((a) => ({
      id: asText(a?.id, 80), package: asText(a?.package, 120), version: asText(a?.version, 80),
      severity: asText(a?.severity, 20), kev: Boolean(a?.kev), malicious: Boolean(a?.malicious), source: asText(a?.source, 80)
    })),
    eol: Array.isArray(parsed.eol) ? parsed.eol.map((e) => ({ product: asText(e?.product, 80), cycle: asText(e?.cycle, 40), eol: asText(e?.eol, 40) })) : [],
    modelRetirements: Array.isArray(parsed.modelRetirements) ? parsed.modelRetirements.map((e) => ({ provider: asText(e?.provider, 80), name: asText(e?.name, 80), version: asText(e?.version, 40), retiresAt: asText(e?.retiresAt, 40) })) : [],
    sources: Array.isArray(parsed.sources) ? parsed.sources.map((s) => (typeof s === 'string' ? asText(s, 120) : { name: asText(s?.name, 80), license: asText(s?.license, 80), url: asText(s?.url, 200) })) : [],
    sha256: ''
  };
  if (parsed.sha256) {
    const body = { ...data };
    delete body.sha256;
    data.sha256 = sha256(Buffer.from(canonical(body)));
  }
  if (dryRun) return { dryRun: true, generatedAt: data.generatedAt, advisories: (data.advisories || []).length };
  const dir = workspacePath(root, 'intel');
  fs.mkdirSync(dir, { recursive: true });
  const localBundle = isolateIntelCache(data);
  const localMeta = isolateIntelCache({
    fetchedAt: now(),
    urlHost: String(new URL(url).host),
    sha256: sha256(Buffer.from(canonical(localBundle)))
  });
  fs.writeFileSync(path.join(dir, 'bundle.json'), `${JSON.stringify(localBundle, null, 2)}\n`, { mode: 0o600 });
  fs.writeFileSync(path.join(dir, 'meta.json'), `${JSON.stringify(localMeta, null, 2)}\n`, { mode: 0o600 });
  return { saved: path.join(dir, 'bundle.json'), generatedAt: data.generatedAt };
}

export function intelStatus(root) {
  const intel = loadIntel(root);
  return { present: intel.present, stale: intel.stale, ageDays: intel.ageDays, signatureOk: intel.signatureOk, sources: intel.data?.sources || [], generatedAt: intel.data?.generatedAt || null };
}
