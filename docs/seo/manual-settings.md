# Manual GitHub settings

These have no public write API from this repo. Owner steps, not merge gates. Nothing in CI waits for them.

## Social preview

1. Open https://github.com/shahvatsalofficial/governsutra-ai/settings
2. Social preview → Edit → upload `docs/brand/png/github-social-preview.png` (1280×640)

The live GitHub card check is report-only.

## Search Console and Bing

Google Search Console verification is committed in `documents/site/verification/`. `npm run docs:build` puts the `google-site-verification` meta tag in the home page `<head>` and copies the Google verification file to the Pages root. `scripts/check-seo.mjs` fails when either is missing. Keep both in place so the site stays verified.

Bing verification still needs the owner's `BingSiteAuth.xml`. Do not commit a fake token. `scripts/check-seo-live.mjs` reports missing live verification and never fails a deploy.

IndexNow ping after deploy is report-only and never fails a deploy.

## Ruleset apply

`node scripts/apply-ruleset.mjs` needs repository admin once. The blocking CI check compares committed ruleset files with `tests/fixtures/repo-settings.json`.
