// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { sha256, now, isInside, canonical, openRegularFile } from './util.mjs';
import { validateSystem, computeRisk, completeness } from './model.mjs';
import { RULES, evaluateRules, CONTROL_STATUSES } from './policy.mjs';
import { scanRepository, loadManifests } from './scan.mjs';
import { renderMarkdownReport, renderHtmlReport } from '../reporting/index.mjs';
import { VERSION } from './version.mjs';
import { assertNoSecrets, isSecretPath, findSecrets } from './secrets.mjs';
import { validateSystemSchema } from './schema.mjs';
import {
  WORKSPACE, SCHEMA_VERSION, workspacePath, workspaceExists, requireWorkspace, ensureWorkspace as ensureWs,
  readJson, writeJson, atomicWrite, withLock, assertWritableSchema
} from './store.mjs';

export { validateSystem, computeRisk, completeness, scanRepository, loadManifests, renderMarkdownReport, renderHtmlReport, RULES, evaluateRules, CONTROL_STATUSES, VERSION };
export { diffSystems, diffScans, diffAny } from './diff.mjs';
export { seal, verifySeal } from './util.mjs';
export { WORKSPACE, requireWorkspace, workspaceExists, SCHEMA_VERSION };

const SYSTEM_OWNED = ['provenance', 'createdAt', 'evidenceIds', 'updatedAt', 'schemaVersion'];

export function defaultPolicies() { return RULES.map((r) => ({ ...r })); }

export function ensureWorkspace(root = '.') {
  const ws = ensureWs(root);
  const policyPath = workspacePath(root, 'policies', 'default.json');
  if (!fs.existsSync(policyPath)) writeJson(policyPath, defaultPolicies());
  return { ...ws, policyPath };
}

export function loadPolicy(root = '.') {
  requireWorkspace(root);
  const p = workspacePath(root, 'policies', 'default.json');
  const pack = readJson(p, defaultPolicies());
  const hash = sha256(Buffer.from(canonical(pack)));
  return { pack, hash, path: p };
}

const auditBody = (e) => ({ seq: e.seq, timestamp: e.timestamp, actor: e.actor, action: e.action, entityId: e.entityId, details: e.details, prevHash: e.prevHash });

function readHead(root) {
  return readJson(workspacePath(root, 'audit.head.json'), { eventCount: 0, headHash: 'GENESIS' });
}

function appendAuditUnlocked(root, { actor = 'local-user', action, entityId = null, details = {} }) {
  const p = workspacePath(root, 'audit.jsonl');
  const head = readHead(root);
  const e = { seq: (head.eventCount || 0) + 1, timestamp: now(), actor, action, entityId, details, prevHash: head.headHash || 'GENESIS' };
  e.hash = sha256(Buffer.from(JSON.stringify(auditBody(e))));
  fs.appendFileSync(p, JSON.stringify(e) + '\n', { mode: 0o600 });
  writeJson(workspacePath(root, 'audit.head.json'), { eventCount: e.seq, headHash: e.hash, updatedAt: now() });
  return e;
}

function appendAudit(root, event) {
  return withLock(root, () => appendAuditUnlocked(root, event));
}

export function verifyAudit(root = '.') {
  requireWorkspace(root);
  const lines = fs.readFileSync(workspacePath(root, 'audit.jsonl'), 'utf8').split('\n').filter(Boolean);
  let prev = 'GENESIS';
  const issues = [];
  const hashes = [];
  for (let i = 0; i < lines.length; i++) {
    let e;
    try { e = JSON.parse(lines[i]); } catch { issues.push({ line: i + 1, reason: 'invalid JSON' }); continue; }
    if (e.seq !== i + 1) issues.push({ line: i + 1, reason: 'sequence mismatch' });
    if (e.prevHash !== prev) issues.push({ line: i + 1, reason: 'previous hash mismatch' });
    if (e.hash !== sha256(Buffer.from(JSON.stringify(auditBody(e))))) issues.push({ line: i + 1, reason: 'event hash mismatch' });
    prev = e.hash;
    hashes.push({ action: e.action, entityId: e.entityId, recordHash: e.details?.recordHash || null });
  }
  const head = readHead(root);
  if ((head.eventCount || 0) !== lines.length) issues.push({ line: 0, reason: `checkpoint eventCount ${head.eventCount} != log ${lines.length}` });
  if ((head.headHash || 'GENESIS') !== prev) issues.push({ line: 0, reason: 'checkpoint headHash does not match log' });
  const systems = listSystems(root);
  if (systems.length && lines.length === 0) issues.push({ line: 0, reason: 'registry is non-empty but audit log is empty' });
  for (const s of systems) {
    const last = [...hashes].reverse().find((h) => h.entityId === s.id && h.recordHash);
    const current = sha256(Buffer.from(canonical(s)));
    if (last && last.recordHash !== current) issues.push({ line: 0, reason: `registry record ${s.id} hash does not match last audit event` });
    const file = workspacePath(root, 'systems', `${s.id}.json`);
    if (fs.existsSync(file)) {
      const disk = readJson(file, null);
      if (disk && sha256(Buffer.from(canonical(disk))) !== current) issues.push({ line: 0, reason: `systems/${s.id}.json diverges from registry` });
    }
  }
  return { valid: issues.length === 0, eventCount: lines.length, headHash: prev, issues, limitation: 'Hash chaining detects accidental or partial tampering; an administrator able to rewrite the entire log can recompute it. This is not a digital signature or immutable WORM storage.' };
}

export function readAudit(root = '.') {
  requireWorkspace(root);
  return fs.readFileSync(workspacePath(root, 'audit.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}

function persistRegistry(root, reg) {
  assertWritableSchema(reg);
  writeJson(workspacePath(root, 'registry.json'), reg);
  for (const s of reg.systems) writeJson(workspacePath(root, 'systems', `${s.id}.json`), s);
}

function recordHash(s) { return sha256(Buffer.from(canonical(s))); }

function sanitizeRegisterInput(input) {
  const s = { ...input };
  for (const k of SYSTEM_OWNED) delete s[k];
  s.provenance = { kind: 'owner-declared', confirmedByOwner: false };
  s.createdAt = now();
  s.evidenceIds = [];
  return s;
}

export function registerSystem(root, input, actor = 'local-user', { dryRun = false, provenance } = {}) {
  ensureWorkspace(root);
  return withLock(root, () => {
    const s = sanitizeRegisterInput(input);
    if (provenance && typeof provenance === 'object') s.provenance = { kind: String(provenance.kind || 'owner-declared'), confirmedByOwner: provenance.confirmedByOwner === true };
    assertNoSecrets(s, 'system record');
    const schemaErrs = validateSystemSchema(s).filter((e) => !e.includes('expected const'));
    const hard = [...validateSystem(s), ...schemaErrs];
    if (hard.length) throw new Error('Invalid system: ' + hard.join('; '));
    const p = workspacePath(root, 'registry.json');
    const reg = readJson(p, { schemaVersion: SCHEMA_VERSION, systems: [] });
    assertWritableSchema(reg);
    if (reg.systems.some((x) => x.id === s.id)) throw new Error(`System already exists: ${s.id}`);
    Object.assign(s, { schemaVersion: SCHEMA_VERSION, lifecycle: s.lifecycle || 'draft', updatedAt: now() });
    for (const k of ['models', 'tools', 'dataSources', 'humanCheckpoints', 'prohibitedUses', 'controls', 'exceptions']) s[k] = s[k] || [];
    if (dryRun) return { dryRun: true, system: s };
    reg.systems.push(s);
    reg.updatedAt = now();
    persistRegistry(root, reg);
    appendAuditUnlocked(root, { actor, action: 'system.registered', entityId: s.id, details: { lifecycle: s.lifecycle, provenance: s.provenance?.kind || 'owner-declared', recordHash: recordHash(s) } });
    return s;
  });
}

export function listSystems(root = '.') {
  requireWorkspace(root);
  return readJson(workspacePath(root, 'registry.json'), { systems: [] }).systems;
}

export function getSystem(root, id) {
  const s = listSystems(root).find((x) => x.id === id);
  if (!s) throw new Error(`Unknown system: ${id}`);
  return s;
}

export function listEvidence(root = '.') {
  requireWorkspace(root);
  return readJson(workspacePath(root, 'evidence', 'index.json'), { items: [] }).items;
}

function mutateSystem(root, id, actor, action, mutator, { dryRun = false } = {}) {
  requireWorkspace(root);
  return withLock(root, () => {
    const p = workspacePath(root, 'registry.json');
    const reg = readJson(p, { systems: [] });
    assertWritableSchema(reg);
    const idx = reg.systems.findIndex((x) => x.id === id);
    if (idx < 0) throw new Error(`Unknown system: ${id}`);
    const before = structuredClone(reg.systems[idx]);
    const after = mutator(structuredClone(before));
    after.updatedAt = now();
    after.id = before.id;
    after.createdAt = before.createdAt;
    after.provenance = before.provenance;
    assertNoSecrets(after, 'system record');
    const errs = [...validateSystem(after), ...validateSystemSchema(after).filter((e) => !e.includes('expected const'))];
    if (errs.length) throw new Error('Invalid system: ' + errs.join('; '));
    if (dryRun) return { dryRun: true, beforeHash: recordHash(before), afterHash: recordHash(after), system: after };
    reg.systems[idx] = after;
    reg.updatedAt = now();
    persistRegistry(root, reg);
    appendAuditUnlocked(root, { actor, action, entityId: id, details: { beforeHash: recordHash(before), recordHash: recordHash(after) } });
    return after;
  });
}

export function updateSystem(root, id, patch, actor = 'local-user', opts = {}) {
  return mutateSystem(root, id, actor, 'system.updated', (s) => {
    const next = { ...s, ...patch, id: s.id };
    for (const k of SYSTEM_OWNED) if (k !== 'updatedAt') next[k] = s[k];
    return next;
  }, opts);
}

export function retireSystem(root, id, actor = 'local-user', opts = {}) {
  return mutateSystem(root, id, actor, 'system.retired', (s) => ({ ...s, lifecycle: 'retired' }), opts);
}

export function addControl(root, id, control, actor = 'local-user', opts = {}) {
  return mutateSystem(root, id, actor, 'control.added', (s) => {
    s.controls = s.controls || [];
    if (!control?.id) throw new Error('control.id is required');
    if (s.controls.some((c) => c.id === control.id)) throw new Error(`Control already exists: ${control.id}`);
    s.controls.push({ status: 'planned', evidenceIds: [], ...control });
    return s;
  }, opts);
}

export function linkEvidence(root, id, controlId, evidenceId, actor = 'local-user', opts = {}) {
  return mutateSystem(root, id, actor, 'control.evidence-linked', (s) => {
    const c = (s.controls || []).find((x) => x.id === controlId);
    if (!c) throw new Error(`Unknown control: ${controlId}`);
    const ev = listEvidence(root).find((e) => e.id === evidenceId && e.systemId === id);
    if (!ev) throw new Error(`Unknown evidence: ${evidenceId}`);
    c.evidenceIds = [...new Set([...(c.evidenceIds || []), evidenceId])];
    if (c.status === 'planned' || c.status === 'implemented') c.status = 'evidence-attached';
    return s;
  }, opts);
}

export function verifyControl(root, id, controlId, verifier, actor = 'local-user', opts = {}) {
  if (!verifier || typeof verifier !== 'string' || !verifier.trim()) throw new Error('--verifier is required');
  return mutateSystem(root, id, actor, 'control.verified', (s) => {
    const c = (s.controls || []).find((x) => x.id === controlId);
    if (!c) throw new Error(`Unknown control: ${controlId}`);
    if (!c.evidenceIds?.length) throw new Error('Cannot verify a control with no linked evidence');
    c.status = 'verified-by-named-reviewer';
    c.verifier = verifier.trim();
    c.verifiedAt = now();
    return s;
  }, opts);
}

export function requestException(root, id, exception, actor = 'local-user', opts = {}) {
  if (!exception || typeof exception !== 'object') throw new Error('exception must be an object');
  for (const k of ['id', 'ruleId', 'rationale', 'scope', 'expiresAt']) {
    if (typeof exception[k] !== 'string' || !exception[k].trim()) throw new Error(`exception.${k} is required`);
  }
  if (!/^GOV-\d{3}$/.test(exception.ruleId)) throw new Error('exception.ruleId must match GOV-000');
  if (!Number.isFinite(Date.parse(exception.expiresAt))) throw new Error('exception.expiresAt must be an ISO date');
  return mutateSystem(root, id, actor, 'exception.requested', (s) => {
    s.exceptions = s.exceptions || [];
    s.exceptions.push({ ...exception, status: 'requested', requestedBy: actor, requestedAt: now() });
    return s;
  }, opts);
}

export function approveException(root, id, exceptionId, approver, actor = 'local-user', opts = {}) {
  if (!approver?.name || approver.type !== 'human') throw new Error('Approver must be a named human');
  if (approver.name === actor) throw new Error('Author and approver must be different people');
  return mutateSystem(root, id, actor, 'exception.approved', (s) => {
    const ex = (s.exceptions || []).find((e) => e.id === exceptionId);
    if (!ex) throw new Error(`Unknown exception: ${exceptionId}`);
    ex.approver = approver;
    ex.status = 'approved';
    ex.approvedAt = now();
    return s;
  }, opts);
}

export function revokeException(root, id, exceptionId, actor = 'local-user', opts = {}) {
  return mutateSystem(root, id, actor, 'exception.revoked', (s) => {
    const ex = (s.exceptions || []).find((e) => e.id === exceptionId);
    if (!ex) throw new Error(`Unknown exception: ${exceptionId}`);
    ex.status = 'revoked';
    ex.expiresAt = now();
    return s;
  }, opts);
}

export function recordReview(root, id, review, actor = 'local-user', opts = {}) {
  return mutateSystem(root, id, actor, 'review.recorded', (s) => {
    s.reviews = s.reviews || [];
    s.reviews.push({ ...review, recordedAt: now(), actor });
    if (review.nextReviewAt) s.nextReviewAt = review.nextReviewAt;
    return s;
  }, opts);
}

export function importManifests(root, repoRoot, actor = 'local-user') {
  ensureWorkspace(root);
  const { manifests, notes } = loadManifests(repoRoot);
  const result = { imported: [], skipped: [], rejected: [], notes };
  const existing = new Set(listSystems(root).map((s) => s.id));
  for (const m of manifests) {
    if (!m.system) { result.rejected.push({ path: m.path, status: m.status, errors: m.errors }); continue; }
    if (existing.has(m.system.id)) { result.skipped.push({ path: m.path, id: m.system.id, reason: 'already registered; use diff to review changes' }); continue; }
    registerSystem(root, { ...m.system, provenance: undefined }, actor, { provenance: { kind: 'repository-manifest', confirmedByOwner: false } });
    existing.add(m.system.id);
    result.imported.push({ path: m.path, id: m.system.id, digest: m.digest });
  }
  return result;
}

export function assessSystem(root, id, at = Date.now()) {
  const s = getSystem(root, id);
  const live = verifyEvidence(root, id, at);
  const liveById = new Map(live.map((e) => [e.id, e]));
  const evidence = listEvidence(root).filter((e) => e.systemId === id).map((e) => ({ ...e, state: liveById.get(e.id)?.state || 'missing' }));
  const { pack, hash } = loadPolicy(root);
  const enabled = new Set((Array.isArray(pack) ? pack : pack.rules || RULES).filter((r) => r.enabled !== false).map((r) => r.id));
  const risk = computeRisk(s), complete = completeness(s);
  const evaluated = evaluateRules(s, evidence, at);
  const rules = evaluated.rules.filter((r) => enabled.has(r.id) || r.id === 'GOV-003');
  const findings = rules.filter((r) => ['fail', 'unknown', 'exception-approved'].includes(r.status)).map((r) => ({
    id: r.id, severity: r.severity, status: r.status, claim: r.reason, evidence: [], confidence: 'low-to-medium',
    limitations: 'Static registry assessment of owner declarations; owner confirmation required.', recommendedOwnerAction: r.ownerAction || 'Review with the accountable owner.'
  }));
  const unknowns = [...rules.filter((r) => r.status === 'unknown').map((r) => `${r.id}: ${r.reason}`), ...risk.unknownFactors.map((f) => `risk input ${f} is unknown`)];
  const passCount = rules.filter((r) => r.status === 'pass' && r.id !== 'GOV-003').length;
  return {
    schema: 'governsutra.assessment.v2', systemId: id, systemName: s.name, lifecycle: s.lifecycle, generatedAt: new Date(at).toISOString(), toolVersion: VERSION,
    policyHash: hash, passCount,
    scope: { boundary: 'Registry record plus attached evidence references only. No runtime, code or data inspection.', dataCutoff: s.updatedAt || null, provenance: s.provenance || { kind: 'owner-declared' } },
    components: { models: s.models || [], tools: s.tools || [], dataSources: s.dataSources || [] },
    risk, completeness: complete, rules, findings, unknowns,
    controls: (s.controls || []).map((c) => ({ id: c.id || null, name: c.name || null, status: c.status || 'unknown', evidenceIds: c.evidenceIds || [], verifier: c.verifier || null })),
    evidence: evidence.map((e) => ({ id: e.id, kind: e.kind, relativePath: e.relativePath, sha256: e.sha256, recordedAt: e.recordedAt, expiresAt: e.expiresAt || null, status: e.status, state: e.state })),
    exceptions: evaluated.exceptions, humanDecisions: [],
    decision: 'HUMAN_REVIEW_REQUIRED',
    recommendedActions: findings.filter((f) => f.status !== 'exception-approved').map((f) => `${f.id}: ${f.recommendedOwnerAction}`),
    limitations: ['Rules evaluate owner declarations and attached evidence references; they do not verify that declarations are true.', 'Risk score is an internal prioritization indicator, not a legal risk tier.', 'Framework mappings are informational and are not applied automatically.'],
    disclaimer: 'This is an internal engineering review aid. It is not legal advice, a regulatory classification, a compliance determination, a certification or proof of safety.'
  };
}

export function addEvidence(root, { systemId, file, kind = 'general', actor = 'local-user', scope = 'project-local', expiresAt, verifier, limitations }) {
  requireWorkspace(root);
  getSystem(root, systemId);
  const base = path.resolve(root);
  const abs = path.resolve(base, file);
  if (!isInside(base, abs) || abs === base) throw new Error('Evidence file must be inside the workspace root');
  const rel = path.relative(base, abs).split(path.sep).join('/');
  if (isSecretPath(rel) || /(^|\/)(\.env($|\.)|secrets?|credentials?|\.ssh|\.aws)(\/|$)/i.test(rel) || /\.(pem|key|p12|pfx)$/i.test(rel)) throw new Error('Secret-like paths cannot be attached as evidence');
  if (/^\.governsutra(\/|$)/.test(rel)) throw new Error('Governance workspace state cannot be attached as evidence');
  if (expiresAt !== undefined && !Number.isFinite(Date.parse(expiresAt))) throw new Error('expiresAt must be an ISO date');
  if (expiresAt && Date.parse(expiresAt) < Date.now()) throw new Error('expiresAt is already in the past');
  if (!fs.existsSync(abs)) throw new Error('Evidence file not found or not a regular file');
  const st = fs.lstatSync(abs);
  if (st.isSymbolicLink()) throw new Error('Symbolic links are not accepted as evidence');
  if (!st.isFile()) throw new Error('Evidence file not found or not a regular file');
  if (!isInside(fs.realpathSync(base), fs.realpathSync(abs))) throw new Error('Evidence symlink resolves outside the workspace');
  const opened = openRegularFile(abs, 2 * 1024 * 1024);
  if (!opened) throw new Error('Evidence file not found or not a regular file');
  if (opened.oversize) throw new Error('Evidence file exceeds 2 MiB limit');
  const bytes = opened.buf;
  const text = bytes.toString('utf8');
  if (findSecrets(text).length) throw new Error('Evidence file contains a secret-like value; refusing to attach. The matched value is not shown.');
  return withLock(root, () => {
    const evidence = {
      id: `EVD-${crypto.randomUUID()}`, systemId, kind, relativePath: rel, sha256: sha256(bytes), sizeBytes: bytes.length, scope, recordedAt: now(), expiresAt: expiresAt || null,
      verifier: verifier || null, retention: 'owner-defined', limitations: limitations || 'Digest proves the file bytes at recording time; it does not validate content or authorship.', status: 'reference-hashed-not-content-validated'
    };
    const p = workspacePath(root, 'evidence', 'index.json');
    const idx = readJson(p, { items: [] });
    idx.items.push(evidence);
    writeJson(p, idx);
    const reg = readJson(workspacePath(root, 'registry.json'), { systems: [] });
    const target = reg.systems.find((x) => x.id === systemId);
    target.evidenceIds = target.evidenceIds || [];
    target.evidenceIds.push(evidence.id);
    target.updatedAt = now();
    persistRegistry(root, reg);
    appendAuditUnlocked(root, { actor, action: 'evidence.added', entityId: systemId, details: { evidenceId: evidence.id, kind, sha256: evidence.sha256, relativePath: evidence.relativePath, recordHash: recordHash(target) } });
    return evidence;
  });
}

export function verifyEvidence(root, systemId, at = Date.now()) {
  requireWorkspace(root);
  const base = path.resolve(root);
  const items = listEvidence(root).filter((e) => !systemId || e.systemId === systemId);
  if (systemId && !items.length && !listSystems(root).some((s) => s.id === systemId)) throw new Error(`Unknown system: ${systemId}`);
  return items.map((e) => {
    const abs = path.resolve(base, e.relativePath);
    let state = 'ok';
    try {
      if (!isInside(base, abs) || fs.lstatSync(abs).isSymbolicLink()) state = 'unsafe-path';
      else {
        const opened = openRegularFile(abs, 2 * 1024 * 1024);
        if (!opened || opened.oversize) state = 'unsafe-path';
        else if (sha256(opened.buf) !== e.sha256) state = 'digest-changed';
      }
    } catch { state = 'missing'; }
    if (state === 'ok' && e.expiresAt && Date.parse(e.expiresAt) < at) state = 'expired';
    return { id: e.id, systemId: e.systemId, relativePath: e.relativePath, state };
  });
}

export function writeReport(root, id, outDir, { force = false } = {}) {
  const a = assessSystem(root, id);
  const dir = path.resolve(outDir || workspacePath(root, 'reports', id));
  fs.mkdirSync(dir, { recursive: true });
  const files = {
    [`${id}-assessment.json`]: JSON.stringify(a, null, 2) + '\n',
    [`${id}-assessment.md`]: renderMarkdownReport(a),
    [`${id}-assessment.html`]: renderHtmlReport(a)
  };
  for (const [name, body] of Object.entries(files)) {
    const dest = path.join(dir, name);
    if (fs.existsSync(dest) && !force) throw new Error(`Refusing to replace ${dest}; pass --force after review`);
    atomicWrite(dest, body, 0o644);
  }
  appendAudit(root, { action: 'assessment.reported', entityId: id, details: { riskScore: a.risk.score, decision: a.decision } });
  return { assessment: a, directory: dir, files: Object.keys(files) };
}

export function doctor(root = '.', { repair = false } = {}) {
  const checks = [];
  const add = (id, ok, detail, fix) => checks.push({ id, ok, detail, fix: ok ? null : fix });
  const major = Number(process.versions.node.split('.')[0]);
  add('node', major >= 22, `Node ${process.version}`, 'Install Node.js 22 or later');
  const exists = workspaceExists(root);
  add('workspace', true, exists ? 'workspace present' : 'no workspace (run governsutra init to create one)', exists ? null : 'Run: governsutra init');
  if (exists) {
    try {
      const reg = readJson(workspacePath(root, 'registry.json'), null);
      add('registry', !!reg && Array.isArray(reg.systems), 'registry.json readable', 'Restore from backup: governsutra restore --from FILE');
      try { assertWritableSchema(reg); add('schema', true, `schemaVersion ${reg.schemaVersion}`, null); }
      catch (e) { add('schema', false, e.message, 'Upgrade GovernSutra before writing'); }
    } catch (e) { add('registry', false, e.message, 'Run: governsutra doctor --repair'); }
    try {
      const v = verifyAudit(root);
      add('audit', v.valid, v.valid ? `chain valid, ${v.eventCount} events` : v.issues.map((i) => i.reason).join('; '), 'Restore audit log from backup');
    } catch (e) { add('audit', false, e.message, 'Run: governsutra doctor --repair'); }
    try {
      const ev = verifyEvidence(root);
      const bad = ev.filter((x) => x.state !== 'ok');
      add('evidence', bad.length === 0, bad.length ? `${bad.length} evidence item(s) not ok` : `${ev.length} evidence item(s) ok`, 'Re-attach or refresh evidence');
    } catch (e) { add('evidence', false, e.message, 'Inspect .governsutra/evidence'); }
    const policyPath = workspacePath(root, 'policies', 'default.json');
    add('policy', fs.existsSync(policyPath), fs.existsSync(policyPath) ? 'policy file present' : 'policy file missing', 'Run: governsutra init');
  }
  if (repair && exists) {
    try {
      const auditPath = workspacePath(root, 'audit.jsonl');
      const raw = fs.readFileSync(auditPath, 'utf8');
      let droppedTorn = false;
      if (raw && !raw.endsWith('\n')) {
        const lines = raw.split('\n');
        const last = lines.at(-1);
        try { JSON.parse(last); } catch {
          fs.writeFileSync(auditPath, lines.slice(0, -1).filter(Boolean).join('\n') + (lines.length > 1 ? '\n' : ''));
          droppedTorn = true;
        }
      }
      const before = verifyAudit(root);
      if (!droppedTorn && !before.valid) {
        add('repair', false, 'audit log is invalid; refusing to rewrite the checkpoint from a truncated or edited log', 'Restore from backup');
      } else {
        const lines = fs.readFileSync(auditPath, 'utf8').split('\n').filter(Boolean);
        const headHash = lines.length ? JSON.parse(lines.at(-1)).hash : 'GENESIS';
        writeJson(workspacePath(root, 'audit.head.json'), { eventCount: lines.length, headHash, updatedAt: now() });
        const after = verifyAudit(root);
        add('repair', after.valid, after.valid ? 'rewrote checkpoint after repairing a torn last line' : after.issues.map((i) => i.reason).join('; '), after.valid ? null : 'Restore from backup');
      }
    } catch (e) { add('repair', false, e.message, 'Restore from backup'); }
  }
  const ok = checks.every((c) => c.ok);
  return { ok, tool: `governsutra-ai ${VERSION}`, node: process.version, platform: process.platform, workspace: path.resolve(root), checks, offlineCore: true, runtimeDependencies: 0 };
}

function copyBackup(root, dest) {
  const from = workspacePath(root);
  const to = path.resolve(dest);
  if (to === from || isInside(from, to)) throw new Error('Backup destination must be outside the live workspace');
  fs.cpSync(from, to, { recursive: true, filter: (src) => path.basename(src) !== 'lock' });
  return { backup: to, createdAt: now() };
}

export function backupWorkspace(root, dest) {
  requireWorkspace(root);
  return withLock(root, () => copyBackup(root, dest));
}

export function restoreWorkspace(root, from, { verify = true } = {}) {
  const src = path.resolve(from);
  if (!fs.existsSync(path.join(src, 'registry.json'))) throw new Error('Backup is missing registry.json');
  if (!fs.existsSync(path.join(src, 'audit.jsonl'))) throw new Error('Backup is missing audit.jsonl');
  const dest = workspacePath(root);
  const run = () => {
    const pre = fs.existsSync(dest) ? `${dest}.pre-restore-${Date.now()}` : null;
    if (pre) fs.cpSync(dest, pre, { recursive: true });
    fs.rmSync(dest, { recursive: true, force: true });
    fs.cpSync(src, dest, { recursive: true, filter: (p) => path.basename(p) !== 'lock' });
    try { fs.unlinkSync(path.join(dest, 'lock')); } catch { /* restored trees must not keep a stale lock */ }
    if (verify) {
      const v = verifyAudit(root);
      if (!v.valid) {
        fs.rmSync(dest, { recursive: true, force: true });
        if (pre) fs.cpSync(pre, dest, { recursive: true });
        throw new Error('Restored workspace failed audit verify');
      }
    }
    return { restored: dest, verified: verify };
  };
  fs.mkdirSync(path.resolve(root), { recursive: true });
  return run();
}

export function migrateWorkspace(root, { dryRun = false } = {}) {
  requireWorkspace(root);
  const backup = path.join(path.resolve(root), `.governsutra-backup-${Date.now()}`);
  return withLock(root, () => {
    if (!dryRun) copyBackup(root, backup);
    const reg = readJson(workspacePath(root, 'registry.json'), { systems: [] });
    assertWritableSchema(reg);
    const next = { ...reg, schemaVersion: SCHEMA_VERSION, updatedAt: now() };
    if (!dryRun) persistRegistry(root, next);
    return { dryRun, from: reg.schemaVersion, to: SCHEMA_VERSION, backup: dryRun ? null : backup, systems: next.systems.length };
  });
}
