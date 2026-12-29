#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkBuiltVerification, loadVerification } from './site-verification.mjs';
import { checkShareCard } from './share-card.mjs';

const DEFAULT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://shahvatsalofficial.github.io/governsutra-ai/';
const decode = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

function walk(dir, acc = []) {
  if (!existsSync(dir)) return acc;
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, name.name);
    if (name.isDirectory()) walk(p, acc);
    else if (name.name.endsWith('.html')) acc.push(p);
  }
  return acc;
}

export function checkSitemap(htmlDir, sitemap) {
  const errors = [];
  if (!sitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">') || !sitemap.trimEnd().endsWith('</urlset>')) errors.push('sitemap.xml is not a sitemap urlset');
  for (const [, date] of sitemap.matchAll(/<lastmod>([^<]*)<\/lastmod>/g)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.push(`sitemap.xml invalid lastmod ${date}`);
  }
  const seen = new Set();
  for (const [, loc] of sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)) {
    if (seen.has(loc)) errors.push(`sitemap.xml duplicate ${loc}`);
    seen.add(loc);
    const file = loc.slice(SITE.length) || 'index.html';
    if (!loc.startsWith(SITE) || file.includes('..') || !existsSync(join(htmlDir, file))) errors.push(`sitemap.xml lists missing page ${loc}`);
  }
  if (!seen.size) errors.push('sitemap.xml lists no pages');
  return errors;
}

export function checkSitemapLinks(name, html) {
  const href = name.includes('/') ? '../sitemap.xml' : 'sitemap.xml';
  const errors = [];
  if (!html.includes(`<link rel="sitemap" type="application/xml" title="Sitemap" href="${href}">`)) errors.push(`${name}: missing sitemap head link`);
  if (!html.includes(`<a href="${href}">sitemap.xml</a>`)) errors.push(`${name}: missing visible sitemap.xml link`);
  return errors;
}

export function checkSeo(root = DEFAULT_ROOT) {
  const ROOT = resolve(root);
  const HTML = join(ROOT, 'documents/html');
  const errors = [];
  const titles = new Map();
  const descs = new Set();

  if (!existsSync(HTML)) errors.push('missing documents/html; run docs:build');
  const pages = walk(HTML);
  const sitemap = existsSync(join(HTML, 'sitemap.xml')) ? readFileSync(join(HTML, 'sitemap.xml'), 'utf8') : '';
  if (!sitemap) errors.push('missing sitemap.xml');
  else errors.push(...checkSitemap(HTML, sitemap));
  if (!existsSync(join(HTML, 'robots.txt'))) errors.push('missing robots.txt');
  if (!existsSync(join(HTML, '404.html'))) errors.push('missing 404.html');

  const keys = readFileSync(join(ROOT, 'docs/seo/keywords.md'), 'utf8');
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  if (!readme.includes(`${SITE}sitemap.xml`)) errors.push('README missing sitemap.xml link');
  const about = JSON.parse(readFileSync(join(ROOT, '.github/repo-metadata.json'), 'utf8')).description ?? '';
  const home = existsSync(join(HTML, 'index.html')) ? readFileSync(join(HTML, 'index.html'), 'utf8') : '';
  for (const line of keys.split('\n')) {
    const m = /^- (.+)$/.exec(line.trim());
    if (!m) continue;
    const phrase = m[1].toLowerCase();
    if (!readme.toLowerCase().includes(phrase) && !home.toLowerCase().includes(phrase) && !about.toLowerCase().includes(phrase)) {
      errors.push(`keyword missing from README, About or home: ${m[1]}`);
    }
  }

  const verification = loadVerification(ROOT);
  const verificationFile = verification.errors.length ? '' : verification.googleFile;
  errors.push(...checkBuiltVerification(ROOT, HTML, home));

  for (const file of pages) {
    const name = relative(HTML, file).replaceAll('\\', '/');
    if (name === verificationFile || name.startsWith('samples/audit/') || name.startsWith('samples/demo/')) continue;
    const html = readFileSync(file, 'utf8');
    const title = decode(/<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '');
    const desc = decode(/<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? '');
    const h1 = [...html.matchAll(/<h1[\s>]/g)].length;
    if (!title) errors.push(`${name}: missing title`);
    if (title.length > 60) errors.push(`${name}: title over 60 (${title.length})`);
    if (!desc) errors.push(`${name}: missing description`);
    if (desc.length > 155) errors.push(`${name}: description over 155 (${desc.length})`);
    if (!html.includes('rel="canonical"')) errors.push(`${name}: missing canonical`);
    if (!html.includes(`rel="canonical" href="${SITE}`)) errors.push(`${name}: canonical host mismatch`);
    if (h1 !== 1) errors.push(`${name}: h1 count ${h1}`);
    if (titles.has(title)) errors.push(`${name}: duplicate title ${title}`);
    titles.set(title, name);
    if (desc && descs.has(desc)) errors.push(`${name}: duplicate description`);
    descs.add(desc);
    if (/<img\b(?![^>]*\balt=)/i.test(html)) errors.push(`${name}: image missing alt`);
    if (name !== '404.html' && /noindex/i.test(html)) errors.push(`${name}: noindex on a real page`);
    if (!html.includes('application/ld+json')) errors.push(`${name}: missing JSON-LD`);
    if (!html.includes('SoftwareApplication')) errors.push(`${name}: missing SoftwareApplication JSON-LD`);
    if (!html.includes('BreadcrumbList')) errors.push(`${name}: missing BreadcrumbList JSON-LD`);
    if (!html.includes('og:image')) errors.push(`${name}: missing og:image`);
    if (!html.includes('twitter:card')) errors.push(`${name}: missing twitter card`);
    errors.push(...checkShareCard(HTML, SITE, name, html));
    errors.push(...checkSitemapLinks(name, html));
    const ld = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)?.[1];
    if (ld) {
      try {
        const data = JSON.parse(ld);
        const graph = Array.isArray(data['@graph']) ? data['@graph'] : [data];
        const app = graph.find((n) => n['@type'] === 'SoftwareApplication');
        if (!app) errors.push(`${name}: JSON-LD missing SoftwareApplication node`);
        else {
          for (const key of ['name', 'applicationCategory', 'operatingSystem', 'license', 'codeRepository']) {
            if (!app[key]) errors.push(`${name}: SoftwareApplication missing ${key}`);
          }
          if (!app.offers || app.offers.price !== '0') errors.push(`${name}: SoftwareApplication offers must be free`);
        }
        const faq = graph.find((n) => n['@type'] === 'FAQPage');
        if (faq) {
          const visible = decode(html.split('</head>').slice(1).join('</head>'));
          for (const q of faq.mainEntity ?? []) {
            const text = q?.acceptedAnswer?.text ?? '';
            if (text && !visible.includes(text)) errors.push(`${name}: FAQ JSON-LD text not visible`);
            if (q?.name && !visible.includes(q.name)) errors.push(`${name}: FAQ JSON-LD question not visible`);
          }
        }
      } catch {
        errors.push(`${name}: JSON-LD is not valid JSON`);
      }
    }
    if (name === '11-roadmap-and-faq.html' || name.startsWith('faq-')) {
      if (!html.includes('"@type":"FAQPage"')) errors.push(`${name}: missing FAQPage JSON-LD`);
    }
    for (const m of html.matchAll(/\shref="([^"]*)"/g)) {
      const href = m[1];
      if (/^(https?:|mailto:|#$|data:)/.test(href) || href === '') continue;
      const file = href.split('#')[0];
      if (!file) continue;
      const target = resolve(dirname(join(HTML, name)), file);
      if (!existsSync(target)) errors.push(`${name}: broken internal link ${href}`);
    }
    const loc = name === 'index.html' ? SITE : SITE + name;
    if (name !== '404.html' && sitemap && !sitemap.includes(`<loc>${loc}</loc>`)) errors.push(`${name}: missing from sitemap`);
    const bytes = statSync(file).size;
    const imgBytes = [...html.matchAll(/<img\b[^>]*>/gi)].length * 0;
    if (bytes - imgBytes > 300 * 1024) errors.push(`${name}: page weight ${bytes} over 300KB`);
  }

  if (home) {
    for (const href of ['benchmarks.html', 'compare.html', '03-architecture.html', '11-roadmap-and-faq.html']) {
      if (!home.includes(`href="${href}"`)) errors.push(`home missing link ${href}`);
      const back = join(HTML, href);
      if (!existsSync(back) || !readFileSync(back, 'utf8').includes('href="index.html"')) errors.push(`${href} missing link back home`);
    }
    if (!home.includes('EvalSutra')) errors.push('home missing Sutra family link');
  }
  return { errors, pages: titles.size };
}

const self = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === resolve(self)) {
  const argRoot = process.argv.find((a) => a.startsWith('--root='));
  const { errors, pages } = checkSeo(argRoot ? argRoot.slice(7) : DEFAULT_ROOT);
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  console.log(`seo ok: ${pages} pages`);
}
