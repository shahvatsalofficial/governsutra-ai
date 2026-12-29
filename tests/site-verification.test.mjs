// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BING_IMPORT, MANIFEST, VERIFICATION_DIR, checkBuiltVerification, googleMetaTag, indexNowFile, loadVerification, manifestText, parseVerification } from '../scripts/site-verification.mjs';
import { checkSeo } from '../scripts/check-seo.mjs';
import { ENDPOINT, SITE, indexNowBody, main as indexNowMain, ping } from '../scripts/indexnow.mjs';
import { checkSeoLive, lighthouseNotes, main as liveMain } from '../scripts/check-seo-live.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = 'google0123456789abcdef.html';
const META = 'fixture-verification-token-0000';
const KEY = '0123456789abcdef0123456789abcdef';
const BODY = `google-site-verification: ${FILE}`;
const GOOD = { googleMeta: META, googleFile: FILE, bing: BING_IMPORT, indexNowKey: KEY };

function fixture(config = GOOD, body = BODY) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'govsut-verify-'));
  const src = path.join(dir, VERIFICATION_DIR);
  const out = path.join(dir, 'documents/html');
  fs.mkdirSync(src, { recursive: true });
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(src, 'verification.json'), typeof config === 'string' ? config : JSON.stringify(config));
  if (body !== null) fs.writeFileSync(path.join(src, FILE), body);
  return { dir, src, out };
}
const cleanup = (f) => fs.rmSync(f.dir, { recursive: true, force: true });

test('committed Google, Bing and IndexNow verification is on the built Pages site', () => {
  const v = loadVerification(root);
  assert.deepEqual(v.errors, []);
  assert.equal(v.bing, BING_IMPORT);
  const html = path.join(root, 'documents/html');
  assert.deepEqual(checkBuiltVerification(root, html, fs.readFileSync(path.join(html, 'index.html'), 'utf8')), []);
  assert.ok(!fs.readFileSync(path.join(html, 'sitemap.xml'), 'utf8').includes(v.googleFile));
  assert.ok(!checkSeo(root).errors.some((e) => e.includes(v.googleFile)));
});

test('planted bad verification sources fail', () => {
  const cases = [
    ['{', BODY, 'not valid JSON'],
    ['null', BODY, 'invalid googleMeta'],
    [{ ...GOOD, googleMeta: '"><script>' }, BODY, 'invalid googleMeta'],
    [{ ...GOOD, googleFile: '../index.html' }, BODY, 'invalid googleFile'],
    [{ ...GOOD, googleFile: undefined }, BODY, 'invalid googleFile'],
    [GOOD, null, 'missing'],
    [GOOD, 'wrong', 'does not match'],
    [{ ...GOOD, bing: undefined }, BODY, 'bing verification'],
    [{ ...GOOD, indexNowKey: '../../etc' }, BODY, 'invalid indexNowKey'],
    [{ ...GOOD, indexNowKey: 42 }, BODY, 'invalid indexNowKey'],
  ];
  for (const [config, body, expected] of cases) {
    const f = fixture(config, body);
    const errors = checkBuiltVerification(f.dir, f.out, '');
    assert.ok(errors.some((e) => e.includes(expected)), `${expected}: ${errors.join(', ')}`);
    cleanup(f);
  }
});

test('planted missing built verification fails', () => {
  const f = fixture();
  const home = `<html><head>${googleMetaTag(META)}</head><body></body></html>`;
  assert.equal(checkBuiltVerification(f.dir, f.out, `<html><head></head><body>${googleMetaTag(META)}</body></html>`).length, 4);
  fs.writeFileSync(path.join(f.out, indexNowFile(KEY)), 'stale');
  fs.writeFileSync(path.join(f.out, MANIFEST), 'stale');
  fs.writeFileSync(path.join(f.out, FILE), 'stale');
  assert.deepEqual(checkBuiltVerification(f.dir, f.out, home), [`Pages root missing ${FILE}`, 'Pages root missing IndexNow key file', `Pages root missing ${MANIFEST}`]);
  fs.writeFileSync(path.join(f.out, FILE), BODY);
  fs.writeFileSync(path.join(f.out, indexNowFile(KEY)), KEY);
  fs.writeFileSync(path.join(f.out, MANIFEST), manifestText(GOOD));
  assert.deepEqual(checkBuiltVerification(f.dir, f.out, home), []);
  fs.rmSync(path.join(f.src, 'verification.json'));
  assert.ok(loadVerification(f.dir).errors[0].includes('verification.json'));
  cleanup(f);
});

test('planted bad public verification manifests are rejected', () => {
  assert.deepEqual(parseVerification(manifestText(GOOD)), { googleMeta: META, googleFile: FILE, indexNowKey: KEY });
  for (const bad of ['{', 'null', JSON.stringify({ ...GOOD, googleMeta: '<' }), JSON.stringify({ ...GOOD, googleFile: 1 }), JSON.stringify({ ...GOOD, googleFile: 'x' }), JSON.stringify({ ...GOOD, indexNowKey: 1 }), JSON.stringify({ ...GOOD, indexNowKey: 'x' })]) {
    assert.equal(parseVerification(bad), null, bad);
  }
});

test('IndexNow posts the live sitemap URLs with the public key', async () => {
  const sitemap = `<urlset><loc>${SITE}</loc><loc>https://example.invalid/</loc><loc>${SITE}brand.html</loc></urlset>`;
  const manifest = manifestText(GOOD);
  assert.deepEqual(indexNowBody(manifest, sitemap), { host: 'shahvatsalofficial.github.io', key: KEY, keyLocation: `${SITE}${KEY}.txt`, urlList: [SITE, `${SITE}brand.html`] });
  assert.throws(() => indexNowBody('{}', sitemap), /invalid/);
  assert.throws(() => indexNowBody(manifest, '<urlset></urlset>'), /no URLs/);
  let sent;
  const site = (status, pages = { [SITE + MANIFEST]: manifest, [`${SITE}sitemap.xml`]: sitemap }) => async (url, init) => {
    if (url === ENDPOINT) { sent = init; return { status }; }
    return { ok: url in pages, status: 404, text: async () => pages[url] };
  };
  assert.equal((await ping(site(200))).ok, true);
  assert.equal(JSON.parse(sent.body).key, KEY);
  assert.equal((await indexNowMain([], site(202))).ok, true);
  const rejected = await ping(site(403));
  assert.equal(rejected.ok, false);
  assert.match(rejected.message, /HTTP 403/);
  assert.match((await ping(site(200, {}))).message, /HTTP 404/);
  assert.match((await ping(async () => { throw 'down'; })).message, /down/);
  const f = fixture();
  assert.match((await indexNowMain(['--dry-run'], undefined, f.dir)).message, /skipped/);
  cleanup(f);
});

test('IndexNow CLI dry run exits 0 and Pages runs it after deploy as report-only', () => {
  const r = spawnSync(process.execPath, [path.join(root, 'scripts/indexnow.mjs'), '--dry-run'], { encoding: 'utf8', timeout: 30000 });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /IndexNow dry run: \d+ URLs/);
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/pages.yml'), 'utf8');
  const step = workflow.slice(workflow.indexOf('actions/deploy-pages'));
  assert.match(step, /IndexNow ping \(report-only\)\n\s+continue-on-error: true\n[\s\S]*run: node scripts\/indexnow\.mjs/);
});

test('live SEO check reports missing verification without failing', async () => {
  const f = fixture();
  const only = { [SITE + MANIFEST]: manifestText(GOOD) };
  const pages = { ...only, [SITE]: googleMetaTag(META), [SITE + FILE]: BODY, [`${SITE}${KEY}.txt`]: KEY, [`${SITE}sitemap.xml`]: `<loc>${SITE}</loc>` };
  const serve = (map) => async (url) => ({ ok: url in map, text: async () => map[url] });
  assert.deepEqual(await checkSeoLive(f.dir, serve(pages)), []);
  assert.equal((await checkSeoLive(f.dir, serve(only))).length, 4);
  assert.match((await checkSeoLive(f.dir, serve({})))[0], /does not match/);
  assert.match((await checkSeoLive(f.dir, serve({ [SITE + MANIFEST]: manifestText({ ...GOOD, indexNowKey: 'f'.repeat(32) }) })))[0], /does not match/);
  assert.equal((await checkSeoLive(f.dir, async () => { throw new Error('offline'); })).length, 2);
  assert.match((await checkSeoLive(f.dir, async () => { throw 'down'; }))[0], /down/);

  const report = path.join(f.dir, 'report.txt');
  assert.deepEqual(await liveMain([`--out=${report}`], f.dir, serve(pages)), []);
  assert.equal(fs.readFileSync(report, 'utf8'), '');
  assert.equal((await liveMain([], f.dir, serve(only))).length, 4);

  const lh = path.join(f.dir, 'lh.json');
  const scores = (s) => JSON.stringify({ categories: Object.fromEntries(['performance', 'accessibility', 'best-practices', 'seo'].map((id) => [id, { score: s }])) });
  fs.writeFileSync(lh, scores(1));
  assert.deepEqual(await liveMain([`--lighthouse=${lh}`, `--report=${report}`]), []);
  fs.writeFileSync(lh, scores(0.5));
  fs.writeFileSync(report, 'earlier');
  assert.equal((await liveMain([`--lighthouse=${lh}`, `--report=${report}`])).length, 5);
  assert.match(fs.readFileSync(report, 'utf8'), /^- earlier\n- Lighthouse performance is 50/);
  fs.writeFileSync(lh, '{}');
  assert.equal(lighthouseNotes(lh).length, 4);
  fs.writeFileSync(lh, '{');
  assert.deepEqual(lighthouseNotes(lh), ['Lighthouse report is not valid JSON']);
  const fresh = path.join(f.dir, 'fresh.txt');
  assert.deepEqual(await liveMain([`--report=${fresh}`]), ['Lighthouse report was not produced']);
  const cli = spawnSync(process.execPath, [path.join(root, 'scripts/check-seo-live.mjs'), `--report=${fresh}`], { encoding: 'utf8', timeout: 30000 });
  assert.equal(cli.status, 0, cli.stderr);
  fs.writeFileSync(lh, scores(1));
  fs.rmSync(fresh);
  const clean = spawnSync(process.execPath, [path.join(root, 'scripts/check-seo-live.mjs'), `--lighthouse=${lh}`, `--report=${fresh}`], { encoding: 'utf8', timeout: 30000 });
  assert.match(clean.stdout, /nothing to report/);

  fs.rmSync(path.join(f.src, 'verification.json'));
  assert.match((await checkSeoLive(f.dir))[0], /verification\.json/);
  cleanup(f);
});
