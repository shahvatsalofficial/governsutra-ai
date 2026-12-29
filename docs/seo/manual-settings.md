# Manual GitHub settings

These have no public write API from this repo. Owner steps, not merge gates. Nothing in CI waits for them.

## Social preview

1. Open https://github.com/shahvatsalofficial/governsutra-ai/settings
2. Social preview → Edit → upload `docs/brand/png/github-social-preview.png` (1280×640)

The live GitHub card check is report-only.

## Search Console and Bing

Google Search Console verification is committed in `documents/site/verification/`. `npm run docs:build` puts the `google-site-verification` meta tag in the home page `<head>` and copies the Google verification file to the Pages root. `scripts/check-seo.mjs` fails when either is missing. Keep both in place so the site stays verified.

Bing Webmaster Tools verified the site through its Google Search Console import, so no `BingSiteAuth.xml` is committed. `verification.json` records this as `"bing": "imported-from-google"`, and `scripts/check-seo.mjs` fails when that entry is missing. The Google verification above keeps Bing verified.

The IndexNow key is in `verification.json`. It is public by design. `npm run docs:build` writes `<key>.txt` to the Pages root, and the Pages workflow runs `scripts/indexnow.mjs` after each deploy. It reads the live `sitemap.xml` and `site-verification.json` and submits those URLs. The ping is report-only and never fails a deploy. Preview it with `node scripts/indexnow.mjs --dry-run`.

The weekly SEO live workflow checks the live verification files and Lighthouse scores. It opens or updates one `SEO live report` issue when something is missing or a score is below 90, and never fails a pull request.

## Sitemap in Google Search Console

Submit `sitemap.xml` in the URL-prefix property `https://shahvatsalofficial.github.io/governsutra-ai/`. The full URL is `https://shahvatsalofficial.github.io/governsutra-ai/sitemap.xml`.

If Search Console reports "Sitemap could not be read", open the error details and run a live URL Inspection on that full URL. Check that Crawl allowed is Yes and Page fetch is Successful. Owners of other `github.io` sites report this error with valid sitemaps, and several say it cleared after moving to a custom domain. A custom domain would need new canonical URLs and a new Search Console property.

## Share cards

`npm run docs:build` renders one 1200x630 PNG per page into `documents/html/cards/` from `documents/site/cards/`. The home page keeps `brand/social-card.png`. `scripts/check-seo.mjs` fails when a page's `og:image` or `twitter:image` is not its own card.

## Ruleset apply

`node scripts/apply-ruleset.mjs` needs repository admin once. The blocking CI check compares committed ruleset files with `tests/fixtures/repo-settings.json`.
