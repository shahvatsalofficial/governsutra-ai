# GovernSutra AI — local-first AI governance CLI

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/logo-horizontal-dark.svg">
    <img src="assets/brand/logo-horizontal-light.svg" alt="GovernSutra AI" width="360">
  </picture>
</p>
<p align="center"><a href="https://shahvatsalofficial.github.io/governsutra-ai/brand.html">Brand kit</a></p>

**Know the system. Trace the evidence. Keep humans accountable.**

[![CI](https://github.com/shahvatsalofficial/governsutra-ai/actions/workflows/ci.yml/badge.svg)](https://github.com/shahvatsalofficial/governsutra-ai/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/governsutra-ai)](https://www.npmjs.com/package/governsutra-ai)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
![Dependencies: 0](https://img.shields.io/badge/runtime%20dependencies-0-brightgreen)
![Node >=22](https://img.shields.io/badge/node-%3E%3D22-informational)
[![OpenSSF Scorecard](https://api.securityscorecards.dev/projects/github.com/shahvatsalofficial/governsutra-ai/badge)](https://scorecard.dev/viewer/?uri=github.com/shahvatsalofficial/governsutra-ai)
[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/18437/badge)](https://www.bestpractices.dev/projects/18437)

GovernSutra AI is an open-source, **local-first AI system governance CLI** for policy checks for AI use. It is for AI product owners, platform maintainers, security reviewers and internal auditors who need an inspectable register of AI systems and audit reports in Markdown, HTML and JSON.

It keeps an inspectable register of your AI systems (intended use, owners, models, tools, MCP servers, data sources, human checkpoints, controls), links each record to real repository artifacts, evaluates ten transparent governance rules, and produces **audit reports in Markdown, HTML and JSON**. No API key, no cloud, no telemetry, zero runtime dependencies. The core path is offline.

## Table of contents

- [Who it is for](#who-it-is-for)
- [Quick start](#quick-start)
- [What you get](#what-you-get)
- [Compare](#compare)
- [Benchmarks](#benchmarks)
- [FAQ](#faq)
- [JSON contract](#json-contract)
- [How this repo protects itself](#how-this-repo-protects-itself)
- [Documentation](#documentation)

<p align="center"><img src="docs/brand/png/social-card.png" alt="GovernSutra AI social card" width="600"></p>

Documentation: **<https://shahvatsalofficial.github.io/governsutra-ai/>** · [sitemap.xml](https://shahvatsalofficial.github.io/governsutra-ai/sitemap.xml) · Full docs set: [`documents/`](documents/README.md) · Proof: [`docs/proof/`](docs/proof/README.md) · Created by [Vatsal Shah](https://github.com/shahvatsalofficial)

> **What this is not.** GovernSutra is an engineering review aid. It gives no legal advice, assigns no regulatory category (for example under the EU AI Act), certifies nothing (ISO/IEC 42001, NIST AI RMF and others are *not* "met" by running it), and cannot prove an AI system is safe. Missing or stale evidence is reported as **UNKNOWN**, never as a pass. A named human owner makes every decision. See [Legal and trust](docs/LEGAL_AND_TRUST.md).

Install in one line: `npx governsutra-ai doctor`

## Who it is for

AI product owners, ML platform maintainers, security and privacy teams, risk owners, engineering leads and internal auditors who need to answer: *which AI systems do we have, who owns them, what models, tools and data do they use, what evidence supports our claims, and what changed since the last review?*

## Quick start

```bash
npx governsutra-ai doctor
npx governsutra-ai self-test --out ./governsutra-audit      # self-check report: .json .md .html
```

```bash
npm install -g governsutra-ai                           # optional; installs `governsutra` and `governsutra-ai`
governsutra init
governsutra register --input my-system.json
governsutra assess --id MY-SYSTEM-1 --format md
governsutra report --id MY-SYSTEM-1 --out ./reports/my-system-1
```

From a clone: `npm ci --ignore-scripts --no-audit --no-fund`, `npm run lint`, `npm test`, `npm run doctor`, `npm run demo`, `npm run audit`.

## What you get

| Capability | Command | Output |
|---|---|---|
| AI system register with owner, risk owner, intended and prohibited use | `register`, `list` | `.governsutra/registry.json` |
| Ten rules GOV-001..GOV-010, each `pass`, `fail`, `unknown`, `not-applicable` or `exception-approved` with a reason | `assess` | JSON, Markdown, HTML |
| Transparent six-factor risk indicator with sensitivity view | `assess` | score, band, per-factor "if 1 / if 5" |
| Safe repository discovery: `package.json`, `package-lock.json`, `requirements.txt`, `pyproject.toml`, `poetry.lock`, `uv.lock`, MCP configs, CI workflows, `governance/ai-systems/*.json` | `scan`, `import-manifests` | candidates with JSON pointer, line and file digest |
| Change diff for model, tool, data, prompt, owner and intended-use changes, with re-review triggers | `diff` | JSON, Markdown, HTML |
| Evidence references (SHA-256, expiry, named verifier) with drift detection | `evidence add`, `evidence verify` | `.governsutra/evidence/index.json` |
| Hash-chained audit log | `audit verify` | chain status and head hash |
| Self-test report: hostile-input checks, sealed with SHA-256 | `self-test --out DIR` (alias `audit`) | `audit-report.json`, `.md`, `.html` |
| Project governance check against the register and repository | `check` | pass/fail JSON; exit 2 on FAIL |
| Offline secret scan (values never stored) | `secrets` | findings with fingerprints only |
| Read-only MCP server and offline dashboard | `mcp`, `ui` | stdio tools; loopback HTML |
| 20 agent role definitions, 26 portable `SKILL.md` skills, 8 workflows, 9 IDE adapters | `install-ide` | project-local files |
| Read-only loopback API with bearer token | `serve` | JSON over `127.0.0.1` |

## Sample output

Real files, produced by this repository's code:

- Assessment report: [`examples/reports/demo/AI-SYS-001-assessment.md`](examples/reports/demo/AI-SYS-001-assessment.md) · [`.html`](examples/reports/demo/AI-SYS-001-assessment.html)
- Self-test report: [`examples/audit/audit-report.md`](examples/audit/audit-report.md) · [`.html`](examples/audit/audit-report.html)
- Raw TAP test log, fuzz results and CLI transcripts: [`docs/proof/`](docs/proof/README.md)

A system record is plain JSON ([`fixtures/sample-system.json`](fixtures/sample-system.json), [schema](schemas/system.schema.json)). Repositories can carry owner-authored manifests in `governance/ai-systems/*.json`, optionally with an `integrity.sha256` digest ([format](docs/DATA_MODEL.md)).

## Safety model (what the code actually enforces)

- **Offline core.** Register, assess, scan, check and self-test make no network calls. Optional `intel update --url` is the only fetch and is opt-in. The API binds `127.0.0.1` only, requires a 24+ character bearer token, rejects every non-GET method and any request with an `Origin` header.
- **Untrusted input.** Repository files, manifests, model cards and tool descriptions are data. Allowlisted file names only, 2 MiB cap, symlinks and paths outside the root are skipped, 200-manifest cap.
- **No secrets.** `.env` files are never read (the scan only notes they exist). URL credentials in dependency strings are redacted. `.pem`, `.key`, `.ssh`, `.aws` and the governance workspace itself cannot be attached as evidence.
- **Unknown stays unknown.** Missing risk inputs score mid-scale (never low) and are listed. A control marked verified without hashed evidence and a named verifier fails GOV-004. Expired evidence turns to unknown. File presence is never verification.
- **Humans decide.** Every assessment ends in `HUMAN_REVIEW_REQUIRED`. An exception counts only with a named human approver, rationale, scope and a future expiry. An agent approver is rejected. Expired exceptions reopen the finding.
- **Tamper evidence, honestly labelled.** The audit log and reports use SHA-256 chains and seals. They detect edits; they are **not** digital signatures or WORM storage.

Read the [threat model](docs/THREAT_MODEL.md), the [evidence model](docs/EVIDENCE_MODEL.md) and [`SECURITY.md`](SECURITY.md).

## Evidence you can check yourself

Trust, but verify. Everything below is reproducible on your machine:

```bash
npm run lint                               # ESLint; fails on any warning
npm test                                   # unit, integration, security, CLI end to end
npm run coverage                           # statement >= 90%, branch >= 80%
npm run proof                              # regenerates docs/proof/: TAP log, fuzzing, CLI transcripts, sealed self-test report
node packages/cli/index.mjs self-test --out out --force
node packages/cli/index.mjs verify --report out/audit-report.json
```

Latest recorded run: see [`docs/proof/environment.json`](docs/proof/environment.json) and the [test report](documents/md/08-test-report.md). The audit report lists what was **not** tested, including native execution inside every IDE, signatures, multi-tenant isolation and every legal question.

## Agents, skills and IDE adapters

The 20 agents and 26 skills are **portable instruction files**, not running services. Adapters for Claude Code, Cursor, Codex, Gemini CLI, GitHub Copilot, Windsurf, Cline, Roo Code and Continue copy those instructions into a project (refusing to overwrite without `--force`). Native activation in each host is **not verified**; unsupported hosts can use the CLI and the Markdown/JSON contracts. See [IDE compatibility](docs/IDE_COMPATIBILITY.md), the [agent catalog](docs/AGENT_CATALOG.md) and the [skill catalog](docs/SKILL_CATALOG.md).

```bash
governsutra install-ide --host claude --target ./my-project --dry-run
governsutra install-ide --host claude --target ./my-project
```

## Frameworks

Mapping packs for NIST AI RMF, ISO/IEC 42001, OECD AI Principles and the EU AI Act are **informational evidence-organization aids** that need qualified review ([docs](docs/FRAMEWORK_MAPPINGS.md)). The tool never decides whether a law applies or whether you comply. ISO/IEC 42001 clause text is copyrighted and is not reproduced.

## Status and roadmap

Implemented and tested: registry, rules, risk indicator, scanner, lockfile parsing, manifests, diff, evidence, audit chain, reports, self-test, project `check`, offline dashboard, read-only MCP server, API, installer. Planned, **not built**: multi-user database storage, SSO/RBAC, signed attestations, YAML manifests. See [STATUS](docs/STATUS.md) and [ROADMAP](ROADMAP.md).

## Compare

Named rivals and where they are stronger live in [`docs/compare.json`](docs/compare.json). Pages: [Compare](https://shahvatsalofficial.github.io/governsutra-ai/compare.html).

## Benchmarks

Recorded proof counts live in [`docs/proof/environment.json`](docs/proof/environment.json). Pages: [Benchmarks](https://shahvatsalofficial.github.io/governsutra-ai/benchmarks.html). These are test and fuzz counts, not a speed contest.

## FAQ

Source: [`docs/faq.json`](docs/faq.json). Updated 2026-12-28.

### What is GovernSutra AI?

GovernSutra AI is a local-first command-line tool that keeps an inspectable register of AI systems, links each record to repository evidence, evaluates ten transparent rules, and writes audit reports in Markdown, HTML and JSON. It needs Node.js 22 or newer and uses zero runtime dependencies. It is not legal advice.

The ten rules are GOV-001 through GOV-010. Missing evidence stays unknown. A named human owner decides.

### Who is GovernSutra AI for?

GovernSutra AI is for AI product owners, platform maintainers, security reviewers, risk owners and internal auditors who need to know which AI systems exist, who owns them, and what evidence supports each claim. It is a local register and review aid. It is not a hosted compliance dashboard and it does not approve a release.

Use it when you already keep system records in JSON or in a repository and want a deterministic check.

### Is GovernSutra AI free?

Yes. GovernSutra AI is free to use, including commercial use, under the Apache-2.0 license. There is no paid tier, no account and no API key. Keep LICENSE and NOTICE when you redistribute. The published package has zero runtime dependencies. Cite the tool with CITATION.cff if you mention it in a paper or a review pack.

The npm package name is governsutra-ai. The CLI binaries are governsutra and governsutra-ai.

### Does GovernSutra AI work offline?

Yes for the core path. Register, assess, scan, check and self-test make no network calls and need no key. Optional intel update with a URL is the only fetch and stays off unless you pass that flag. The local API binds to loopback only. Air-gapped machines can run the CLI from a local install.

CI also runs an offline demo. Network use is limited to documented opt-in commands.

### Does it send my code or data anywhere?

No on the default path. System records, evidence hashes, scan results and reports stay on the machine that runs the CLI. The scan never reads .env values. Optional intel update is the only documented fetch and is opt-in. There is no telemetry and no cloud account. Review a report before you share it, because it can still contain task text.

Secret scan stores fingerprints only. Key-like files cannot be attached as evidence.

### How do I install GovernSutra AI?

You need Node.js 22 or newer. Run npx governsutra-ai doctor, then npx governsutra-ai self-test --out ./governsutra-audit. No global install is required. From a clone, run npm ci with ignore-scripts, then npm test. The same commands work in PowerShell and in a POSIX shell. Windows and Linux are the required CI hosts.

macOS is not a required check. See the user guide for register, assess and report.

### How is it different from the closest rivals?

GovernSutra AI is an offline register and rule check on owner declarations and repository evidence. Hosted policy suites are stronger when you need a multi-user workflow and a vendor dashboard. Fairness toolkits are stronger when you need bias metrics on model outputs. Spreadsheets are stronger when a team already lives in a custom workbook. Use those tools for those jobs.

compare.json records where each named rival is better. This product does not claim a speed win.

### What does GovernSutra AI not do?

It does not give legal advice, assign a regulatory category, certify a standard, or prove that an AI system is safe. It does not run your model. Native execution of the instruction files inside each IDE is not verified. Seals detect edits and are not signatures. A multi-user database, SSO and signed attestations are not built.

Every assessment ends in HUMAN_REVIEW_REQUIRED. A person still decides.

### Does it make me compliant with a law or standard?

No. GovernSutra AI organizes evidence and flags gaps in your own declarations. Mapping packs for named frameworks are informational aids that still need qualified review. The tool never decides whether a law applies or whether you comply. ISO clause text is not reproduced. A green rule is not a certification. A named human owner makes every decision.

Read the legal page before you share a report with an auditor.

### Why is missing evidence reported as unknown?

Missing, stale or unverifiable evidence proves nothing, so the rule stays unknown instead of becoming a pass. That keeps the gap visible to the owner. Expired evidence also becomes unknown. File presence is never treated as verification. A control marked verified without hashed evidence and a named verifier fails the matching rule.

Collect the missing evidence and run assess again.

### Why does every assessment say HUMAN_REVIEW_REQUIRED?

A tool cannot approve a ship. GovernSutra AI prepares a register, rule results and a risk indicator, then stops. A named human owner decides whether to accept a risk, approve an exception, or release a change. An agent approver is rejected. An exception needs a named human, a rationale, a scope and a future expiry. The decision field stays HUMAN_REVIEW_REQUIRED.

Read the recommended owner action on each finding before you close a review.

### How do I use GovernSutra AI in CI?

Run npx governsutra-ai self-test --out out in the job and keep the report as an artifact. assess exits with code 2 when any rule fails. evidence verify exits with code 2 on drift. Core commands stay offline. Do not treat a passing self-test as permission to merge or deploy the change.

See the operations page for the release workflow in this repository.

### What are the GovernSutra AI exit codes?

Exit code 0 means the command finished without a failing rule or drift. Exit code 1 is a usage error or a thrown failure. Exit code 2 means a rule failed, a check failed, or evidence drifted. Scripts should treat any non-zero code as a failed gate unless you document otherwise. The CLI prints JSON when you pass format json.

docs/CONTRACT.md lists the stable JSON fields and the deprecation policy.

### Which JSON fields stay stable?

Assessment JSON keeps schema, systemId, rules, findings, risk, decision and disclaimer. The schema name is governsutra.assessment.v2. Contract tests fail when a required field is removed or renamed. Additive fields may appear in a later minor release. A breaking rename needs a new schema name and a deprecation note. Types ship with the package for editors.

Import the package root to call assessSystem from Node.js 22 or newer.

### What does a repository scan read?

The scan reads allowlisted files only: package manifests, lockfiles, MCP JSON configs, CI workflows and governance manifests. It records JSON pointers and file digests. Results are candidates, not an authoritative inventory. It never reads .env values. Paths outside the root and oversized files are skipped. A person still confirms that a candidate is a real AI system.

See the evidence model for the allowlist and the size cap.

### Are the agents running services?

No. The catalog holds twenty agent role files and twenty-six portable skill files. They are instruction text, not running services. Adapters copy those files into a project for named hosts. Native activation inside each IDE is not verified. Unsupported hosts can still use the CLI and the JSON contracts.

install-ide writes project-local files and refuses to overwrite without force.

### Where do I get help or report a security problem?

Open a GitHub issue for bugs and documentation gaps. Report vulnerabilities through private reporting in SECURITY.md. Do not paste exploit details or live secrets into a public issue. This is a volunteer project, so there is no response SLA. Include the CLI version, the operating system, the Node version and a synthetic reproduction when you can.

Support notes live in SUPPORT.md.

### How do I contribute to GovernSutra AI?

Read CONTRIBUTING.md, run npm test, and open a pull request. Required checks must pass on Windows and Linux. Do not add a runtime dependency. Do not claim more than the tests prove. Keep the core path offline. One pull request should stay focused. Review is requested from the named CODEOWNERS accounts and is not required to merge.

The pull request template lists the commands to run.

### How does this repository protect main?

main accepts changes through a pull request. A single ci-gate check must pass, and the branch must be up to date. History stays linear. Force push and deletion are blocked. Required approvals stay at zero so a solo maintainer is not locked out. Release tags cannot be moved or deleted.

See the How this repo protects itself section in the README.


## JSON contract

Assessment JSON keeps `schema`, `systemId`, `rules`, `findings`, `risk`, `decision` and `disclaimer`. Types ship in `packages/index.d.ts`. Exit codes: 0 ok, 1 usage error, 2 rule fail or drift.

```bash
node -e "import('governsutra-ai').then(m => console.log(m.VERSION))"
npx governsutra-ai assess --id MY-SYSTEM-1 --format json
```

See [`docs/CONTRACT.md`](docs/CONTRACT.md).

## How this repo protects itself

`main` takes changes through a pull request. The required check is `ci-gate`. The branch must be up to date. History stays linear. Force push and deletion are blocked. Required approvals stay 0. Ruleset files live in [`.github/rulesets/`](.github/rulesets/). A separate visual job runs Playwright and axe at 390 px and 1440 px.

## Documentation

[Executive summary](documents/md/01-executive-summary.md) · [Functional spec](documents/md/02-functional-specification.md) · [Architecture](documents/md/03-architecture.md) · [Technical reference](documents/md/04-technical-reference.md) · [User guide](documents/md/05-user-guide.md) · [Security](documents/md/06-security-and-privacy.md) · [Evidence and rules](documents/md/07-evidence-model-and-rules.md) · [Test report](documents/md/08-test-report.md) · [Operations](documents/md/09-operations-and-release.md) · [Legal](documents/md/10-legal-and-governance.md) · [Roadmap and FAQ](documents/md/11-roadmap-and-faq.md) · [Glossary](documents/md/12-glossary.md) · [Assurance](documents/md/13-assurance-and-evidence.md)

## Contributing, security, license

[CONTRIBUTING](CONTRIBUTING.md) · [SECURITY](SECURITY.md) · [SUPPORT](SUPPORT.md) · [GOVERNANCE](GOVERNANCE.md) · [CODE_OF_CONDUCT](CODE_OF_CONDUCT.md) · Licensed under [Apache-2.0](LICENSE) · [NOTICE](NOTICE) · [Third-party notices](THIRD_PARTY_NOTICES.md). Cite with [`CITATION.cff`](CITATION.cff).

GovernSutra AI is an independent project by Vatsal Shah. It is not affiliated with, or endorsed by, NIST, ISO/IEC, the OECD, the European Union or any regulator, model provider or IDE vendor. Product and standard names are used only to describe compatibility and informational mapping.
