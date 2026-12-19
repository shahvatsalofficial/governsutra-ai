#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  ensureWorkspace, registerSystem, listSystems, assessSystem, scanRepository, verifyAudit, readAudit, addEvidence, verifyEvidence,
  writeReport, importManifests, diffAny, verifySeal, VERSION, updateSystem, retireSystem, addControl, linkEvidence, verifyControl,
  requestException, approveException, revokeException, recordReview, doctor, backupWorkspace, restoreWorkspace, migrateWorkspace,
  requireWorkspace, workspaceExists
} from '../core/index.mjs';
import { installHost, uninstallHost, listHosts } from '../core/install.mjs';
import { runAudit } from '../core/audit.mjs';
import { formats, renderMarkdown, renderHtml } from '../reporting/index.mjs';
import { createGovernanceServer } from '../server/index.mjs';
import { createUiServer } from '../ui/index.mjs';
import { startMcpStdio } from '../mcp/index.mjs';
import { updateIntel, intelStatus } from '../core/intel.mjs';
import {
  scanSecrets, intelScan, stackInventory, scanDataStores, scanIac, scanMcpSecurity, scanCi, importSarif, exportSarif, exportBom, importBom,
  checkProject, discoverDraft, affected, calendar, exportIcs, statusSummary, explainRule, recordIncident, drill, evidencePack,
  importCsv, exportCsv, initTemplate, portfolio, importEval, frameworkPacks
} from '../core/features.mjs';

const BOOLEAN = new Set(['force', 'quiet', 'dry-run', 'help', 'version', 'repair', 'history', 'ics']);
const ALLOWED = new Set([
  'root', 'actor', 'force', 'quiet', 'dry-run', 'help', 'version', 'format', 'out', 'id', 'input', 'repo', 'file', 'kind',
  'expires', 'verifier', 'a', 'b', 'host', 'target', 'port', 'report', 'from', 'repair', 'url', 'package', 'model', 'cve',
  'days', 'template', 'history', 'baseline', 'as-of', 'approver', 'control', 'evidence', 'patch', 'reason', 'dirs', 'ics',
  'exception', 'scope', 'rationale', 'rule'
]);

const HELP = `GovernSutra AI ${VERSION}  (created by Vatsal Shah, Apache-2.0)
Know the system. Trace the evidence. Keep humans accountable.
Local-first. No API keys. Core commands stay offline. Not legal advice and never a compliance determination.

Workspace (.governsutra/ under --root, default current directory):
  init                                          create workspace, policies and empty audit chain
  register --input FILE [--dry-run]             register an AI system record (JSON)
  update --id ID --input FILE [--dry-run]       update a registered system
  retire --id ID [--dry-run]                    mark a system retired
  import-manifests --repo DIR                   register governance/ai-systems/*.json from a repository
  list                                          list registered systems (workspace must exist)
  assess --id ID [--format json|md|html]        evaluate GOV-001..GOV-010; exit 2 if any rule fails
  report --id ID [--out DIR] [--force]          write {id}-assessment.json, .md and .html
  evidence add --id ID --file FILE [--kind K] [--expires ISO] [--verifier NAME]
  evidence verify [--id ID]
  control add --id ID --input FILE
  control link --id ID --control CID --evidence EID
  control verify --id ID --control CID --verifier NAME
  exception request|approve|revoke --id ID ...
  review --id ID --input FILE
  scan [--repo DIR] [--out FILE]
  diff --a FILE --b FILE [--format json|md|html]
  audit verify                                  verify the hash-chained audit log
  self-test [--out DIR] [--force] [--quiet]     GovernSutra self-assurance report (alias: audit)
  check [--repo DIR] [--baseline FILE]          project governance check; exit 2 on FAIL
  verify --report FILE
  doctor [--repair]
  backup --out DIR
  restore --from DIR
  migrate [--dry-run]
  status
  explain --id GOV-00N

Discovery and intelligence (offline unless intel update):
  discover [--repo DIR] [--draft]
  secrets [--repo DIR] [--history]
  intel status | intel scan [--repo DIR] | intel update --url HTTPS
  stack [--repo DIR]
  datastores [--repo DIR]
  iac [--repo DIR]
  mcp-scan [--repo DIR]
  ci-scan [--repo DIR]
  import-sarif --file FILE
  export-sarif --file FILE [--out FILE]
  bom [--format cyclonedx|spdx] [--out FILE]
  import-bom --file FILE
  affected [--package NAME] [--model NAME] [--cve ID]
  calendar [--days 90] [--ics]
  incident --input FILE
  drill
  pack --out DIR [--as-of ISO]
  csv import --file FILE [--dry-run] | csv export [--out FILE]
  template --template NAME
  portfolio --dirs DIR,DIR
  import-eval --id ID --file FILE
  frameworks
  ui [--port 4318]
  mcp                                          read-only MCP stdio server

Integration:
  install-ide --host HOST --target DIR [--force] [--dry-run]    hosts: ${listHosts().join(', ')}
  uninstall-ide --host HOST --target DIR [--dry-run]
  serve [--port 4317]                           read-only loopback API (set GOVSUTRA_TOKEN, 24+ chars)
  version | help

Global: --root DIR  --actor NAME
Unknown flags are rejected.`;

export function parse(args) {
  const o = { _: [] };
  for (let i = 0; i < args.length; i++) {
    const x = args[i];
    if (!x.startsWith('--')) { o._.push(x); continue; }
    const k = x.slice(2);
    if (!k) throw new Error(`Invalid argument: ${x}`);
    if (!ALLOWED.has(k)) throw new Error(`Unknown option: ${x}`);
    if (Object.hasOwn(o, k)) throw new Error(`Duplicate option: ${x}`);
    if (BOOLEAN.has(k)) { o[k] = true; continue; }
    if (args[i + 1] === undefined || args[i + 1].startsWith('--')) throw new Error(`Missing value for ${x}`);
    o[k] = args[++i];
  }
  return o;
}

const out = (v) => console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 2));
function emit(report, o) {
  const fmt = o.format ?? 'json';
  if (!['json', 'md', 'html'].includes(fmt)) throw new Error('--format must be json, md or html');
  out(fmt === 'md' ? renderMarkdown(report) : fmt === 'html' ? renderHtml(report) : report);
}
function readJson(file, label) {
  let t;
  try { t = fs.readFileSync(path.resolve(file), 'utf8'); } catch { throw new Error(`Cannot read ${label}: ${file}`); }
  try { return JSON.parse(t); } catch { throw new Error(`${label} is not valid JSON: ${file}`); }
}
const need = (o, k) => { if (!o[k]) throw new Error(`--${k} is required`); return o[k]; };

function failIf(cond) { if (cond) process.exitCode = 2; }

export async function main(argv) {
  const args = [...argv];
  const first = args[0] && !args[0].startsWith('--') ? args.shift() : null;
  const o = parse(args);
  const cmd = first ?? (o.version ? 'version' : 'help');
  const root = path.resolve(o.root || '.');
  const actor = o.actor || 'local-user';
  const dry = o['dry-run'] === true;
  switch (cmd) {
    case 'help': out(HELP); break;
    case 'version': {
      const color = !process.env.NO_COLOR && process.stdout.isTTY;
      const name = color ? '\u001b[35mGovernSutra AI\u001b[0m' : 'GovernSutra AI';
      out(`${name}\n${VERSION}`);
      break;
    }
    case 'init': out(ensureWorkspace(root)); break;
    case 'register': out(registerSystem(root, readJson(need(o, 'input'), 'input'), actor, { dryRun: dry })); break;
    case 'update': out(updateSystem(root, need(o, 'id'), readJson(need(o, 'input'), 'input'), actor, { dryRun: dry })); break;
    case 'retire': out(retireSystem(root, need(o, 'id'), actor, { dryRun: dry })); break;
    case 'import-manifests': out(importManifests(root, path.resolve(need(o, 'repo')), actor)); break;
    case 'list': out(listSystems(root)); break;
    case 'assess': {
      const a = assessSystem(root, need(o, 'id'));
      emit(a, o);
      failIf(a.rules.some((r) => r.status === 'fail'));
      break;
    }
    case 'report': out(writeReport(root, need(o, 'id'), o.out, { force: o.force === true })); break;
    case 'evidence': {
      const sub = o._.shift();
      if (sub === 'add') out(addEvidence(root, { systemId: need(o, 'id'), file: need(o, 'file'), kind: o.kind || 'general', actor, expiresAt: o.expires, verifier: o.verifier }));
      else if (sub === 'verify') { const r = verifyEvidence(root, o.id); out(r); failIf(r.some((x) => x.state !== 'ok')); }
      else throw new Error('Use: evidence add | evidence verify');
      break;
    }
    case 'control': {
      const sub = o._.shift();
      if (sub === 'add') out(addControl(root, need(o, 'id'), readJson(need(o, 'input'), 'input'), actor, { dryRun: dry }));
      else if (sub === 'link') out(linkEvidence(root, need(o, 'id'), need(o, 'control'), need(o, 'evidence'), actor, { dryRun: dry }));
      else if (sub === 'verify') out(verifyControl(root, need(o, 'id'), need(o, 'control'), need(o, 'verifier'), actor, { dryRun: dry }));
      else throw new Error('Use: control add | control link | control verify');
      break;
    }
    case 'exception': {
      const sub = o._.shift();
      if (sub === 'request') out(requestException(root, need(o, 'id'), readJson(need(o, 'input'), 'input'), actor, { dryRun: dry }));
      else if (sub === 'approve') out(approveException(root, need(o, 'id'), need(o, 'exception'), { name: need(o, 'approver'), type: 'human' }, actor, { dryRun: dry }));
      else if (sub === 'revoke') out(revokeException(root, need(o, 'id'), need(o, 'exception'), actor, { dryRun: dry }));
      else throw new Error('Use: exception request | exception approve | exception revoke');
      break;
    }
    case 'review': out(recordReview(root, need(o, 'id'), readJson(need(o, 'input'), 'input'), actor, { dryRun: dry })); break;
    case 'scan': {
      const result = scanRepository(path.resolve(o.repo || root));
      if (o.out) {
        const dest = path.resolve(o.out);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, JSON.stringify(result, null, 2) + '\n');
        out({ saved: dest, candidates: result.candidates.length, manifests: result.manifests.length, notes: result.notes, notScanned: result.notScanned });
      } else if (workspaceExists(root)) {
        const dest = path.join(root, '.governsutra', 'scans', 'latest.json');
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, JSON.stringify(result, null, 2) + '\n');
        out({ saved: dest, candidates: result.candidates.length, manifests: result.manifests.length, notes: result.notes, notScanned: result.notScanned });
      } else {
        out({ saved: null, candidates: result.candidates.length, manifests: result.manifests.length, notes: result.notes, notScanned: result.notScanned, result });
      }
      break;
    }
    case 'diff': emit(diffAny(readJson(need(o, 'a'), '--a'), readJson(need(o, 'b'), '--b')), o); break;
    case 'audit':
    case 'self-test': {
      if (cmd === 'audit' && o._[0] === 'verify') { const v = verifyAudit(root); out(v); failIf(!v.valid); break; }
      const report = await runAudit();
      if (o.out) {
        const dir = path.resolve(o.out);
        fs.mkdirSync(dir, { recursive: true });
        const f = formats(report);
        const files = { 'audit-report.json': f.json, 'audit-report.md': f.md, 'audit-report.html': f.html };
        for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), body, { flag: o.force ? 'w' : 'wx' });
        if (!o.quiet) out({ verdict: report.verdict, passed: report.assurance.passed, failed: report.assurance.failed, skipped: report.assurance.skipped, directory: dir, files: Object.keys(files) });
      } else emit(report, o);
      failIf(report.verdict === 'ASSURANCE_CHECKS_FAILED');
      break;
    }
    case 'check': {
      const r = checkProject(root, { repo: o.repo ? path.resolve(o.repo) : root, baseline: o.baseline });
      out(r);
      failIf(r.decision === 'FAIL');
      break;
    }
    case 'verify': {
      const r = readJson(need(o, 'report'), '--report');
      const ok = verifySeal(r);
      out({ sealValid: ok, note: 'A seal detects change; it is not a signature.' });
      failIf(!ok);
      break;
    }
    case 'install-ide': out(installHost({ host: need(o, 'host'), target: need(o, 'target'), force: o.force === true, dryRun: dry })); break;
    case 'uninstall-ide': out(uninstallHost({ host: need(o, 'host'), target: need(o, 'target'), dryRun: dry })); break;
    case 'serve': {
      const token = process.env.GOVSUTRA_TOKEN;
      if (!token || token.length < 24) throw new Error('Set GOVSUTRA_TOKEN (environment variable) to a random token of at least 24 characters');
      requireWorkspace(root);
      const port = Number(o.port || process.env.PORT || 4317);
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('--port must be 1-65535');
      createGovernanceServer({ root, token }).listen(port, '127.0.0.1', () => console.log(`GovernSutra read-only API listening on http://127.0.0.1:${port}`));
      break;
    }
    case 'ui': {
      requireWorkspace(root);
      const port = Number(o.port || 4318);
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('--port must be 1-65535');
      createUiServer({ root }).listen(port, '127.0.0.1', () => console.log(`GovernSutra offline dashboard on http://127.0.0.1:${port}`));
      break;
    }
    case 'mcp': startMcpStdio(root); break;
    case 'doctor': {
      const d = doctor(root, { repair: o.repair === true });
      out(d);
      if (!d.ok) process.exitCode = 1;
      break;
    }
    case 'backup': out(backupWorkspace(root, need(o, 'out'))); break;
    case 'restore': out(restoreWorkspace(root, need(o, 'from'))); break;
    case 'migrate': out(migrateWorkspace(root, { dryRun: dry })); break;
    case 'status': out(statusSummary(root)); break;
    case 'explain': out(explainRule(need(o, 'id'))); break;
    case 'discover': out(discoverDraft(root, o.repo ? path.resolve(o.repo) : root)); break;
    case 'secrets': out(scanSecrets(path.resolve(o.repo || root), { history: o.history === true })); break;
    case 'intel': {
      const sub = o._.shift() || 'status';
      if (sub === 'status') out(intelStatus(workspaceExists(root) ? root : null));
      else if (sub === 'scan') out(intelScan(workspaceExists(root) ? root : null, o.repo ? path.resolve(o.repo) : root));
      else if (sub === 'update') out(await updateIntel(root, { url: need(o, 'url'), dryRun: dry }));
      else throw new Error('Use: intel status | intel scan | intel update --url HTTPS');
      break;
    }
    case 'stack': out(stackInventory(path.resolve(o.repo || root))); break;
    case 'datastores': out(scanDataStores(path.resolve(o.repo || root))); break;
    case 'iac': out(scanIac(path.resolve(o.repo || root))); break;
    case 'mcp-scan': out(scanMcpSecurity(path.resolve(o.repo || root))); break;
    case 'ci-scan': out(scanCi(path.resolve(o.repo || root))); break;
    case 'import-sarif': out(importSarif(need(o, 'file'))); break;
    case 'export-sarif': {
      const findings = readJson(need(o, 'file'), '--file');
      const sarif = exportSarif(Array.isArray(findings) ? findings : findings.findings || findings.rules || []);
      if (o.out) fs.writeFileSync(path.resolve(o.out), JSON.stringify(sarif, null, 2) + '\n');
      else out(sarif);
      break;
    }
    case 'bom': {
      const bom = exportBom(root, { format: o.format === 'spdx' ? 'spdx' : 'cyclonedx' });
      if (o.out) fs.writeFileSync(path.resolve(o.out), JSON.stringify(bom, null, 2) + '\n');
      else out(bom);
      break;
    }
    case 'import-bom': out(importBom(root, need(o, 'file'), actor)); break;
    case 'affected': out(affected(root, { pkg: o.package, model: o.model, cve: o.cve })); break;
    case 'calendar': {
      const cal = calendar(root, { days: Number(o.days || 90) });
      if (o.ics) out(exportIcs(cal)); else out(cal);
      break;
    }
    case 'incident': out(recordIncident(root, readJson(need(o, 'input'), 'input'), actor)); break;
    case 'drill': out(drill(root)); break;
    case 'pack': out(evidencePack(root, need(o, 'out'), { asOf: o['as-of'] })); break;
    case 'csv': {
      const sub = o._.shift();
      if (sub === 'import') out(importCsv(root, need(o, 'file'), { dryRun: dry, actor }));
      else if (sub === 'export') { const csv = exportCsv(root); if (o.out) fs.writeFileSync(path.resolve(o.out), csv); else out(csv); }
      else throw new Error('Use: csv import | csv export');
      break;
    }
    case 'template': out(initTemplate(need(o, 'template'))); break;
    case 'portfolio': out(portfolio(String(need(o, 'dirs')).split(',').map((d) => path.resolve(d.trim())).filter(Boolean))); break;
    case 'import-eval': out(importEval(root, need(o, 'id'), need(o, 'file'), actor)); break;
    case 'frameworks': out(frameworkPacks()); break;
    default: throw new Error(`Unknown command: ${cmd}. Run: governsutra help`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  main(process.argv.slice(2)).catch((e) => { console.error(`GovernSutra: ${e.message}`); process.exitCode = 1; });
}
