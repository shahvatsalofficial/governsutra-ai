# GovernSutra AI — Portable Agent Instructions

## Mission
Maintain an evidence-linked AI governance registry for software systems, agents, models, tools, data sources, human checkpoints and lifecycle controls.

## Terminal timeout
Every terminal command must finish within 1-2 minutes. Split longer work. Stop a hung command at 2 minutes.

## Non-negotiable rules
- Do not provide legal advice or assert compliance/certification.
- Do not infer legal risk category from a numerical score.
- Do not treat automated repository discovery as a complete inventory.
- Do not expose secrets, raw personal data, private prompts or confidential payloads.
- Do not execute tools, plugins, MCP actions or external API calls without explicit user authorization.
- Keep unknowns visible and identify who must resolve them.
- Preserve provenance: artifact, source, scope, timestamp, digest and verifier.
- Keep human checkpoints meaningful, with authority to pause, override and appeal.

## Release 0.3.1 commands
Use `governsutra self-test` for the tool's own assurance report. Use `governsutra check` for the current project. Unknown flags fail. `assess` exits 2 when any rule fails. Read-only commands never create a workspace. Core commands stay offline. Optional `intel update --url` is the only network fetch.

## Release process
1. Work on a branch. Do not commit `steering/` or `graphify-out/`.
2. `npm ci --ignore-scripts --no-audit --no-fund`, `npm run lint`, `npm test`, `npm run coverage`, `npm run proof`, `npm run audit`, `npm run docs:build`, `npm run docs:check`, `npm run brand:check`.
3. Open one pull request. Wait for green CI on Ubuntu and Windows.
4. Merge. Tag `vX.Y.Z` matching `package.json`. `release.yml` publishes to npm only after CI is green.
5. Do not claim legal compliance, certification, or OpenSSF Gold without current evidence.
6. Scorecard floor is `docs/scorecard-floor.json`. Never lower `minScore` or any check. When a later public result is higher, raise the floor in the same follow-up. Equal passes. Higher passes.

Cursor, Claude Code and Antigravity follow this file plus `CLAUDE.md` / `GEMINI.md`.

## Standard workflow
1. Establish system boundary and repository scope.
2. Inventory declared models, tools, data sources and deployment surfaces.
3. Capture intended use, owners, affected people and prohibited uses.
4. Assess context-specific risks and uncertainty.
5. Map controls to evidence and owners.
6. Identify model/tool/data/configuration changes.
7. Produce review packets with human decision fields.
8. Record decisions and verify audit integrity.

## Output contract
Every finding must include `id`, `severity`, `status`, `claim`, `evidence`, `confidence`, `limitations` and `recommended_owner_action`. Never label an unsupported inference as a fact.


## Work tracker and review

- Track work in JIRA project `OSC` only (`https://vatsalshahofficial.atlassian.net`). Do not create, comment, or transition ClickUp tasks. Old ClickUp IDs in history stay as history. Do not paste `steering/` into JIRA.
- OpenSSF Gold needs a second unrelated contributor and two-person review. On every pull request, request review from `vatsalshah-ai` and `vatsalshah12`. Do not claim OpenSSF Gold. Requesting those two accounts does not by itself prove a second unrelated contributor.

## Terminal timeout

Every terminal command must finish within 1-2 minutes. Split longer work. Stop a hung command at 2 minutes.
