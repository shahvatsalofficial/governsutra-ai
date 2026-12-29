// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkSitemap, checkSitemapLinks } from '../scripts/check-seo.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = path.join(root, 'documents/html');
const SITE = 'https://shahvatsalofficial.github.io/governsutra-ai/';
const urlset = (...locs) => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locs.map((l) => `<url><loc>${l}</loc></url>`).join('')}</urlset>`;

test('built sitemap is valid and every listed page links to it', () => {
  const sitemap = fs.readFileSync(path.join(html, 'sitemap.xml'), 'utf8');
  assert.deepEqual(checkSitemap(html, sitemap), []);
  for (const [, loc] of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const name = loc.slice(SITE.length) || 'index.html';
    assert.deepEqual(checkSitemapLinks(name, fs.readFileSync(path.join(html, name), 'utf8')), []);
  }
  assert.ok(fs.readFileSync(path.join(root, 'README.md'), 'utf8').includes(`${SITE}sitemap.xml`));
});

test('planted bad sitemaps fail', () => {
  assert.deepEqual(checkSitemap(html, '<urlset></urlset>'), ['sitemap.xml is not a sitemap urlset', 'sitemap.xml lists no pages']);
  assert.deepEqual(checkSitemap(html, urlset(SITE).replace('</urlset>', '')), ['sitemap.xml is not a sitemap urlset']);
  assert.deepEqual(checkSitemap(html, urlset(SITE, SITE)), [`sitemap.xml duplicate ${SITE}`]);
  assert.deepEqual(checkSitemap(html, urlset(SITE).replace('</loc>', '</loc><lastmod>soon</lastmod>')), ['sitemap.xml invalid lastmod soon']);
  for (const loc of [`${SITE}nope.html`, `${SITE}../build.mjs`, 'https://example.invalid/index.html']) {
    assert.deepEqual(checkSitemap(html, urlset(loc)), [`sitemap.xml lists missing page ${loc}`]);
  }
});

test('planted missing sitemap links fail check-seo', () => {
  assert.equal(checkSitemapLinks('samples/index.html', '<a href="sitemap.xml">sitemap.xml</a>').length, 2);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'govsut-sitemap-'));
  fs.mkdirSync(path.join(dir, 'documents/html'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'docs/seo'), { recursive: true });
  fs.mkdirSync(path.join(dir, '.github'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'docs/seo/keywords.md'), '');
  fs.writeFileSync(path.join(dir, 'README.md'), '');
  fs.writeFileSync(path.join(dir, '.github/repo-metadata.json'), '{}');
  fs.writeFileSync(path.join(dir, 'documents/html/index.html'), '<html><head><title>Home</title></head><body><h1>Home</h1></body></html>');
  fs.writeFileSync(path.join(dir, 'documents/html/sitemap.xml'), urlset(SITE));
  const r = spawnSync(process.execPath, [path.join(root, 'scripts/check-seo.mjs'), `--root=${dir}`], { encoding: 'utf8', timeout: 30000 });
  assert.equal(r.status, 1);
  for (const want of ['README missing sitemap.xml link', 'index.html: missing sitemap head link', 'index.html: missing visible sitemap.xml link']) {
    assert.ok(r.stderr.includes(want), want);
  }
  fs.rmSync(dir, { recursive: true, force: true });
});
