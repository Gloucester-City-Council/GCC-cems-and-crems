// Small helpers shared by the build scripts.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
// For comparing page text with quotes: same spacing, straight quotes.
export const norm = (s) => clean(s).replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"');
export const slug = (s) => norm(s).toLowerCase().replace(/'/g, '').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const money = (n) => '£' + Number(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// A cheap token estimate (about 1.3 tokens per word). Good enough for sizing chunks.
export const tokens = (s) => Math.ceil(String(s).split(/\s+/).filter(Boolean).length * 1.3);

export const SKIP_DIRS = ['node_modules', '.git', '.github', '.search-stage', 'pagefind', 'rag', 'scripts', 'assets', 'img', 'fonts', 'vocab'];

export function listPages(root, dir = root, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) {
      if (!rel && SKIP_DIRS.includes(e.name)) continue;
      out.push(...listPages(root, path.join(dir, e.name), r));
    } else if (e.name.endsWith('.html')) out.push(r);
  }
  return out.sort();
}

// The parts of a page that carry its meaning: visible text of <main>, link targets and image
// descriptions. Markup, classes and ids are left out, so tidying the HTML does not count as a change.
export function contentFingerprint(doc) {
  const main = doc.querySelector('main');
  if (!main) return '';
  const text = norm(main.textContent);
  const links = [...main.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')).join('\n');
  const alts = [...main.querySelectorAll('img')].map((i) => (i.getAttribute('alt') || '') + ' ' + (i.getAttribute('src') || '')).join('\n');
  return 'sha256:' + sha256(text + '\n--links--\n' + links + '\n--images--\n' + alts);
}
