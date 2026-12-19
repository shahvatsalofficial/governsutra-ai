// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Epic C/D feature commands. Offline by default. Never claims legal compliance.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { sha256, now, canonical } from './util.mjs';
import { scanRepository } from './scan.mjs';
import { findSecrets, isSecretPath } from './secrets.mjs';
import { loadIntel, matchVulnerabilities, intelStatus } from './intel.mjs';
import {
  listSystems, getSystem, assessSystem, scanRepository as _scan, registerSystem, writeReport, verifyAudit, listEvidence
} from './index.mjs';
import { requireWorkspace, workspacePath, writeJson, readJson, ensureWorkspace } from './store.mjs';
import { VERSION } from './version.mjs';

export function scanSecrets(repoRoot, { history = false } = {}) {
  const scan = scanRepository(repoRoot);
  const findings = [];
  const skippedSecretFiles = [];
  const base = path.resolve(repoRoot);
  const walk = (dir, rel = '') => {
    let ents = [];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const ent of ents) {
      if (['.git', 'node_modules', '.governsutra'].includes(ent.name) || ent.isSymbolicLink()) continue;
      const child = path.join(dir, ent.name);
      const childRel = rel ? `${rel}/${ent.name}` : ent.name;
      if (ent.isDirectory()) walk(child, childRel);
      else if (ent.isFile()) {
        if (isSecretPath(childRel)) { skippedSecretFiles.push(childRel); continue; }
        let fd;
        try { fd = fs.openSync(child, 'r'); } catch { continue; }
        let text;
        try {
          const st = fs.fstatSync(fd);
          if (!st.isFile() || st.size > 1024 * 1024) continue;
          text = fs.readFileSync(fd, 'utf8');
        } catch { continue; }
        finally { fs.closeSync(fd); }
        if (typeof text !== 'string') continue;
        for (const hit of findSecrets(text, { path: childRel })) findings.push({ ...hit, rotate: rotateHint(hit.type) });
      }
    }
  };
  walk(base);
  if (history) {
    const g = spawnSync('git', ['-C', base, 'log', '-p', '--all', '-n', '50'], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
    if (g.status === 0) {
      for (const hit of findSecrets(g.stdout, { path: 'git-history' })) findings.push({ ...hit, rotate: rotateHint(hit.type) });
    }
  }
  return { schema: 'governsutra.secrets.v1', scannedAt: now(), findings, skippedSecretFiles, scanNotes: scan.notes, note: 'Matched values are not stored. Secret-like files such as .env are noted and not read. Rotate and revoke any live credential.' };
}

function rotateHint(type) {
  return `Rotate and revoke the ${type} credential at the provider, then purge it from git history if it was committed.`;
}

export function intelScan(root, repoRoot) {
  const scan = scanRepository(repoRoot || root);
  const intel = loadIntel(root);
  const packages = scan.candidates.filter((c) => c.metadata?.packageName).map((c) => ({ name: c.metadata.packageName, version: c.version }));
  const vulns = matchVulnerabilities(packages, intel);
  return { schema: 'governsutra.intel-scan.v1', intel: intelStatus(root), packages, vulnerabilities: vulns, candidates: scan.candidates.length };
}

export function stackInventory(repoRoot) {
  const base = path.resolve(repoRoot);
  const intel = loadIntel();
  const items = [];
  const add = (kind, name, version, source) => items.push({ kind, name, version, source });
  if (fs.existsSync(path.join(base, 'package.json'))) {
    const pkg = JSON.parse(fs.readFileSync(path.join(base, 'package.json'), 'utf8').replace(/^\uFEFF/, ''));
    add('runtime', 'nodejs', pkg.engines?.node || 'unknown', 'package.json');
    add('package-manager', 'npm', 'declared', 'package.json');
    for (const [n, v] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })) add('framework', n, v, 'package.json');
  }
  if (fs.existsSync(path.join(base, 'pyproject.toml'))) add('language', 'python', 'declared', 'pyproject.toml');
  if (fs.existsSync(path.join(base, 'go.mod'))) add('language', 'go', 'declared', 'go.mod');
  const eol = [];
  for (const item of items) {
    for (const row of intel.data?.eol || []) {
      const ver = String(item.version);
      const cycleHit = ver === row.cycle || ver.startsWith(`${row.cycle}.`) || ver === `v${row.cycle}` || ver.startsWith(`v${row.cycle}.`);
      if (item.name === row.product && cycleHit) eol.push({ ...item, eol: row.eol, status: Date.parse(row.eol) < Date.now() ? 'end-of-life' : 'supported' });
    }
  }
  return { schema: 'governsutra.stack.v1', items, eol, dataAgeDays: intel.ageDays, stale: intel.stale };
}

const DB_HINTS = [
  ['postgres', /postgres|pg\b|psycopg/i], ['mysql', /mysql|mariadb/i], ['sqlserver', /mssql|sqlserver/i],
  ['oracle', /oracle|oracledb/i], ['sqlite', /sqlite/i], ['mongodb', /mongodb|mongoose/i],
  ['redis', /redis/i], ['vector', /pinecone|weaviate|qdrant|chroma|milvus/i]
];

export function scanDataStores(repoRoot) {
  const base = path.resolve(repoRoot);
  const hits = [];
  const files = ['package.json', 'docker-compose.yml', 'docker-compose.yaml', 'compose.yml', '.env.example'];
  for (const f of files) {
    const p = path.join(base, f);
    if (!fs.existsSync(p)) continue;
    const text = f.startsWith('.env') ? '' : fs.readFileSync(p, 'utf8');
    if (f.startsWith('.env')) { hits.push({ store: 'env-file-present', file: f, note: 'contents not read' }); continue; }
    for (const [name, re] of DB_HINTS) if (re.test(text) || re.test(f)) hits.push({ store: name, file: f, flags: dbFlags(text) });
  }
  return { schema: 'governsutra.datastores.v1', stores: hits, note: 'No database connection is opened and no rows are read.' };
}

function dbFlags(text) {
  const flags = [];
  if (/password\s*[:=]\s*['"]?(?:postgres|admin|root|password|123456)/i.test(text)) flags.push('default-or-weak-password');
  if (/0\.0\.0\.0:\d+/.test(text) || /ports:\s*\n\s*-\s*['"]?\d+:\d+/.test(text)) flags.push('published-port');
  if (!/sslmode=require|tls:\s*true|requireSSL/i.test(text)) flags.push('tls-not-declared');
  if (!/backup/i.test(text)) flags.push('no-backup-note');
  return flags;
}

export function scanIac(repoRoot) {
  const base = path.resolve(repoRoot);
  const findings = [];
  const envMap = { development: [], test: [], production: [], unknown: [] };
  const consider = (rel, text) => {
    if (/bedrock|azure.?openai|vertex/i.test(text)) findings.push({ file: rel, kind: 'managed-ai-service', detail: 'Managed AI service referenced' });
    if (/resource\s+"aws_s3_bucket"|public-read|0\.0\.0\.0\/0/i.test(text)) findings.push({ file: rel, kind: 'iac-exposure', detail: 'Possible public exposure pattern', fix: 'Restrict CIDR and disable public ACLs.' });
    if (/FROM\s+\S+:latest/i.test(text)) findings.push({ file: rel, kind: 'unpinned-image', detail: 'Container image uses latest', fix: 'Pin the image digest.' });
    const env = /prod/i.test(rel) ? 'production' : /test/i.test(rel) ? 'test' : /dev/i.test(rel) ? 'development' : 'unknown';
    envMap[env].push(rel);
  };
  const walk = (dir, rel = '') => {
    let ents = [];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const ent of ents) {
      if (['.git', 'node_modules'].includes(ent.name) || ent.isSymbolicLink()) continue;
      const childRel = rel ? `${rel}/${ent.name}` : ent.name;
      const child = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(child, childRel);
      else if (/\.(tf|tfvars|bicep|yml|yaml)$/i.test(ent.name) || /^Dockerfile/i.test(ent.name) || /cloudformation/i.test(ent.name)) {
        try { consider(childRel, fs.readFileSync(child, 'utf8')); } catch { /* skip */ }
      }
    }
  };
  walk(base);
  return { schema: 'governsutra.iac.v1', findings, environments: envMap, note: 'Offline file checks only. No cloud credentials used.' };
}

export function scanMcpSecurity(repoRoot) {
  const scan = scanRepository(repoRoot);
  const findings = [];
  for (const c of scan.candidates.filter((x) => x.type === 'mcp-server')) {
    const cmd = c.metadata?.command || '';
    if (cmd === 'npx' || cmd === 'uvx') findings.push({ server: c.name, issue: 'unpinned-npx-or-uvx', fix: 'Pin the package version in the MCP command args.' });
    if (c.metadata?.transport === 'remote-url-redacted') findings.push({ server: c.name, issue: 'remote-url', fix: 'Confirm the remote MCP host is approved.' });
  }
  const base = path.resolve(repoRoot);
  for (const rel of ['AGENTS.md', 'CLAUDE.md', '.cursor/rules']) {
    const p = path.join(base, rel);
    let fd;
    try { fd = fs.openSync(p, 'r'); } catch { continue; }
    try {
      const st = fs.fstatSync(fd);
      if (!st.isFile() || st.size > 1024 * 1024) continue;
      const t = fs.readFileSync(fd, 'utf8');
      if (/[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/.test(t)) findings.push({ file: rel, issue: 'hidden-unicode', fix: 'Remove bidirectional or zero-width characters from instruction files.' });
    } catch { continue; }
    finally { fs.closeSync(fd); }
  }
  return { schema: 'governsutra.mcp-security.v1', servers: scan.candidates.filter((x) => x.type === 'mcp-server'), findings };
}

export function scanCi(repoRoot) {
  const dir = path.join(path.resolve(repoRoot), '.github', 'workflows');
  const findings = [];
  if (!fs.existsSync(dir)) return { schema: 'governsutra.ci.v1', findings };
  for (const name of fs.readdirSync(dir).filter((f) => /\.ya?ml$/.test(f))) {
    const rel = `.github/workflows/${name}`;
    const text = fs.readFileSync(path.join(dir, name), 'utf8');
    if (/uses:\s*[^@\s]+@v\d+/i.test(text) || /uses:\s*[^@\s]+@(main|master)/i.test(text)) findings.push({ file: rel, issue: 'unpinned-action', fix: 'Pin actions to a full commit SHA.' });
    if (/permissions:\s*write-all/.test(text)) findings.push({ file: rel, issue: 'write-all-permissions', fix: 'Set least permissions per job.' });
    if (/pull_request_target/.test(text) && /checkout/.test(text)) findings.push({ file: rel, issue: 'pull_request_target-checkout', fix: 'Do not check out untrusted PR head with pull_request_target.' });
    if (/\$\{\{\s*github\.event\.(issue|comment|pull_request)\./.test(text) && /run:/.test(text)) findings.push({ file: rel, issue: 'script-injection', fix: 'Pass untrusted event fields through env, not inline shell.' });
  }
  return { schema: 'governsutra.ci.v1', findings };
}

export function importSarif(file) {
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  const runs = doc.runs || [];
  const findings = [];
  for (const run of runs) {
    const tool = run.tool?.driver?.name || 'unknown-tool';
    for (const r of run.results || []) {
      findings.push({ source: tool, date: run.invocations?.[0]?.endTimeUtc || now(), ruleId: r.ruleId, level: r.level, message: r.message?.text || '', locations: r.locations || [] });
    }
  }
  return { schema: 'governsutra.bridge-import.v1', findings };
}

export function exportSarif(findings, tool = 'governsutra-ai') {
  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [{ tool: { driver: { name: tool, version: VERSION } }, results: (findings || []).map((f) => ({ ruleId: f.id || f.ruleId || 'GS', level: f.severity === 'high' || f.status === 'fail' ? 'error' : 'warning', message: { text: f.reason || f.claim || f.message || '' } })) }]
  };
}

export function exportBom(root, { format = 'cyclonedx' } = {}) {
  requireWorkspace(root);
  const systems = listSystems(root);
  if (format === 'spdx') {
    return {
      spdxVersion: 'SPDX-3.0',
      name: 'GovernSutra-AI-BOM',
      created: now(),
      packages: systems.flatMap((s) => (s.models || []).map((m) => ({ name: m.name, versionInfo: m.version || 'unknown', supplier: m.provider || 'unknown' })))
    };
  }
  return {
    bomFormat: 'CycloneDX',
    specVersion: '1.7',
    serialNumber: `urn:uuid:${sha256(Buffer.from(canonical(systems))).slice(0, 32)}`,
    metadata: { timestamp: now(), tools: [{ name: 'governsutra-ai', version: VERSION }] },
    components: systems.flatMap((s) => [
      ...(s.models || []).map((m) => ({ type: 'machine-learning-model', name: m.name, version: m.version || 'unknown', publisher: m.provider || 'unknown' })),
      ...(s.tools || []).map((t) => ({ type: 'application', name: t.name, version: t.version || 'unknown' }))
    ])
  };
}

export function importBom(root, file, actor = 'local-user') {
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  const components = doc.components || doc.packages || [];
  return { imported: components.length, note: 'BOM import records observed components; an owner must confirm before they become authoritative.', actor };
}

export function checkProject(root, { repo, baseline } = {}) {
  requireWorkspace(root);
  const scan = scanRepository(repo || root);
  const systems = listSystems(root);
  const declared = new Set(systems.flatMap((s) => [...(s.models || []).map((m) => m.name), ...(s.tools || []).map((t) => t.name)]));
  const gaps = scan.candidates.filter((c) => !declared.has(c.name) && !declared.has(c.metadata?.packageName));
  let base = [];
  if (baseline && fs.existsSync(baseline)) base = JSON.parse(fs.readFileSync(baseline, 'utf8')).accepted || [];
  const accepted = new Set(base);
  const blocking = gaps.filter((g) => !accepted.has(`${g.type}:${g.name}`));
  const assessments = systems.map((s) => assessSystem(root, s.id));
  const fails = assessments.flatMap((a) => a.rules.filter((r) => r.status === 'fail').map((r) => ({ systemId: a.systemId, rule: r.id, reason: r.reason })));
  return {
    schema: 'governsutra.check.v1',
    generatedAt: now(),
    undeclared: blocking,
    baselineAccepted: gaps.length - blocking.length,
    ruleFailures: fails,
    decision: blocking.length || fails.length ? 'FAIL' : 'PASS_HUMAN_REVIEW_REQUIRED',
    note: 'check evaluates this project register and repository. self-test only checks GovernSutra itself.'
  };
}

export function discoverDraft(root, repoRoot) {
  const scan = scanRepository(repoRoot || root);
  const draft = {
    id: 'DRAFT-001',
    name: 'Discovered draft (unconfirmed)',
    intendedUse: 'UNKNOWN — owner must confirm intended use',
    owner: 'UNKNOWN',
    riskOwner: 'UNKNOWN',
    models: scan.candidates.filter((c) => /model|sdk/.test(c.type)).map((c) => ({ name: c.name, version: c.version, provider: 'observed' })),
    tools: scan.candidates.filter((c) => c.type === 'mcp-server').map((c) => ({ name: c.name, version: 'unknown', permissions: [] })),
    dataSources: [],
    humanCheckpoints: [],
    prohibitedUses: [],
    lifecycle: 'draft',
    provenance: { kind: 'observed-draft', confirmedByOwner: false }
  };
  const declared = workspaceExistsSafe(root) ? listSystems(root) : [];
  const declaredNames = new Set(declared.flatMap((s) => [...(s.models || []).map((m) => m.name), ...(s.tools || []).map((t) => t.name)]));
  const foundNames = new Set(scan.candidates.map((c) => c.name));
  return {
    draft,
    declaredAndFound: [...declaredNames].filter((n) => foundNames.has(n)),
    declaredNotFound: [...declaredNames].filter((n) => !foundNames.has(n)),
    foundNotDeclared: [...foundNames].filter((n) => !declaredNames.has(n))
  };
}

function workspaceExistsSafe(root) {
  try { requireWorkspace(root); return true; } catch { return false; }
}

export function affected(root, { pkg, model, cve } = {}) {
  requireWorkspace(root);
  const systems = listSystems(root);
  const hits = systems.filter((s) => {
    const blob = JSON.stringify({ models: s.models, tools: s.tools, dataSources: s.dataSources });
    return (pkg && blob.includes(pkg)) || (model && blob.includes(model)) || (cve && blob.includes(cve));
  }).map((s) => ({ id: s.id, name: s.name, owner: s.owner, dataSources: (s.dataSources || []).map((d) => d.name), next: 'Notify the owner and freeze changes until review.' }));
  return { schema: 'governsutra.affected.v1', query: { pkg, model, cve }, systems: hits, brief: hits.length ? `${hits.length} system(s) may be affected.` : 'No registered system mentions this query.' };
}

export function calendar(root, { days = 90 } = {}) {
  requireWorkspace(root);
  const intel = loadIntel(root);
  const horizon = Date.now() + days * 86400000;
  const items = [];
  for (const s of listSystems(root)) {
    if (s.nextReviewAt && Date.parse(s.nextReviewAt) <= horizon) items.push({ kind: 'review', systemId: s.id, at: s.nextReviewAt, owner: s.owner });
    for (const m of s.models || []) {
      const ret = (intel.data?.modelRetirements || []).find((r) => r.name === m.name && (!r.version || r.version === m.version));
      if (ret && Date.parse(ret.retiresAt) <= horizon) items.push({ kind: 'model-retirement', systemId: s.id, model: m.name, at: ret.retiresAt });
    }
  }
  const buckets = { 30: [], 60: [], 90: [] };
  for (const it of items) {
    const d = Math.ceil((Date.parse(it.at) - Date.now()) / 86400000);
    if (d <= 30) buckets[30].push(it);
    else if (d <= 60) buckets[60].push(it);
    else if (d <= 90) buckets[90].push(it);
  }
  return { schema: 'governsutra.calendar.v1', buckets, items };
}

export function exportIcs(cal) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//GovernSutra AI//EN'];
  for (const it of cal.items || []) {
    const day = String(it.at).slice(0, 10).replace(/-/g, '');
    lines.push('BEGIN:VEVENT', `DTSTART;VALUE=DATE:${day}`, `SUMMARY:${it.kind} ${it.systemId}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

export function statusSummary(root) {
  requireWorkspace(root);
  const systems = listSystems(root);
  const assessments = systems.map((s) => assessSystem(root, s.id));
  return {
    systems: systems.length,
    fail: assessments.reduce((n, a) => n + a.rules.filter((r) => r.status === 'fail').length, 0),
    unknown: assessments.reduce((n, a) => n + a.rules.filter((r) => r.status === 'unknown').length, 0),
    next: systems.length ? 'Run: governsutra check' : 'Run: governsutra discover --draft'
  };
}

export function explainRule(id) {
  const map = {
    'GOV-004': 'GOV-004 asks whether verified controls still point at current hashed evidence and a named human verifier. Changed or missing files cannot stay PASS.'
  };
  return { id, text: map[id] || `No plain-language note for ${id}. See rules/${id.toLowerCase()}.md` };
}

export function recordIncident(root, incident, actor = 'local-user') {
  requireWorkspace(root);
  const p = workspacePath(root, 'incidents', 'log.json');
  const log = readJson(p, { items: [] });
  const item = { id: incident.id || `INC-${Date.now()}`, ...incident, recordedAt: now(), actor };
  log.items.push(item);
  writeJson(p, log);
  return item;
}

export function drill(root) {
  requireWorkspace(root);
  return {
    schema: 'governsutra.drill.v1',
    systems: listSystems(root).map((s) => ({
      id: s.id,
      killSwitchOwner: s.killSwitchOwner || s.owner,
      rollbackOwner: s.rollbackOwner || s.riskOwner,
      checklist: ['Pause the system', 'Notify the owner', 'Preserve evidence hashes', 'Record the incident', 'Human decides restart']
    }))
  };
}

export function evidencePack(root, outDir, { asOf } = {}) {
  requireWorkspace(root);
  const dir = path.resolve(outDir);
  fs.mkdirSync(dir, { recursive: true });
  const systems = listSystems(root);
  const summary = { schema: 'governsutra.pack.v1', generatedAt: now(), asOf: asOf || now(), systems: systems.map((s) => s.id), audit: verifyAudit(root) };
  writeJson(path.join(dir, 'portfolio.json'), summary);
  for (const s of systems) writeReport(root, s.id, path.join(dir, s.id), { force: true });
  writeJson(path.join(dir, 'evidence.json'), { items: listEvidence(root) });
  const csv = ['id,name,owner,lifecycle', ...systems.map((s) => [s.id, s.name, s.owner, s.lifecycle].map(csvSafe).join(','))].join('\n') + '\n';
  fs.writeFileSync(path.join(dir, 'portfolio.csv'), csv);
  const seal = sha256(Buffer.from(canonical(summary)));
  writeJson(path.join(dir, 'pack.seal.json'), { sha256: seal, note: 'Detects change. Not a signature.' });
  return { directory: dir, systems: systems.length, sha256: seal };
}

function csvSafe(v) {
  const s = String(v ?? '');
  const guarded = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${guarded.replace(/"/g, '""')}"`;
}

export function importCsv(root, file, { dryRun = false, actor = 'local-user' } = {}) {
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) throw new Error('CSV needs a header and at least one row');
  const header = splitCsv(lines[0]).map((h) => h.trim());
  const required = ['id', 'name', 'intendedUse', 'owner', 'riskOwner'];
  for (const k of required) if (!header.includes(k)) throw new Error(`CSV missing column ${k}`);
  const results = { imported: [], skipped: [], errors: [] };
  ensureWorkspace(root);
  const existing = new Set(listSystems(root).map((s) => s.id));
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsv(lines[i]);
    const row = Object.fromEntries(header.map((h, idx) => [h, cols[idx] ?? '']));
    try {
      if (existing.has(row.id)) { results.skipped.push({ row: i + 1, id: row.id, reason: 'already registered' }); continue; }
      const rec = {
        id: row.id, name: row.name, intendedUse: row.intendedUse, owner: row.owner, riskOwner: row.riskOwner,
        models: [], tools: [], dataSources: [], humanCheckpoints: [], prohibitedUses: (row.prohibitedUses || 'unconfirmed').split('|').filter(Boolean),
        lifecycle: 'draft', provenance: { kind: 'csv-import', confirmedByOwner: false }
      };
      if (!dryRun) registerSystem(root, rec, actor);
      existing.add(row.id);
      results.imported.push({ row: i + 1, id: row.id });
    } catch (e) { results.errors.push({ row: i + 1, error: e.message }); }
  }
  return results;
}

function splitCsv(line) {
  const out = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if (c === ',' && !q) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

export function exportCsv(root) {
  requireWorkspace(root);
  const rows = ['id,name,owner,riskOwner,lifecycle,intendedUse'];
  for (const s of listSystems(root)) rows.push([s.id, s.name, s.owner, s.riskOwner, s.lifecycle, s.intendedUse].map(csvSafe).join(','));
  return rows.join('\n') + '\n';
}

export const TEMPLATES = {
  'saas-assistant': { name: 'Bought SaaS assistant', intendedUse: 'Staff use a vendor chat assistant. Owner must confirm data handling.', models: [{ provider: 'vendor', name: 'saas-assistant', version: 'unknown', deployment: 'saas' }] },
  'coding-assistant': { name: 'Bought coding assistant', intendedUse: 'Developers use a vendor coding assistant. Owner must confirm repository exposure.', models: [{ provider: 'vendor', name: 'coding-assistant', version: 'unknown', deployment: 'saas' }] },
  rag: { name: 'Document search (RAG)', intendedUse: 'Retrieve internal documents and draft answers for human review.', models: [{ provider: 'unknown', name: 'rag-model', version: 'unknown', deployment: 'hosted-api' }] },
  agent: { name: 'Internal agent', intendedUse: 'Agent proposes actions; a human approves side effects.', models: [{ provider: 'unknown', name: 'agent-model', version: 'unknown', deployment: 'hosted-api' }] },
  'vendor-model': { name: 'Vendor model API', intendedUse: 'Application calls a vendor model API.', models: [{ provider: 'vendor', name: 'vendor-model', version: 'unknown', deployment: 'hosted-api' }] }
};

export function initTemplate(kind) {
  const t = TEMPLATES[kind];
  if (!t) throw new Error(`Unknown template. Use: ${Object.keys(TEMPLATES).join(', ')}`);
  return {
    id: `TMPL-${kind.toUpperCase().replace(/[^A-Z0-9]/g, '')}`.slice(0, 80),
    ...t,
    owner: 'UNKNOWN', riskOwner: 'UNKNOWN',
    tools: [], dataSources: [], humanCheckpoints: [], prohibitedUses: ['Unconfirmed — owner must list prohibited uses'],
    lifecycle: 'draft',
    supplier: { trainsOnCustomerData: 'unknown', region: 'unknown', retention: 'unknown', contractReviewAt: null }
  };
}

export function portfolio(dirs) {
  const all = [];
  for (const dir of dirs) {
    try { all.push(...listSystems(dir).map((s) => ({ root: dir, id: s.id, name: s.name, owner: s.owner, lifecycle: s.lifecycle }))); }
    catch (e) { all.push({ root: dir, error: e.message }); }
  }
  return { schema: 'governsutra.portfolio.v1', systems: all };
}

export function importEval(root, systemId, file, actor = 'local-user') {
  requireWorkspace(root);
  getSystem(root, systemId);
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  const summary = {
    tool: doc.tool || doc.metadata?.tool || 'unknown-eval-tool',
    modelVersion: doc.model || doc.metadata?.model || 'unknown',
    date: doc.date || doc.metadata?.date || now(),
    passed: Number(doc.passed ?? doc.results?.passed ?? 0),
    failed: Number(doc.failed ?? doc.results?.failed ?? 0)
  };
  const dest = workspacePath(root, 'evidence', `eval-${systemId}.json`);
  writeJson(dest, { systemId, summary, importedAt: now(), actor, note: 'Imported evaluation results. GovernSutra did not run the tests and does not claim safety.' });
  return summary;
}

export function frameworkPacks() {
  return {
    lastChecked: '2026-12-20',
    disclaimer: 'Dates and mappings are information only. Not a legal verdict.',
    packs: [
      { id: 'eu-ai-act', source: 'EU Regulation 2024/1689 as amended by 2026/1744', notes: 'Annex III high-risk duties date listed as 2 December 2027 in the ClickUp review; confirm against the official journal.', reviewer: 'owner-unconfirmed' },
      { id: 'iso-42001', source: 'ISO/IEC 42001', notes: 'Informational mapping only.', reviewer: 'owner-unconfirmed' },
      { id: 'nist-ai-rmf', source: 'NIST AI RMF', notes: 'Informational mapping only.', reviewer: 'owner-unconfirmed' },
      { id: 'india-ai', source: 'India AI Governance Guidelines', notes: 'Informational mapping only.', reviewer: 'owner-unconfirmed' }
    ]
  };
}
