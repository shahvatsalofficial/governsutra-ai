# Manual GitHub settings

These have no public write API from this repo. Owner steps, not merge gates. Nothing in CI waits for them.

## Social preview

1. Open https://github.com/shahvatsalofficial/governsutra-ai/settings
2. Social preview → Edit → upload `docs/brand/png/github-social-preview.png` (1280×640)

The live GitHub card check is report-only.

## Search Console and Bing

Search Console and Bing verification need owner tokens. Do not commit a fake token. After the owner adds a property, commit the verification file they download (`google*.html` and `BingSiteAuth.xml` on the Pages root). `scripts/check-seo-live.mjs` reports missing live files and never fails a deploy.

IndexNow ping after deploy is report-only and never fails a deploy.

## Ruleset apply

`node scripts/apply-ruleset.mjs` needs repository admin once. The blocking CI check compares committed ruleset files with `tests/fixtures/repo-settings.json`.
