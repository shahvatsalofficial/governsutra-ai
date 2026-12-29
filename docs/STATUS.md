# Implementation Status — 2026-12-28 (v0.3.1)

Status vocabulary: `implemented` = code exists and tests cover it; `planned` = design only; `not verified` = no execution evidence. Planned work is never shown as complete.

## Implemented and tested
| Area | Evidence |
|---|---|
| Registry, schema validation, duplicate and unsafe-ID rejection, lock and atomic writes | `tests/core.test.mjs`, `tests/features.test.mjs` |
| Ten rules, five statuses, reasons and owner actions | `features.test.mjs` (rule tests), self-test checks A10-A15 |
| Exceptions (human approver, 366-day max, expiry, reopen) | self-test checks A13-A15 |
| Risk indicator, missing-data behavior, sensitivity | `features.test.mjs`, A10 |
| Scanner: walked tree, lockfiles, more ecosystems, source imports, local model files hashed and never loaded | `features.test.mjs`, `tests/coverage.test.mjs` |
| Manifests `governance/ai-systems/*.json` with `integrity.sha256` | A21-A24 |
| Diff with re-review triggers | A26, diff tests |
| Evidence references, expiry, verifier, drift, secret rejection | `features.test.mjs` |
| Hash-chained audit log with checkpoint | A01-A02 |
| Reports: JSON, Markdown, HTML; sealed self-test report | A16, A29, CLI tests |
| Read-only loopback API | A19-A20, `server.test.mjs` |
| `install-ide` / `uninstall-ide` for 9 hosts | A27-A28, CLI tests |
| `check`, `doctor --repair`, backup/restore/migrate | `tests/release.test.mjs`, `tests/cli-inprocess.test.mjs` |
| Offline intel bundle, secrets, stack, data stores, IaC, MCP, CI scans | `tests/release.test.mjs`, `tests/coverage.test.mjs` (`isolateIntelCache`, mocked `intel update`) |
| Read-only MCP server and offline UI | `tests/coverage.test.mjs` |
| 20 agents, 26 skills, 10 rules, 8 workflows present | A30-A31 |
| Coverage gates: statement ≥ 90%, branch ≥ 80% | `npm run coverage` |
| Scorecard floor 7.8, ClusterFuzzLite target, signed GitHub release tarball workflow, provenance writer | `tests/scorecard-floor.test.mjs`, `tests/write-intoto.test.mjs`, `docs/scorecard.md` |
| ESLint recommended plus strict checks; CI fails on any warning | `eslint.config.js`, `npm run lint`, CI job `lint` |
| FAQ source, AEO/SEO checks, compare page, JSON contract and types, committed rulesets, `ci-gate` | `docs/faq.json`, `scripts/check-aeo.mjs`, `scripts/check-seo.mjs`, `scripts/check-contract.mjs`, `.github/rulesets/main.json` |
| Google Search Console verification on Pages, Bing through the Google import, report-only IndexNow ping after deploy | `documents/site/verification/`, `scripts/site-verification.mjs`, `scripts/indexnow.mjs`, `tests/site-verification.test.mjs` |
| `sitemap.xml` linked from every Pages page and the README | `documents/build.mjs`, `scripts/check-seo.mjs`, `tests/sitemap.test.mjs` |
| One generated share card per Pages page | `scripts/share-card.mjs`, `documents/site/cards/`, `tests/share-card.test.mjs` |
| Headless visual contract: 390/1440, light/dark, axe, overflow | `scripts/visual-browser.mjs`, `.github/workflows/visual.yml` |

Run `npm ci --ignore-scripts --no-audit --no-fund`, `npm run lint`, `npm test`, `npm run coverage` and `npm run proof` to reproduce. Recorded numbers: [`docs/proof/environment.json`](proof/environment.json).

## Not implemented / not verified
- No multi-user web app; no database; no SSO, RBAC, tenant isolation or encryption at rest.
- No digital signatures: seals and hash chains detect change but do not prove authorship.
- Native execution of the 20 agents and 26 skills inside each IDE is **not verified**; adapters are instruction files.
- No legal classification, compliance determination, certification or independent third-party audit.
- C1 design approval is a human decision. Only scriptable checks are evidenced here.
- D5 “five new users complete the flow” is not proven. No user study was run.
- D7 framework pack dates and mappings stay informational until a qualified reviewer confirms them. Current packs are `owner-unconfirmed`.
- Intel fixture data is synthetic and unsigned. Empty `sha256` means unsigned-ok, not verified origin. Advisory matching is exact-version against the loaded bundle, not a live OSV/KEV feed.
- Secret scan is pattern-based. `.env` and other secret-like files are noted and not read.
- Required CI hosts are Ubuntu and Windows. macOS is not a required check.
- OpenSSF Gold is not claimed. The CII Best Practices passing badge is recorded at project 18437. Code-Review, Contributors and Maintained stay at the Scorecard values the public scan reports. Human clauses C1, D5, D7 and brand owner-approve stay unproven.
