// Builds the two search outputs from the finished HTML pages.
//
//   rag/chunks.jsonl   one record per chunk of page text, for AI retrieval
//   rag/pages.json     one record per page
//   pagefind/          the browser search index used by the search page
//
// Run:  npm install && npm run build:search
//
// Both outputs read the <main> element of each page and nothing else, so the
// menu, footer and display settings panel never appear in search results.
// Short sections are merged into a neighbour, never dropped.

import fs from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import * as pagefind from 'pagefind';

const ROOT = process.cwd();
const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'rag.config.json'), 'utf8'));
const MAX = config.chunk.maxTokens;
const MIN = config.chunk.minTokens;
const STAGE = path.join(ROOT, '.search-stage');

// A cheap token estimate (about 1.3 tokens per word). Good enough for sizing chunks.
const tokens = (s) => Math.ceil(s.split(/\s+/).filter(Boolean).length * 1.3);
const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();

function listPages(dir, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) {
      if (config.skipDirs.includes(e.name) && !rel) continue;
      out.push(...listPages(path.join(dir, e.name), r));
    } else if (e.name.endsWith('.html') && !config.skipFiles.includes(r)) {
      out.push(r);
    }
  }
  return out;
}

function pageUrl(rel) {
  const p = rel === 'index.html' ? '' : rel.replace(/index\.html$/, '');
  return new URL(p, config.baseUrl).toString();
}

// Split <main> into sections at each h2 or h3. Each section keeps the id of its heading
// so a chunk can link straight to it.
function sections(main, pageTitle) {
  const out = [];
  let cur = { heading: pageTitle, anchor: '', parts: [] };
  const push = () => {
    const text = clean(cur.parts.join(' '));
    if (text) out.push({ heading: cur.heading, anchor: cur.anchor, text });
  };
  const walk = (node) => {
    for (const el of node.children) {
      if (/^H[23]$/.test(el.tagName)) {
        push();
        cur = { heading: clean(el.textContent), anchor: el.id || '', parts: [] };
      } else if (el.children.length && !/^(P|LI|TD|TH|H1|H4|H5|H6|DT|DD|FIGCAPTION)$/.test(el.tagName)) {
        walk(el);
      } else if (!el.closest('[hidden]') && !/^(SCRIPT|STYLE|NAV)$/.test(el.tagName)) {
        const t = clean(el.textContent);
        if (t) cur.parts.push(t.endsWith('.') || t.endsWith(':') || /^H\d$/.test(el.tagName) ? t : t + '.');
      }
    }
  };
  walk(main);
  push();
  return out;
}

// Merge sections that are under MIN tokens into the previous one (or the next, for the first),
// then split any that are over MAX at sentence boundaries.
function chunk(secs) {
  const merged = [];
  for (const s of secs) {
    const prev = merged[merged.length - 1];
    if (prev && tokens(prev.text) < MIN) {
      prev.text += ' ' + s.heading + '. ' + s.text;
    } else if (prev && tokens(s.text) < MIN) {
      prev.text += ' ' + s.heading + '. ' + s.text;
    } else merged.push({ ...s });
  }
  const out = [];
  for (const s of merged) {
    if (tokens(s.text) <= MAX) { out.push(s); continue; }
    const sentences = s.text.split(/(?<=[.!?])\s+/);
    let buf = '';
    for (const sent of sentences) {
      if (buf && tokens(buf + ' ' + sent) > MAX) { out.push({ ...s, text: buf }); buf = sent; }
      else buf = buf ? buf + ' ' + sent : sent;
    }
    if (buf) out.push({ ...s, text: buf });
  }
  return out;
}

const files = listPages(ROOT).sort();
const pages = [];
const records = [];

// Stage only the pages, so the index never sees node_modules or the build folders.
fs.rmSync(STAGE, { recursive: true, force: true });
for (const rel of files) {
  const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const dom = new JSDOM(html);
  const doc = dom.window.document;
  const main = doc.querySelector('main');
  if (!main) { console.warn('No <main>, skipped:', rel); continue; }
  const h1 = clean(doc.querySelector('h1')?.textContent);
  const title = clean(doc.querySelector('title')?.textContent) || h1;
  const url = pageUrl(rel);
  const lede = clean(doc.querySelector('.lede')?.textContent);
  const chunks = chunk(sections(main, h1 || title));
  if (!chunks.length) { console.warn('No text, skipped:', rel); continue; }
  pages.push({ url, title, source_path: rel, lede, chunkCount: chunks.length });
  chunks.forEach((c, i) => records.push({
    id: `${url}#chunk=${i}`, url, title, heading: c.heading,
    anchor_url: c.anchor ? `${url}#${c.anchor}` : url,
    source_path: rel, chunk_index: i, token_estimate: tokens(c.text), text: c.text
  }));
  const dest = path.join(STAGE, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, html);
}

fs.mkdirSync(path.join(ROOT, 'rag'), { recursive: true });
const LS = String.fromCharCode(0x2028), PS = String.fromCharCode(0x2029);
fs.writeFileSync(path.join(ROOT, 'rag/chunks.jsonl'),
  records.map((r) => JSON.stringify(r).split(LS).join('').split(PS).join('')).join('\n') + '\n');
fs.writeFileSync(path.join(ROOT, 'rag/pages.json'), JSON.stringify(pages, null, 2) + '\n');

// Pagefind index for the browser. It reads <main> only, and indexes sections by heading.
const { index } = await pagefind.createIndex({ rootSelector: 'main', forceLanguage: 'en' });
const added = await index.addDirectory({ path: STAGE, glob: '**/index.html' });
if (added.errors.length) { console.error(added.errors); process.exit(1); }
fs.rmSync(path.join(ROOT, 'pagefind'), { recursive: true, force: true });
const written = await index.writeFiles({ outputPath: path.join(ROOT, 'pagefind') });
if (written.errors.length) { console.error(written.errors); process.exit(1); }
await pagefind.close();
// The search page uses the plain API, so the ready-made search boxes are not needed.
for (const f of fs.readdirSync(path.join(ROOT, 'pagefind'))) {
  if (/^pagefind-(component-ui|modular-ui|ui|highlight)\./.test(f)) fs.rmSync(path.join(ROOT, 'pagefind', f));
}
fs.rmSync(STAGE, { recursive: true, force: true });

console.log(`Pages: ${pages.length}  Chunks: ${records.length}  Pagefind pages: ${added.page_count}`);
