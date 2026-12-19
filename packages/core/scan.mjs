// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import fs from 'node:fs';
import path from 'node:path';
import { sha256, now, isInside, canonical } from './util.mjs';
import { validateSystem } from './model.mjs';
import { SCANNER_VERSION } from './version.mjs';

export const MAX_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_MANIFESTS = 200;

const providerPatterns = [
  [/^openai$/i, 'OpenAI API SDK'], [/^@anthropic-ai\/sdk$/i, 'Anthropic SDK'], [/^@google\/generative-ai$/i, 'Google Generative AI SDK'], [/^@google\/genai$/i, 'Google GenAI SDK'],
  [/^langchain/i, 'LangChain ecosystem'], [/^@langchain\//i, 'LangChain ecosystem'], [/^transformers$/i, 'Hugging Face Transformers'], [/^@huggingface\//i, 'Hugging Face client'], [/^ollama$/i, 'Ollama client'],
  [/^@modelcontextprotocol\/sdk$/i, 'MCP SDK'], [/^semantic-kernel/i, 'Semantic Kernel'], [/^litellm$/i, 'LiteLLM'], [/^ai$/i, 'Vercel AI SDK'], [/^@ai-sdk\//i, 'Vercel AI SDK'], [/^llamaindex$/i, 'LlamaIndex'], [/^@mistralai\//i, 'Mistral SDK']
];
const pyPackages = [['openai', 'OpenAI SDK'], ['anthropic', 'Anthropic SDK'], ['google-generativeai', 'Google Generative AI SDK'], ['google-genai', 'Google GenAI SDK'], ['langchain', 'LangChain ecosystem'], ['llama-index', 'LlamaIndex'], ['transformers', 'Hugging Face Transformers'], ['ollama', 'Ollama client'], ['mcp', 'MCP SDK'], ['litellm', 'LiteLLM'], ['mistralai', 'Mistral SDK']];
const providerLabel = (name) => providerPatterns.find(([re]) => re.test(name))?.[1] ?? null;

export function safeVersion(v) {
  const s = String(v ?? '').trim();
  return /^[A-Za-z0-9*^~<>=.|+_-]{1,80}$/.test(s) ? s : (s ? 'non-semver-or-url-redacted' : 'unknown');
}
function candidate(type, name, version, source, confidence, extra = {}) {
  return { type, name, version: safeVersion(version), source, confidence, ...extra };
}

// Reads one allowlisted file under size, symlink and containment limits. Returns {text, sha256} or null.
function readBounded(base, rel, notes, maxBytes = MAX_FILE_BYTES) {
  const p = path.join(base, rel);
  let st;
  try { st = fs.lstatSync(p); } catch { return null; }
  if (st.isSymbolicLink() || !st.isFile()) { notes.push(`${rel} skipped: not a regular non-symlink file`); return null; }
  if (!isInside(fs.realpathSync(base), fs.realpathSync(p))) { notes.push(`${rel} skipped: resolves outside repository root`); return null; }
  if (st.size > maxBytes) { notes.push(`${rel} skipped: exceeds ${maxBytes} byte limit`); return null; }
  const buf = fs.readFileSync(p);
  return { text: buf.toString('utf8'), sha256: sha256(buf) };
}

function lineOf(text, needle) {
  const i = text.indexOf(needle);
  return i < 0 ? undefined : text.slice(0, i).split('\n').length;
}

function stripBom(text) { return String(text || '').replace(/^\uFEFF/, ''); }
function parseJsonc(text) {
  const stripped = stripBom(text).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  return JSON.parse(stripped);
}

function scanPackageJson(file, found, notes, source = 'package.json') {
  try {
    const p = JSON.parse(stripBom(file.text));
    for (const section of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
      for (const [name, version] of Object.entries(p[section] || {})) {
        const label = providerLabel(name);
        if (label) found.push(candidate('sdk-dependency', label, version, source, 'high', { pointer: `/${section}/${name.replace(/~/g, '~0').replace(/\//g, '~1')}`, line: lineOf(file.text, `"${name}"`), sourceSha256: file.sha256, metadata: { packageName: name, declared: true } }));
      }
    }
  } catch { notes.push('package.json exists but could not be parsed'); }
}

// package-lock.json v1/v2/v3: resolved exact versions with a JSON pointer for each match.
export function parsePackageLock(file, found, notes) {
  try {
    const lock = JSON.parse(file.text);
    let n = 0;
    for (const [key, entry] of Object.entries(lock.packages || {})) {
      if (!key.includes('node_modules/')) continue;
      const name = key.slice(key.lastIndexOf('node_modules/') + 'node_modules/'.length);
      const label = providerLabel(name);
      if (label && entry && typeof entry === 'object') { n++; found.push(candidate('sdk-dependency-resolved', label, entry.version, 'package-lock.json', 'high', { pointer: `/packages/${key.replace(/~/g, '~0').replace(/\//g, '~1')}`, sourceSha256: file.sha256, metadata: { packageName: name, resolved: true } })); }
    }
    if (!n) {
      const walk = (deps, prefix) => { for (const [name, e] of Object.entries(deps || {})) { const label = providerLabel(name); if (label && e && typeof e === 'object') found.push(candidate('sdk-dependency-resolved', label, e.version, 'package-lock.json', 'high', { pointer: `${prefix}/${name.replace(/\//g, '~1')}`, sourceSha256: file.sha256, metadata: { packageName: name, resolved: true } })); if (e?.dependencies) walk(e.dependencies, `${prefix}/${name.replace(/\//g, '~1')}/dependencies`); } };
      walk(lock.dependencies, '/dependencies');
    }
  } catch { notes.push('package-lock.json exists but could not be parsed'); }
}

// poetry.lock and uv.lock use [[package]] blocks with name and version keys.
export function parseTomlLock(file, source, found) {
  const blocks = file.text.split(/^\[\[package\]\]\s*$/m).slice(1);
  for (const b of blocks) {
    const name = b.match(/^name\s*=\s*"([^"]{1,100})"/m)?.[1];
    const version = b.match(/^version\s*=\s*"([^"]{1,80})"/m)?.[1];
    const label = name && pyPackages.find(([p]) => p === name.toLowerCase())?.[1];
    if (label) found.push(candidate('python-dependency-resolved', label, version, source, 'high', { line: lineOf(file.text, `name = "${name}"`), sourceSha256: file.sha256, metadata: { packageName: name, resolved: true } }));
  }
}

function scanPython(file, source, found) {
  const lines = file.text.split(/\r?\n/);
  for (const [name, label] of pyPackages) {
    const idx = lines.findIndex((x) => new RegExp(`(?:^|["'\\s])${name.replace(/[-]/g, '[-_]')}(?:\\s|[=<>~!\\["'\\],]|$)`, 'i').test(x));
    if (idx < 0) continue;
    const m = lines[idx].match(/([=<>~!]{1,2})\s*([A-Za-z0-9.*+_-]+)/);
    found.push(candidate('python-dependency', label, m ? `${m[1]}${m[2]}` : 'declared', source, 'medium', { line: idx + 1, sourceSha256: file.sha256, metadata: { packageName: name } }));
  }
}

function scanMcp(file, source, found, notes) {
  try {
    const cfg = parseJsonc(file.text);
    const servers = cfg.mcpServers || cfg.servers || {};
    for (const [rawName, v] of Object.entries(servers)) {
      const name = /^[A-Za-z0-9._-]{1,80}$/.test(rawName) ? rawName : 'untrusted-server-name-redacted';
      const val = v && typeof v === 'object' ? v : {};
      found.push(candidate('mcp-server', name, 'unknown', source, 'high', {
        pointer: `/${cfg.mcpServers ? 'mcpServers' : 'servers'}/${rawName.replace(/~/g, '~0').replace(/\//g, '~1')}`, line: lineOf(file.text, JSON.stringify(rawName)), sourceSha256: file.sha256,
        metadata: { command: typeof val.command === 'string' ? path.basename(val.command) : 'unknown', transport: typeof val.url === 'string' ? 'remote-url-redacted' : 'stdio-or-unknown', environmentVariableNames: Object.keys(val.env || {}).filter((k) => /^[A-Za-z_][A-Za-z0-9_]{0,79}$/.test(k)) }
      }));
    }
  } catch { notes.push(`${source} exists but could not be parsed`); }
}

// CI workflow declarations: only the presence of AI-related action names is noted, never secrets or step bodies.
function scanWorkflows(base, found, notes) {
  const dir = path.join(base, '.github', 'workflows');
  let names = [];
  try { if (fs.lstatSync(dir).isDirectory() && !fs.lstatSync(dir).isSymbolicLink()) names = fs.readdirSync(dir).filter((f) => /\.ya?ml$/i.test(f)).slice(0, 50); } catch { return []; }
  const files = [];
  for (const n of names) {
    const rel = `.github/workflows/${n}`;
    const f = readBounded(base, rel, notes);
    if (!f) continue;
    files.push(rel);
    for (const m of f.text.matchAll(/^\s*-?\s*uses:\s*([A-Za-z0-9._\/-]{1,120})@/gm)) {
      if (/anthropics\/claude|openai|google-github-actions\/run-gemini|github\/copilot|codex|cursor/i.test(m[1])) found.push(candidate('ci-ai-action', m[1], 'unknown', rel, 'medium', { line: lineOf(f.text, m[0].trim()), sourceSha256: f.sha256, metadata: { note: 'CI step references an AI-related action; confirm purpose with the owner.' } }));
    }
  }
  return files;
}

const IGNORE_DIRS = new Set(['.git', 'node_modules', 'dist', 'build', 'vendor', '.governsutra', 'coverage', '__pycache__', '.venv', 'venv']);
const MODEL_EXT = new Set(['.gguf', '.ggml', '.safetensors', '.onnx', '.pkl', '.pickle', '.pt', '.pth', '.bin', '.h5']);
const SOURCE_EXT = new Set(['.py', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.go', '.java', '.cs', '.rs']);
const MAX_WALK_FILES = 4000;
const MAX_WALK_DEPTH = 12;

function walkRepo(base, notes) {
  const out = [];
  const skipped = [];
  const visit = (dir, depth, rel) => {
    if (out.length >= MAX_WALK_FILES || depth > MAX_WALK_DEPTH) return;
    let ents;
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { skipped.push(rel || '.'); return; }
    for (const ent of ents) {
      if (out.length >= MAX_WALK_FILES) break;
      const childRel = rel ? `${rel}/${ent.name}` : ent.name;
      if (ent.isSymbolicLink()) {
        skipped.push(`${childRel} (symlink)`);
        notes.push(`${childRel} skipped: not a regular non-symlink file`);
        continue;
      }
      if (ent.isDirectory()) {
        if (IGNORE_DIRS.has(ent.name)) { skipped.push(`${childRel}/ (ignored directory)`); continue; }
        visit(path.join(dir, ent.name), depth + 1, childRel);
      } else if (ent.isFile()) out.push(childRel.replace(/\\/g, '/'));
    }
  };
  visit(base, 0, '');
  if (out.length >= MAX_WALK_FILES) notes.push(`walk stopped at ${MAX_WALK_FILES} files`);
  return { files: out, skipped };
}

function scanLockText(file, source, found) {
  const names = ['openai', '@anthropic-ai/sdk', 'langchain', '@modelcontextprotocol/sdk', 'ollama'];
  for (const name of names) {
    if (file.text.includes(name)) {
      const label = providerLabel(name) || name;
      found.push(candidate('sdk-dependency-resolved', label, 'declared-in-lockfile', source, 'medium', { sourceSha256: file.sha256, metadata: { packageName: name } }));
    }
  }
}

function scanGoJavaDotnetRust(file, source, found) {
  const text = file.text;
  const hits = [
    [/(?:^|[^A-Za-z0-9.-])github\.com\/sashabaranov\/go-openai|(?:^|[^A-Za-z0-9.-])github\.com\/openai\/openai-go/i, 'OpenAI Go client'],
    [/(?:^|[^A-Za-z0-9.])com\.theokanning\.openai|(?:^|[^A-Za-z0-9.])com\.azure\.ai\.openai/i, 'OpenAI/Azure Java client'],
    [/(?:^|[^A-Za-z0-9.])Azure\.AI\.OpenAI|(?:^|[^A-Za-z0-9.])OpenAI(?:$|[^A-Za-z0-9.])/i, '.NET AI client'],
    [/(?:^|[^A-Za-z0-9-])async-openai|(?:^|[^A-Za-z0-9-])openai-api/i, 'OpenAI Rust client']
  ];
  for (const [re, label] of hits) if (re.test(text)) found.push(candidate('sdk-dependency', label, 'declared', source, 'medium', { sourceSha256: file.sha256 }));
}

function scanSourceImports(file, source, found) {
  const re = /\b(?:import|from|require)\s*\(?\s*['"](openai|anthropic|@anthropic-ai\/sdk|langchain|@google\/generative-ai|ollama)['"]/g;
  let m;
  while ((m = re.exec(file.text))) {
    found.push(candidate('source-import', m[1], 'imported', source, 'medium', { line: file.text.slice(0, m.index).split('\n').length, sourceSha256: file.sha256 }));
  }
}

function scanModelFile(base, rel, found, notes) {
  const ext = path.extname(rel).toLowerCase();
  if (!MODEL_EXT.has(ext)) return;
  const abs = path.join(base, rel);
  let st;
  try { st = fs.lstatSync(abs); } catch { return; }
  if (!st.isFile() || st.isSymbolicLink()) return;
  const executable = ext === '.pkl' || ext === '.pickle';
  let digest = 'skipped-oversize';
  if (st.size <= MAX_FILE_BYTES) {
    let fd;
    try {
      fd = fs.openSync(abs, 'r');
      const opened = fs.fstatSync(fd);
      if (!opened.isFile() || opened.size > MAX_FILE_BYTES) return;
      digest = sha256(fs.readFileSync(fd));
    } catch { return; }
    finally { if (fd !== undefined) fs.closeSync(fd); }
  }
  found.push(candidate('local-model-file', path.basename(rel), String(st.size), rel, 'high', {
    metadata: { format: ext.slice(1), sizeBytes: st.size, sha256: digest, executesOnLoad: executable, note: executable ? 'Pickle formats can execute code when loaded. GovernSutra never loads model files.' : 'Model file observed; not loaded.' }
  }));
}

export function scanRepository(repoRoot) {
  const base = path.resolve(repoRoot);
  if (!fs.existsSync(base) || !fs.statSync(base).isDirectory()) throw new Error('Repository root must be an existing directory');
  const found = [], notes = [], files = [], digests = {};
  const take = (rel, fn) => { const f = readBounded(base, rel, notes); if (f) { files.push(rel); digests[rel] = f.sha256; fn(f, rel); } };
  const walked = walkRepo(base, notes);
  const seen = new Set();
  for (const rel of walked.files) {
    const baseName = path.basename(rel);
    const ext = path.extname(rel).toLowerCase();
    if (baseName === 'package.json') take(rel, (f) => scanPackageJson(f, found, notes, rel));
    else if (baseName === 'package-lock.json') take(rel, (f) => parsePackageLock(f, found, notes));
    else if (['requirements.txt', 'requirements-dev.txt', 'pyproject.toml'].includes(baseName)) take(rel, (f) => scanPython(f, rel, found));
    else if (['poetry.lock', 'uv.lock'].includes(baseName)) take(rel, (f) => parseTomlLock(f, rel, found));
    else if (['pnpm-lock.yaml', 'yarn.lock'].includes(baseName)) take(rel, (f) => scanLockText(f, rel, found));
    else if (['go.mod', 'pom.xml', 'Cargo.toml'].includes(baseName) || baseName.endsWith('.csproj')) take(rel, (f) => scanGoJavaDotnetRust(f, rel, found));
    else if (['mcp.json', '.mcp.json'].includes(baseName) || rel.endsWith('.cursor/mcp.json') || rel.endsWith('.vscode/mcp.json') || rel.endsWith('.claude/mcp.json')) take(rel, (f) => scanMcp(f, rel, found, notes));
    else if (SOURCE_EXT.has(ext)) take(rel, (f) => scanSourceImports(f, rel, found));
    scanModelFile(base, rel, found, notes);
    seen.add(rel);
  }
  for (const f of scanWorkflows(base, found, notes)) files.push(f);
  const manifests = loadManifests(base);
  for (const m of manifests.manifests) { files.push(m.path); digests[m.path] = m.sha256; }
  notes.push(...manifests.notes);
  for (const file of ['.env', '.env.local', '.env.production', '.env.example']) if (fs.existsSync(path.join(base, file))) notes.push(`${file} exists; its contents were deliberately not read`);
  const notScanned = [...walked.skipped.slice(0, 40), 'binary files other than listed model formats', 'git history (unless secrets --history)', '.env values'];
  return {
    schemaVersion: '1.2.0', scanner: SCANNER_VERSION, scannedAt: now(), rootLabel: path.basename(base), scope: 'walked repository with ignore rules; allowlisted manifests, lockfiles, MCP configs, source imports and local model files',
    candidates: found, sourceFiles: files, sourceDigests: digests, manifests: manifests.manifests, notes, notScanned,
    limitations: ['Best-effort candidate discovery, not a complete AI inventory.', 'Does not inspect runtime traffic, model registries or cloud accounts.', 'Does not read .env values, credentials, prompts or customer records.', 'Manifest symlinks and files larger than 2 MiB are skipped.', 'Candidates are observed facts only; owner confirmation is required before a candidate becomes an authoritative system record.', 'Local model files are hashed when small enough; they are never loaded or executed.']
  };
}

// Owner-authored manifests: governance/ai-systems/*.json. A manifest may carry integrity.sha256 =
// SHA-256 of the canonical JSON body without the integrity field. That detects edits; it is NOT a signature.
export function loadManifests(repoRoot) {
  const base = path.resolve(repoRoot);
  const dir = path.join(base, 'governance', 'ai-systems');
  const notes = [], manifests = [];
  let names;
  try {
    const st = fs.lstatSync(dir);
    if (st.isSymbolicLink() || !st.isDirectory()) { notes.push('governance/ai-systems skipped: not a regular directory'); return { manifests, notes }; }
    names = fs.readdirSync(dir).filter((f) => /\.json$/i.test(f)).sort();
  } catch { return { manifests, notes }; }
  if (names.length > MAX_MANIFESTS) { notes.push(`governance/ai-systems has ${names.length} files; only the first ${MAX_MANIFESTS} were read`); names = names.slice(0, MAX_MANIFESTS); }
  for (const n of names) {
    const rel = `governance/ai-systems/${n}`;
    const f = readBounded(base, rel, notes);
    if (!f) { manifests.push({ path: rel, sha256: null, status: 'skipped', errors: ['unreadable, oversized, symlink or outside root'], system: null }); continue; }
    let doc;
    try { doc = JSON.parse(f.text); } catch { manifests.push({ path: rel, sha256: f.sha256, status: 'invalid-json', errors: ['not valid JSON'], system: null }); continue; }
    const { integrity, ...body } = doc && typeof doc === 'object' ? doc : {};
    let digest = 'no-digest';
    if (integrity?.sha256) digest = integrity.sha256 === sha256(Buffer.from(canonical(body))) ? 'digest-verified' : 'digest-mismatch';
    const errors = validateSystem(body);
    manifests.push({ path: rel, sha256: f.sha256, status: errors.length ? 'invalid' : digest === 'digest-mismatch' ? 'digest-mismatch' : 'valid', digest, errors, system: errors.length || digest === 'digest-mismatch' ? null : body });
  }
  return { manifests, notes };
}

export function manifestDigest(system) {
  const { integrity: _i, ...body } = system;
  return sha256(Buffer.from(canonical(body)));
}
