// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Deterministic per-page share cards. docs:build draws each page title onto a baked template
// with a baked glyph atlas, so no browser or font is needed at build time.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync, inflateSync } from 'node:zlib';

export const CARD_SOURCE = 'documents/site/cards';
export const CARD_DIR = 'cards';
export const HOME_CARD = 'brand/social-card.png';
export const WIDTH = 1200;
export const HEIGHT = 630;
// Palette layout: 16 background shades, then 8 ink blends for each shade, then free colours.
export const SHADES = 16;
export const BLENDS = 8;
const LEFT = 88;
const MAX_WIDTH = WIDTH - LEFT * 2;
const AREA_TOP = 196;
const AREA_HEIGHT = 280;
const MAX_LINES = 3;
const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const FALLBACK = { '…': '...', '—': '-', '–': '-', '‘': "'", '’': "'", '“': '"', '”': '"', '·': '-' };

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

// 8-bit indexed PNG when a palette is given, otherwise 8-bit grayscale.
export function encodePng(width, height, pixels, palette) {
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) pixels.copy(raw, y * (width + 1) + 1, y * width, (y + 1) * width);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = palette ? 3 : 0;
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', ihdr),
    ...(palette ? [chunk('PLTE', palette)] : []),
    chunk('IDAT', deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export function pngSize(buf) {
  if (buf.length < 24 || !buf.subarray(0, 8).equals(SIGNATURE)) return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

// Reads only the PNG layout written by encodePng.
export function decodePng(buf) {
  const size = pngSize(buf);
  if (!size) throw new Error('share card source is not a PNG');
  const parts = {};
  for (let at = 8; at < buf.length;) {
    const length = buf.readUInt32BE(at);
    parts[buf.toString('ascii', at + 4, at + 8)] = buf.subarray(at + 8, at + 8 + length);
    at += length + 12;
  }
  const raw = inflateSync(parts.IDAT);
  const pixels = Buffer.alloc(size.width * size.height);
  for (let y = 0; y < size.height; y++) raw.copy(pixels, y * size.width, y * (size.width + 1) + 1, (y + 1) * (size.width + 1));
  return { ...size, pixels, palette: parts.PLTE };
}

export function cardPath(file) {
  if (file === 'index.html') return HOME_CARD;
  return `${CARD_DIR}/${file.replace(/\.html$/, '').replaceAll('/', '-')}.png`;
}

export function cardTitle(title) {
  const text = String(title).replace(/ \| GovernSutra AI$/, '');
  return [...text].map((c) => FALLBACK[c] ?? c).join('').replace(/[^\x20-\x7e]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function loadCardKit(root) {
  const dir = join(root, CARD_SOURCE);
  for (const f of ['template.png', 'atlas.png', 'atlas.json']) {
    if (!existsSync(join(dir, f))) throw new Error(`missing ${CARD_SOURCE}/${f}`);
  }
  const template = decodePng(readFileSync(join(dir, 'template.png')));
  const atlas = decodePng(readFileSync(join(dir, 'atlas.png')));
  const meta = JSON.parse(readFileSync(join(dir, 'atlas.json'), 'utf8'));
  if (template.width !== WIDTH || template.height !== HEIGHT || !template.palette) throw new Error('share card template must be a 1200x630 indexed PNG');
  if (atlas.palette || !Array.isArray(meta.advance) || meta.advance.length !== 95) throw new Error('share card atlas is invalid');
  return { template, atlas, meta };
}

const glyph = (c) => c.charCodeAt(0) - 32;
const measure = (kit, s) => [...s].reduce((w, c) => w + kit.meta.advance[glyph(c)], 0);

export function wrapTitle(kit, title) {
  const lines = [];
  let line = '';
  for (const word of cardTitle(title).split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (measure(kit, next) <= MAX_WIDTH) { line = next; continue; }
    if (line) lines.push(line);
    line = word;
    while (measure(kit, line) > MAX_WIDTH) {
      let n = line.length - 1;
      while (measure(kit, line.slice(0, n)) > MAX_WIDTH) n--;
      lines.push(line.slice(0, n));
      line = line.slice(n);
    }
  }
  lines.push(line);
  if (lines.length <= MAX_LINES) return lines;
  const kept = lines.slice(0, MAX_LINES);
  let last = kept[MAX_LINES - 1];
  while (measure(kit, `${last}...`) > MAX_WIDTH) last = last.slice(0, -1);
  kept[MAX_LINES - 1] = `${last.trimEnd()}...`;
  return kept;
}

export function renderCard(kit, title) {
  const { template, atlas, meta } = kit;
  const pixels = Buffer.from(template.pixels);
  const lines = wrapTitle(kit, title);
  const top = AREA_TOP + Math.floor((AREA_HEIGHT - lines.length * meta.lineHeight) / 2);
  lines.forEach((line, row) => {
    let x = LEFT;
    const y = top + row * meta.lineHeight;
    for (const c of line) {
      const g = glyph(c);
      const ax = (g % meta.columns) * meta.cellWidth;
      const ay = Math.floor(g / meta.columns) * meta.cellHeight;
      for (let gy = 0; gy < meta.cellHeight; gy++) {
        for (let gx = 0; gx < meta.cellWidth; gx++) {
          const level = Math.round((atlas.pixels[(ay + gy) * atlas.width + ax + gx] * BLENDS) / 255);
          if (!level) continue;
          const i = (y + gy) * WIDTH + x + gx - meta.pad;
          const shade = template.pixels[i];
          const next = SHADES + shade * BLENDS + level - 1;
          if (next > pixels[i]) pixels[i] = next;
        }
      }
      x += meta.advance[g];
    }
  });
  return encodePng(WIDTH, HEIGHT, pixels, template.palette);
}

export function checkShareCard(htmlDir, site, file, html) {
  const path = cardPath(file);
  const url = site + path;
  const errors = [];
  if (!html.includes(`<meta property="og:image" content="${url}">`)) errors.push(`${file}: og:image is not ${path}`);
  if (!html.includes(`<meta name="twitter:image" content="${url}">`)) errors.push(`${file}: twitter:image is not ${path}`);
  const built = join(htmlDir, path);
  if (!existsSync(built)) errors.push(`${file}: missing share card ${path}`);
  else {
    const size = pngSize(readFileSync(built));
    if (size?.width !== WIDTH || size.height !== HEIGHT) errors.push(`${file}: share card ${path} is not a 1200x630 PNG`);
  }
  return errors;
}
