# Operations and Release

## Scripts
| Script | Purpose |
|---|---|
| `npm run lint` | ESLint recommended plus strict checks. Fails on any warning. Needs `npm ci` first |
| `npm test` | Cross-platform runner over `tests/*.test.mjs` |
| `npm run doctor` | Environment check |
| `npm run demo` | Registers the synthetic fixture, assesses, scans, writes reports to `examples/reports/demo` |
| `npm run audit` | Writes `examples/audit/audit-report.{json,md,html}` via `self-test` |
| `npm run coverage` | Statement coverage ≥ 90% and branch coverage ≥ 80% |
| `npm run proof` | Regenerates `docs/proof/` (TAP log, fuzz, CLI transcripts, sealed sample audit, SHA256SUMS) |
| `npm run docs:build` | Rebuilds `documents/html` from `documents/md` and the proof files |
| `npm run docs:check` | Checks internal documentation links and anchors |
| `npm run brand:check` | Checks README, Pages and required brand files |
| `npm run pack:check` | `npm pack --dry-run` |

## Continuous integration

<!--@@diagram:ci@@-->
`.github/workflows/ci.yml`: tests, doctor, demo and self-test on Ubuntu (Node 22, 24) and Windows (22, 24); ESLint from the committed lockfile; coverage gates; an npm-pack smoke test that extracts the tarball and runs the CLI with `node`; a committed-secret scan; documentation links and brand files. macOS is not a required check. `codeql.yml`, `scorecard.yml`, `cflite.yml` and `dependency-review.yml` add security analysis. `cflite.yml` keeps `.clusterfuzzlite` for Scorecard and runs the Jazzer.js target from the committed lockfile. Actions are pinned to commit SHAs. `scorecard.yml` publishes from an analysis job that uses only the actions Scorecard allows, then fails in a second job when the result drops below `docs/scorecard-floor.json`. The floor may stay equal or rise. It must never be lowered to make CI green. `pages.yml` publishes `documents/html` and brand assets to GitHub Pages. `release.yml` waits for green CI, then publishes to npm on a `vX.Y.Z` tag and attaches a Cosign-signed tarball plus a `.intoto.jsonl` provenance file to the GitHub release.

## Release checklist
1. `npm ci --ignore-scripts --no-audit --no-fund`, `npm run lint`, `npm test`, `npm run coverage`, `npm run proof`, `npm run audit`, `npm run docs:build`, `npm run docs:check`, `npm run brand:check` all green; commit the regenerated files.
2. Version agrees in `package.json`, `core/version.mjs`, `.claude-plugin/plugin.json`, `CITATION.cff`, `CHANGELOG.md` (a test enforces this).
3. `npm pack --dry-run`: only intended files, no secrets.
4. Tag `vX.Y.Z`, push, create a GitHub release with notes.
5. `release.yml` verifies the tag matches the version, skips if already on npm, then `npm publish --provenance --access public` using npm trusted publishing (OIDC) so no token is stored in the repository.
6. Fresh-install check: `npx governsutra-ai@X.Y.Z doctor` and `self-test`.

The first npm publish of this package was done by the maintainer. Later releases, including 0.3.0, use trusted publishing from `release.yml`. The release gate waits while required checks are still running. It fails only when a required check has completed without success.

## Maintenance
Pin every GitHub Action to a full commit SHA. Review every new dependency before adding (the runtime package has none). `main` requires a pull request and green required checks. Scorecard floor numbers live in `docs/scorecard-floor.json` and `docs/scorecard.md`.

## Backups
`.governsutra/` holds the registry, evidence index and audit log. Back it up with your normal tooling and record the `audit verify` head hash separately to make whole-file rewrites detectable.

## Incident response
Security issues: private advisory (`SECURITY.md`). If a release is faulty, `npm deprecate` the version, publish a fixed patch version, and document it in `CHANGELOG.md`.
