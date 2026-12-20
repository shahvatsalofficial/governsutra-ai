// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Workspace I/O: lock, atomic write, schema gate. Read-only callers must use requireWorkspace.

import fs from 'node:fs';
import path from 'node:path';
import { now } from './util.mjs';

export const WORKSPACE = '.governsutra';
export const SCHEMA_MAJOR = 1;
export const SCHEMA_VERSION = '1.1.0';

export const workspacePath = (root, ...parts) => path.join(path.resolve(root), WORKSPACE, ...parts);

export function workspaceExists(root = '.') {
  return fs.existsSync(workspacePath(root, 'registry.json'));
}

export function requireWorkspace(root = '.') {
  const base = path.resolve(root);
  if (!workspaceExists(base)) {
    throw new Error(`No GovernSutra workspace in ${base}. Run: governsutra init --root ${base}`);
  }
  return base;
}

export function readJson(p, fallback) {
  if (!fs.existsSync(p)) return fallback;
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); }
  catch (e) { throw new Error(`Cannot parse ${path.basename(p)}: ${e.message}. Run: governsutra doctor --repair`, { cause: e }); }
}

export function atomicWrite(p, body, mode = 0o600) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, body, { mode });
  try { fs.renameSync(tmp, p); }
  catch {
    try { fs.unlinkSync(p); } catch { /* dest may not exist */ }
    fs.renameSync(tmp, p);
  }
}

export function writeJson(p, value) {
  atomicWrite(p, JSON.stringify(value, null, 2) + '\n');
}

export function withLock(root, fn) {
  const lock = workspacePath(root, 'lock');
  const started = Date.now();
  for (;;) {
    try {
      const fd = fs.openSync(lock, 'wx');
      try { fs.writeFileSync(fd, `${process.pid}\n${now()}\n`); return fn(); }
      finally { fs.closeSync(fd); try { fs.unlinkSync(lock); } catch { /* lock already gone */ } }
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      if (Date.now() - started > 15000) throw new Error('Workspace is locked by another GovernSutra process. Retry in a few seconds.', { cause: e });
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
}

export function assertWritableSchema(reg) {
  const v = String(reg?.schemaVersion || '1.0.0');
  const major = Number(v.split('.')[0]);
  if (!Number.isInteger(major) || major > SCHEMA_MAJOR) {
    throw new Error(`Registry schemaVersion ${v} is newer than this tool (supports ${SCHEMA_MAJOR}.x). Upgrade GovernSutra; refusing to write.`);
  }
}

export function ensureWorkspace(root = '.') {
  const base = path.resolve(root);
  fs.mkdirSync(base, { recursive: true });
  for (const d of ['evidence', 'reports', 'scans', 'policies', 'systems', 'backups', 'incidents']) {
    fs.mkdirSync(workspacePath(base, d), { recursive: true, mode: 0o700 });
  }
  const registryPath = workspacePath(base, 'registry.json');
  try { fs.accessSync(registryPath); } catch { writeJson(registryPath, { schemaVersion: SCHEMA_VERSION, createdAt: now(), updatedAt: now(), systems: [] }); }
  const auditPath = workspacePath(base, 'audit.jsonl');
  try { fs.writeFileSync(auditPath, '', { flag: 'wx', mode: 0o600 }); } catch (e) { if (e.code !== 'EEXIST') throw e; }
  const headPath = workspacePath(base, 'audit.head.json');
  try { fs.accessSync(headPath); } catch { writeJson(headPath, { eventCount: 0, headHash: 'GENESIS', updatedAt: now() }); }
  return { root: base, registryPath, auditPath, headPath };
}
