// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHARED = ['agents', 'skills', 'rules', 'workflows', 'schemas'];
const MARK_START = '<!-- GOVERNSUTRA:START -->';
const MARK_END = '<!-- GOVERNSUTRA:END -->';

export function listHosts() {
  const dir = path.join(PKG_ROOT, 'adapters', 'ide');
  return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
}

function walk(from, to, plan) {
  for (const ent of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, ent.name), b = path.join(to, ent.name);
    if (ent.isSymbolicLink()) continue;
    if (ent.isDirectory()) walk(a, b, plan); else plan.push([a, b]);
  }
}

function mergeMarked(existing, incoming) {
  const block = `${MARK_START}\n${incoming.trim()}\n${MARK_END}\n`;
  if (!existing) return block;
  if (existing.includes(MARK_START) && existing.includes(MARK_END)) {
    return existing.replace(new RegExp(`${MARK_START}[\\s\\S]*?${MARK_END}\\n?`), block);
  }
  return `${existing.replace(/\s*$/, '')}\n\n${block}`;
}

const HOST_SKILL_DIRS = {
  claude: ['.claude/skills', '.claude/agents'],
  cursor: ['.cursor/skills'],
  codex: ['.agents/skills'],
  gemini: ['.gemini/skills'],
  copilot: ['.github/skills'],
  windsurf: ['.windsurf/skills'],
  cline: ['.cline/skills'],
  continue: ['.continue/skills'],
  roo: ['.roo/skills']
};

export function installHost({ host, target, force = false, dryRun = false }) {
  if (!/^[a-z0-9-]{1,30}$/.test(String(host || ''))) throw new Error('Unsupported host adapter. See docs/IDE_COMPATIBILITY.md');
  const src = path.join(PKG_ROOT, 'adapters', 'ide', host);
  if (!fs.existsSync(src) || !fs.statSync(src).isDirectory()) throw new Error('Unsupported host adapter. See docs/IDE_COMPATIBILITY.md');
  const dest = path.resolve(target);
  const plan = [];
  walk(src, dest, plan);
  const portable = path.join(dest, 'governsutra');
  for (const name of SHARED) walk(path.join(PKG_ROOT, name), path.join(portable, name), plan);
  plan.push([path.join(PKG_ROOT, 'AGENTS.md'), path.join(portable, 'AGENTS.md')]);

  const skillSrc = path.join(PKG_ROOT, 'skills');
  const agentSrc = path.join(PKG_ROOT, 'agents');
  for (const rel of HOST_SKILL_DIRS[host] || []) {
    const from = rel.endsWith('agents') ? agentSrc : skillSrc;
    if (fs.existsSync(from)) walk(from, path.join(dest, rel), plan);
  }

  const instructionFiles = plan.filter(([, b]) => {
    const rel = path.relative(dest, b).split(path.sep).join('/');
    if (rel.startsWith('governsutra/')) return false;
    return /(?:^|\/)(?:CLAUDE|AGENTS|GEMINI)\.md$|\.mdc$|copilot-instructions\.md$/.test(rel);
  });
  const copies = plan.filter((pair) => !instructionFiles.includes(pair));
  const conflicts = copies.filter(([, b]) => fs.existsSync(b)).map(([, b]) => b);
  if (conflicts.length && !force) throw new Error(`Refusing to overwrite ${conflicts[0]}${conflicts.length > 1 ? ` (+${conflicts.length - 1} more)` : ''}; pass --force after review`);

  if (!dryRun) {
    for (const [a, b] of copies) {
      if (fs.existsSync(b) && force) fs.copyFileSync(b, `${b}.governsutra.bak`);
      fs.mkdirSync(path.dirname(b), { recursive: true });
      fs.copyFileSync(a, b);
    }
    for (const [a, b] of instructionFiles) {
      const incoming = fs.readFileSync(a, 'utf8');
      let existing = '';
      try { existing = fs.readFileSync(b, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      if (existing && !existing.includes(MARK_START) && !force) {
        // keep user file; append marked block
      }
      if (existing) fs.writeFileSync(`${b}.governsutra.bak`, existing);
      fs.mkdirSync(path.dirname(b), { recursive: true });
      fs.writeFileSync(b, mergeMarked(existing, incoming));
    }
  }
  return { host, target: dest, portableAssets: portable, files: plan.length, overwrites: conflicts.length > 0 && force, dryRun, mergedInstructionFiles: instructionFiles.map(([, b]) => b), note: 'User instruction files are merged inside marked blocks and backed up. Skills and agents are copied to the host load path. Native runtime pickup still depends on the host.' };
}

export function uninstallHost({ host, target, dryRun = false }) {
  if (!/^[a-z0-9-]{1,30}$/.test(String(host || ''))) throw new Error('Unsupported host adapter. See docs/IDE_COMPATIBILITY.md');
  const dest = path.resolve(target);
  const removed = [];
  const restore = [];
  const portable = path.join(dest, 'governsutra');
  if (fs.existsSync(portable)) removed.push(portable);
  for (const rel of HOST_SKILL_DIRS[host] || []) {
    const p = path.join(dest, rel);
    if (fs.existsSync(p)) removed.push(p);
  }
  const instructionCandidates = ['CLAUDE.md', 'AGENTS.md', 'GEMINI.md', '.github/copilot-instructions.md', '.cursor/rules/governsutra.mdc'];
  for (const rel of instructionCandidates) {
    const p = path.join(dest, rel);
    if (!fs.existsSync(p)) continue;
    const text = fs.readFileSync(p, 'utf8');
    if (text.includes(MARK_START)) restore.push(p);
  }
  if (!dryRun) {
    for (const p of removed) fs.rmSync(p, { recursive: true, force: true });
    for (const p of restore) {
      const bak = `${p}.governsutra.bak`;
      if (fs.existsSync(bak)) fs.copyFileSync(bak, p);
      else {
        const text = fs.readFileSync(p, 'utf8').replace(new RegExp(`\\n*${MARK_START}[\\s\\S]*?${MARK_END}\\n?`), '\n');
        fs.writeFileSync(p, text);
      }
    }
  }
  return { host, target: dest, removed, restored: restore, dryRun };
}
