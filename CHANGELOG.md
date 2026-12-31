# Changelog

## Unreleased

- Jazzer.js lockfile override moves `tar` to 8.2.3 for two node-tar advisories (GHSA-q375-c72j-q2hj and GHSA-h4px-73qx-fmc4).

- Every Pages page and the README link to `sitemap.xml`. `check-seo` fails when the link is missing or the sitemap lists a missing or duplicate page.

- Each Pages page has its own generated share card, and `brand.html` has the same SEO tags as the other pages. The Pages deploy pings IndexNow as a report-only step. Bing is recorded as verified through the Google Search Console import.

- Google Search Console verification meta tag and file are built into the Pages site and checked by `check-seo`.

- Headless Playwright and axe visual contract at 390 px and 1440 px. Search Console and Bing stay owner tokens; live check is report-only. npm `0.3.1` is not republished.

## 0.3.1 — 2026-12-28

What changed for me: FAQ and compare pages, a stable JSON contract with types, and `ci-gate` as the required check.

### Added
- Answer-first FAQ in `docs/faq.json`, question pages, FAQPage JSON-LD, `llms-full.txt`, compare and recorded benchmark pages.
- Pages SEO checks: titles, descriptions, canonical, sitemap, robots, 404, JSON-LD, Open Graph.
- Repo discoverability files, social preview size check, and `scripts/apply-repo-metadata.mjs`.
- Committed rulesets, `ci-gate`, and offline `scripts/check-repo-settings.mjs`.
- Package `exports`, `types`, assessment schema, contract tests, exit codes and deprecation policy.

### Added
- Recorded the refreshed public Scorecard scan of 2026-12-21T19:41:30Z on `8b24035`. Overall stays 7.8. No named check rose. Floor numbers were not lowered. npm `0.3.0` is not republished.
- ESLint 10.17.0 with the official recommended config, `eqeqeq`, `no-var` and `prefer-const`. CI runs `npm run lint` and fails on any warning. The published CLI still has zero runtime dependencies. npm `0.3.0` is not republished.
- OpenSSF Best Practices passing badge for project 18437. Gold is not claimed. The Scorecard floor for CII-Best-Practices rises from 2 to 5 after the public result. The overall floor stays 7.8.
- GitHub release tarballs also get a SLSA provenance attestation and a `.intoto.jsonl` asset. Scorecard Signed-Releases can then read provenance. npm `0.3.0` is not republished.
- OpenSSF Scorecard floor: `docs/scorecard-floor.json` records the 2026-12-20 result of 7.8 after Fuzzing, Pinned-Dependencies and Signed-Releases rose. CI fails if the overall score or any named check drops. A higher score passes and must be written back into the floor. Never lower a number to make CI green.
- ClusterFuzzLite JavaScript target for `validateSystem`, `evaluateRules` and `computeRisk`. The Jazzer.js install uses a committed lockfile. CI runs that target with Jazzer.js because the ClusterFuzzLite GitHub Action cannot fuzz JavaScript.
- GitHub release tarballs are packed, checksummed and signed with Cosign keyless OIDC. `sign-releases.yml` can attach the same assets to existing tags without republishing npm.
- Recorded proof counts: 135 tests, 134 passed, 1 skipped on this Windows host.

### Fixed
- Scorecard publish failed with `job has unallowed step: actions/setup-node`. The analysis job now uses only the actions Scorecard allows. The floor check runs in a second job. A rejected publish fails the run.
- Jazzer.js lockfile overrides `tar` to 8.1.10 and `cmake-js` to 9.0.0 so dependency review does not see the earlier `tar` advisories.
- CI pack smoke test extracts the tarball and runs the CLI with `node`, so the workflow no longer uses an unpinned `npm install`.
- Release workflow uses the Node 24 npm that already supports trusted publishing, and refuses npm older than 11.6.2.
- File reads for scan, evidence and model hashes use an opened descriptor after `fstat`.
- Intel update writes only reconstructed string and boolean fields, as a local JSON cache rather than the HTTP body.
- Intel cache writes go through `isolateIntelCache`, which copies JSON primitives into new objects and drops prototype keys. That local copy is what CodeQL sees at the file write.
- Recorded proof and Pages counts now match the current suite: 118 tests, 117 passed, 1 skipped on this Windows host.
- GitHub Actions: `actions/setup-node` 7.2.0, `actions/upload-pages-artifact` 5.0.1, and `github/codeql-action` 4.39.7. Dependabot groups CodeQL action updates so init, analyze and upload-sarif stay on one version.
- Docs slug sanitizing strips tags until none remain. Version tests escape dots in regular expressions.
- Release workflow keeps top-level `contents: read` and grants write only to the publish job.
- Release CI gate waits while required checks are still running, instead of treating an unfinished check as a failure.
- Documentation footer reports recorded passing tests as `pass/total`, matching `docs/proof`.
- Operations notes list `docs:check` and `brand:check`, and record that trusted publishing is already in use.

## 0.3.0 — 2026-12-20

### Added
- Trust and correctness: workspace lock and atomic writes, audit checkpoint, per-system files, secret rejection, read-only commands that never create a workspace, `self-test` (alias `audit`), `check`, `doctor --repair`, `backup`, `restore`, `migrate`, `update`, `retire`, control/exception/review commands, `--dry-run`.
- Discovery: walked repository scan, more ecosystems, source imports, local model files hashed and never loaded, `notScanned` list.
- Offline intelligence bundle, secret scan (values never stored), stack/EOL, data-store, IaC, MCP, and CI checks, SARIF import/export, CycloneDX/SPDX AI-BOM.
- Operator features: discover draft, affected, calendar/ICS, incidents, drill, evidence pack, CSV import/export, SaaS templates, portfolio, eval import, framework pack dates, read-only MCP, offline UI.
- IDE install merges instruction files inside marked blocks, copies skills to host load paths, and supports uninstall.
- Brand kit assets under `assets/brand/` and `docs/brand/`, README light/dark logo, Pages brand page, manifest and report logos.
- CI: Windows and Ubuntu only, SHA-pinned Actions, CodeQL, Scorecard, dependency review, coverage gates.

### Changed
- Assessment reports are named `{id}-assessment.*` and refuse overwrite without `--force`.
- `assess` exits 2 when any rule fails. Unknown CLI flags are rejected.
- Exceptions last at most 366 days. GOV-003 is not-applicable and excluded from pass counts.
- Local API uses timing-safe token compare, Host checks, and never creates a workspace.
- `main` protection requires a pull request and green CI. Force-push and deletion stay blocked. Required approving reviews are 0 so the owner is not locked out under enforce_admins.

### Fixed
- Truncating the tail of `audit.jsonl` is detected via checkpoint. `doctor --repair` refuses to rewrite the checkpoint from a truncated log.
- Register ignores caller-supplied `createdAt`, `provenance` and `evidenceIds`, and rejects schema-unknown fields.
- GOV-004 treats changed or expired evidence as not pass.
- `scan` without a workspace no longer creates `.governsutra`.
- Secret scan notes `.env` files and does not read them. Fingerprints are SHA-256 prefixes, not secret fragments.
- `intel update` validates bundle schema and digest, uses HTTPS with a timeout, and rejects oversized bodies.
- Dashboard and API reject non-loopback Host headers. MCP `list` returns summary fields only.
- Backup and restore skip the lock file so a restore cannot leave the workspace locked.
- Scan notes skipped symlink manifests. File reads use open, fstat and read so a path cannot change between check and use.
- Intel update writes only known bundle fields. Docs path sanitizing replaces every `../`.

## 0.2.2 — 2026-11-25

### Changed
- **Documentation website rebuilt** as a real site: light theme by default with a persistent dark toggle, responsive desktop and mobile layout (drawer navigation, no horizontal overflow), landing page, sticky sidebar, on-page contents, copy buttons.
- **Visuals:** SVG flow diagrams (pipeline, rule-status decision, audit chain, CI), architecture layers, a "tool prepares / human decides" boundary figure, evidence tiers, and charts for risk weights, score sensitivity, rule statuses and proof counts. Figures follow the theme.
- **Real-world scenarios page:** seven situations (PR adds AI, auditor request, model bump, evidence drift, exception rules, audit-log edit, report edit) whose terminals are real CLI output captured at build time.
- Build prints no hand-edited numbers: every count comes from `docs/proof`. New `npm run docs:check` verifies all internal links and anchors (0 broken).
- Chart layout bug fixed (value and track columns were swapped).

## 0.2.1 — 2026-11-20

### Added
- Documentation site discovery: canonical and Open Graph tags, schema.org SoftwareApplication JSON-LD, `sitemap.xml`, `robots.txt` and `llms.txt` published with the GitHub Pages site.
- First npm release path documented and the Release workflow now publishes through npm trusted publishing (OIDC, provenance).

### Changed
- Version bump only for code: no behavior change to the CLI or core. Proof, sample audit report and docs regenerated for 0.2.1.

## 0.2.0 — 2026-11-19

First public release. Rebuilt on the 0.1.0 starter after a deep review.

### Added
- **Audit reports in Markdown, HTML and JSON**: `governsutra audit --out DIR` runs 31 hostile-input assurance checks and writes a SHA-256-sealed report; `governsutra verify --report FILE` checks the seal. Assessment reports (`assess`, `report`) also render in all three formats.
- **Rule engine** (`policy.mjs`): GOV-001..GOV-010 each return `pass`, `fail`, `unknown`, `not-applicable` or `exception-approved` with a reason and owner action. 0.1.0 reported only failures.
- **Exceptions**: valid only with a named human approver, rationale, scope, rule and future expiry; agent approvers are rejected; expired exceptions reopen the finding.
- **Control status vocabulary** enforced (`planned`, `implemented`, `evidence-attached`, `verified-by-named-reviewer`, `failed`, `unknown`, `not-applicable`, `exception-approved`).
- **Evidence expiry, named verifier and drift detection** (`evidence verify`).
- **Risk sensitivity view** (score if each factor were 1 or 5) and published missing-data behavior.
- **Repository evidence (M1)**: `package-lock.json` (v1-v3), `poetry.lock`, `uv.lock`, pinned requirements, CI workflow AI-action notes, file digests, JSON pointers and line numbers; `governance/ai-systems/*.json` manifests with optional `integrity.sha256`; `import-manifests`.
- **Change diff**: `diff` for system records and scan results, with re-review triggers.
- **Proof tooling**: `npm run proof` regenerates TAP log, deterministic fuzzing, CLI transcripts and a sealed sample audit report.
- Documentation set under `documents/` (13 documents, MD and HTML), `llms.txt`, `CITATION.cff`, legal and trust notes.
- CI: Node 22 and 24 on Ubuntu, Windows and macOS; package smoke test via the npm bin shim; secret scan; Pages and Release workflows.

### Fixed
- Windows: path containment used a hard-coded separator; the secret-path rule never matched backslash paths. Now uses `path.relative`.
- Tests resolved fixture paths with `URL.pathname` (broke on Windows) and created symlinks without handling `EPERM`.
- `install-ide` resolved assets from the current directory, so `npx` use failed outside a clone; it now uses the package root, plans all copies first (a refusal never leaves a half-install) and validates the host name.
- CLI `scan` ignored its documented `--root REPO`; options are now strict (duplicates and missing values are errors).
- Markdown report escaping no longer mangles every dot and plus sign.
- Hostile `null`, wrong-type and oversized JSON in manifests cannot crash the scanner (fuzzed).

### Changed
- Package is public as `governsutra-ai` with bins `governsutra` and `governsutra-ai`. License Apache-2.0.
- Assessment schema is `governsutra.assessment.v2` (adds rules, evidence, exceptions, unknowns, limitations, scope).

## 0.1.0 — 2026-11-17
- Initial local-first AI governance registry and CLI, transparent risk indicator, evidence hashing, hash-chained audit log, bounded repository discovery, read-only localhost API, reports, IDE adapter templates and the agent, skill, workflow and rule library.
