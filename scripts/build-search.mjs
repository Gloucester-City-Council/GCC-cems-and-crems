// Builds pagefind/, the browser search index used by the search page.
//
// Run:  npm install && npm run build:search
//
// The index reads the <main> element of each page and nothing else, so the menu, footer and
// display settings panel never appear in search results. The retrieval chunks for AI tools
// (rag/) are built by scripts/build-meta.mjs.

import fs from 'node:fs';
import path from 'node:path';
import * as pagefind from 'pagefind';

const ROOT = process.cwd();
const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'rag.config.json'), 'utf8'));
const STAGE = path.join(ROOT, '.search-stage');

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

// Stage only the pages, so the index never sees node_modules or the build folders.
fs.rmSync(STAGE, { recursive: true, force: true });
for (const rel of listPages(ROOT).sort()) {
  const dest = path.join(STAGE, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(path.join(ROOT, rel), dest);
}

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

console.log(`Pagefind pages: ${added.page_count}`);
