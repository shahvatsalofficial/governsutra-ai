# JSON contract and deprecation policy

GovernSutra AI publishes a programmatic API and a stable JSON assessment shape.

## Package exports

- Root import: `governsutra-ai` maps to `packages/core/index.mjs`
- Types: `packages/index.d.ts`
- CLI: `governsutra-ai/cli`
- Schemas: `schemas/assessment.schema.json`, `schemas/system.schema.json`

## Assessment JSON

`assess --format json` and `assessSystem()` return `schema: "governsutra.assessment.v2"` with at least:

`schema`, `systemId`, `systemName`, `generatedAt`, `toolVersion`, `rules`, `findings`, `risk`, `decision`, `disclaimer`

Contract tests fail when one of those fields is removed or renamed.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Command finished without a failing rule or drift |
| 1 | Usage error or thrown failure |
| 2 | A rule failed, a project check failed, or evidence drifted |

## Deprecation policy

Additive JSON fields may appear in a minor release. Removing or renaming a required field needs a new `schema` value, a CHANGELOG note, and one minor release of overlap where both names are documented. The CLI stays on Node.js 22 or newer.

This contract is an engineering aid. It is not legal advice and not a compliance determination.
