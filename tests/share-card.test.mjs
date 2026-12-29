// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CARD_SOURCE, HEIGHT, HOME_CARD, WIDTH, cardPath, cardTitle, checkShareCard, decodePng, encodePng, loadCardKit, pngSize, renderCard, wrapTitle } from '../scripts/share-card.mjs';
import { checkSeo } from '../scripts/check-seo.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://shahvatsalofficial.github.io/governsutra-ai/';
const kit = loadCardKit(root);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'govsut-card-'));
const tags = (card) => `<meta property="og:image" content="${SITE}${card}"><meta name="twitter:image" content="${SITE}${card}">`;

test('every built page has its own share card', () => {
  const html = path.join(root, 'documents/html');
  const pages = [...fs.readdirSync(html).filter((f) => f.endsWith('.html') && !f.startsWith('google')), 'samples/index.html'];
  const seen = new Set();
  for (const page of pages) {
    assert.deepEqual(checkShareCard(html, SITE, page, fs.readFileSync(path.join(html, page), 'utf8')), []);
    seen.add(cardPath(page));
  }
  assert.equal(seen.size, pages.length);
  assert.equal(cardPath('index.html'), HOME_CARD);
  assert.equal(cardPath('samples/index.html'), 'cards/samples-index.png');
});

test('cards are deterministic and differ by title', () => {
  const a = renderCard(kit, 'Architecture | GovernSutra AI');
  assert.ok(a.equals(renderCard(kit, 'Architecture')));
  assert.ok(!a.equals(renderCard(kit, 'Glossary')));
  const decoded = decodePng(a);
  assert.equal(decoded.width, WIDTH);
  assert.equal(decoded.height, HEIGHT);
  assert.ok(decoded.palette.equals(kit.template.palette));
  assert.ok(decodePng(fs.readFileSync(path.join(root, 'documents/html/cards/03-architecture.png'))).pixels.equals(decoded.pixels));
});

test('titles are normalised and wrapped inside the card', () => {
  assert.equal(cardTitle('Wait… “now” — ok✓ | GovernSutra AI'), 'Wait... "now" - ok');
  assert.deepEqual(wrapTitle(kit, 'Glossary'), ['Glossary']);
  const long = wrapTitle(kit, 'word '.repeat(40));
  assert.equal(long.length, 3);
  assert.ok(long[2].endsWith('...'));
  const solid = wrapTitle(kit, 'W'.repeat(30));
  assert.ok(solid.length > 1);
  assert.equal(solid.join(''), 'W'.repeat(30));
  const full = wrapTitle(kit, 'W'.repeat(200));
  assert.ok(full[2].endsWith('...'));
  assert.equal(pngSize(renderCard(kit, 'word '.repeat(40))).width, WIDTH);
});

test('planted bad share card sources fail', () => {
  assert.throws(() => decodePng(Buffer.from('nope')), /not a PNG/);
  const dir = tmp();
  const src = path.join(dir, CARD_SOURCE);
  fs.mkdirSync(src, { recursive: true });
  assert.throws(() => loadCardKit(dir), /missing/);
  for (const f of ['template.png', 'atlas.png', 'atlas.json']) fs.copyFileSync(path.join(root, CARD_SOURCE, f), path.join(src, f));
  fs.writeFileSync(path.join(src, 'atlas.json'), JSON.stringify({ advance: [1] }));
  assert.throws(() => loadCardKit(dir), /atlas is invalid/);
  fs.writeFileSync(path.join(src, 'atlas.json'), '{}');
  assert.throws(() => loadCardKit(dir), /atlas is invalid/);
  fs.copyFileSync(path.join(src, 'template.png'), path.join(src, 'atlas.png'));
  assert.throws(() => loadCardKit(dir), /atlas is invalid/);
  const pal = Buffer.alloc(3);
  for (const bad of [encodePng(2, 2, Buffer.alloc(4), pal), encodePng(WIDTH, 2, Buffer.alloc(WIDTH * 2), pal), encodePng(WIDTH, HEIGHT, Buffer.alloc(WIDTH * HEIGHT))]) {
    fs.writeFileSync(path.join(src, 'template.png'), bad);
    assert.throws(() => loadCardKit(dir), /template must be/);
  }
  fs.rmSync(dir, { recursive: true, force: true });
});

test('planted wrong or missing share cards fail', () => {
  const dir = tmp();
  const card = cardPath('a.html');
  assert.equal(checkShareCard(dir, SITE, 'a.html', tags(HOME_CARD)).length, 3);
  fs.mkdirSync(path.join(dir, 'cards'));
  fs.writeFileSync(path.join(dir, card), 'not a png');
  assert.match(checkShareCard(dir, SITE, 'a.html', tags(card))[0], /not a 1200x630 PNG/);
  fs.writeFileSync(path.join(dir, card), encodePng(WIDTH, 2, Buffer.alloc(WIDTH * 2)));
  assert.match(checkShareCard(dir, SITE, 'a.html', tags(card))[0], /not a 1200x630 PNG/);
  fs.writeFileSync(path.join(dir, card), renderCard(kit, 'A'));
  assert.deepEqual(checkShareCard(dir, SITE, 'a.html', tags(card)), []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('planted brand page without SEO tags fails check-seo', () => {
  const dir = tmp();
  const html = path.join(dir, 'documents/html');
  fs.mkdirSync(html, { recursive: true });
  fs.mkdirSync(path.join(dir, 'docs/seo'), { recursive: true });
  fs.mkdirSync(path.join(dir, '.github'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'docs/seo/keywords.md'), '');
  fs.writeFileSync(path.join(dir, 'README.md'), '');
  fs.writeFileSync(path.join(dir, '.github/repo-metadata.json'), '{}');
  fs.copyFileSync(path.join(root, 'docs/brand/brand-kit.html'), path.join(html, 'brand.html'));
  const ld = JSON.stringify({ '@graph': [{ '@type': 'FAQPage', mainEntity: [{ name: 'Hidden?', acceptedAnswer: { text: 'Hidden.' } }, null] }] });
  fs.writeFileSync(path.join(html, 'index.html'), `<html><head><title>A</title><meta name="description" content="Same"><script type="application/ld+json">${ld}</script></head><body><h1>A</h1></body></html>`);
  fs.writeFileSync(path.join(html, 'compare.html'), '<html><head><title>B</title><meta name="description" content="Same"></head><body><h1>B</h1></body></html>');
  const { errors } = checkSeo(dir);
  for (const want of ['brand.html: missing description', 'brand.html: missing canonical', 'brand.html: missing JSON-LD', 'brand.html: missing og:image', 'brand.html: missing share card cards/brand.png', 'index.html: duplicate description', 'index.html: FAQ JSON-LD question not visible', 'compare.html missing link back home']) {
    assert.ok(errors.includes(want), `${want}: ${errors.join(', ')}`);
  }
  fs.rmSync(dir, { recursive: true, force: true });
});
