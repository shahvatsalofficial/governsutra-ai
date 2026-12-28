#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Headless visual contract: 390 and 1440, light and dark, axe, overflow, screenshots.
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pageProblems } from './page-contract.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const HTML = join(ROOT, 'documents/html');
const OUT = join(ROOT, 'artifacts', 'visual');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
};
const PAGES = ['index.html', 'faq-what.html', 'compare.html', '11-roadmap-and-faq.html'];

function startServer() {
  const server = createServer((req, res) => {
    const url = decodeURIComponent((req.url || '/').split('?')[0]);
    const rel = url === '/' ? '/index.html' : url;
    const file = normalize(join(HTML, rel.replace(/^\//, '')));
    if (!file.startsWith(HTML)) {
      res.writeHead(404);
      res.end('missing');
      return;
    }
    try {
      const body = readFileSync(file);
      res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end('missing');
    }
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

const tools = createRequire(join(ROOT, '.github/ci-tools/package.json'));
let playwright;
try {
  playwright = tools('playwright');
} catch {
  console.error('playwright is required: npm ci --prefix .github/ci-tools --ignore-scripts');
  process.exit(1);
}

mkdirSync(OUT, { recursive: true });
const errors = [];
for (const name of PAGES) {
  if (!existsSync(join(HTML, name))) errors.push(`missing ${name}`);
}

const server = await startServer();
const { port } = server.address();
const browser = await playwright.chromium.launch({ headless: true });
let axeSrc = null;
try {
  axeSrc = readFileSync(tools.resolve('axe-core/axe.min.js'), 'utf8');
} catch {
  errors.push('axe-core is required for the accessibility check');
}

try {
  for (const theme of ['light', 'dark']) {
    for (const width of [390, 1440]) {
      for (const name of PAGES) {
        const page = await browser.newPage({
          viewport: { width, height: 900 },
          colorScheme: theme,
        });
        page.setDefaultTimeout(15000);
        await page.addInitScript((t) => {
          try { localStorage.setItem('gs-theme', t); } catch { /* blocked */ }
        }, theme);
        await page.goto(`http://127.0.0.1:${port}/${name}`, { waitUntil: 'load', timeout: 15000 });
        console.error(`checked ${name} ${theme} ${width}`);
        await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
        const metrics = await page.evaluate((viewport) => ({
          viewport,
          scrollWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
          h1Count: document.querySelectorAll('h1').length,
        }), width);
        errors.push(...pageProblems(metrics).map((p) => `${name} ${theme} ${width}: ${p}`));
        await page.screenshot({ path: join(OUT, `${name.replace('.html', '')}-${theme}-${width}.png`), fullPage: false });
        if (axeSrc) {
          await page.addScriptTag({ content: axeSrc });
          const result = await page.evaluate(async () => window.axe.run());
          const bad = (result.violations || []).filter((v) => v.impact === 'serious' || v.impact === 'critical');
          if (bad.length) errors.push(`${name} ${theme} ${width}: axe ${bad.map((v) => v.id).join(',')}`);
        }
        await page.close();
      }
    }
  }

  const planted = await browser.newPage({ viewport: { width: 390, height: 900 } });
  await planted.setContent('<main><h1 style="width:900px">x</h1></main>');
  const plantedMetrics = await planted.evaluate(() => ({
    viewport: 390,
    scrollWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
    h1Count: document.querySelectorAll('h1').length,
  }));
  if (!pageProblems(plantedMetrics).includes('overflow')) errors.push('planted overflow not detected');
  await planted.close();
} finally {
  await browser.close();
  server.close();
}

writeFileSync(join(OUT, 'visual-browser.json'), JSON.stringify({
  viewports: [390, 1440],
  themes: ['light', 'dark'],
  pages: PAGES,
  errors,
  ok: errors.length === 0,
}, null, 2) + '\n');

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log('visual browser ok: 390/1440 light/dark screenshots and axe');
