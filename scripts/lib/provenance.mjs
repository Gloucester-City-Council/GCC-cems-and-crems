// When each page last changed in substance, and a release identifier for the whole set.
//
// provenance.json holds a content fingerprint and a date for every page. A page's date moves
// only when its fingerprint changes: its visible text, link targets or images, not its markup.
// The first time a page is seen, its date is read from git history when that is available.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { JSDOM } from 'jsdom';
import { contentFingerprint, sha256 } from './util.mjs';

function git(root, args) {
  try { return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }); }
  catch { return null; }
}

// The date the page's current content first appeared, from git history.
function dateFromHistory(root, rel, current) {
  const log = git(root, ['log', '--format=%H%x09%cs', '--', rel]);
  if (!log) return null;
  const commits = log.trim().split('\n').filter(Boolean).map((l) => l.split('\t'));
  if (!commits.length) return null;
  let date = null;
  for (const [hash, day] of commits) {
    const html = git(root, ['show', `${hash}:${rel}`]);
    if (html === null) break;
    if (contentFingerprint(new JSDOM(html).window.document) !== current) break;
    date = day;
  }
  return date;
}

export function provenance({ root, pages, today, reviews = {}, extraInputs = [] }) {
  const file = path.join(root, 'provenance.json');
  const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { pages: {} };
  const shallow = (git(root, ['rev-parse', '--is-shallow-repository']) || '').trim() === 'true';
  const out = {};
  for (const p of pages) {
    const fingerprint = contentFingerprint(p.doc);
    const prev = old.pages[p.key || '/'];
    let dateModified;
    if (prev && prev.fingerprint === fingerprint) dateModified = prev.dateModified;
    else if (!prev && !shallow) dateModified = dateFromHistory(root, p.rel, fingerprint) || today;
    else dateModified = today;
    const review = reviews[p.key || '/'];
    out[p.key || '/'] = { fingerprint, dateModified, ...(review ? { lastReviewed: review.date, reviewedBy: review.by } : {}) };
  }
  const keys = Object.keys(out).sort();
  const latest = keys.map((k) => out[k].dateModified).sort().pop();
  const hash = sha256(keys.map((k) => k + ' ' + out[k].fingerprint).join('\n') + '\n' + extraInputs.join('\n')).slice(0, 10);
  const release = `${latest}.${hash}`;
  const ledger = {
    _readme: 'Built by scripts/build-meta.mjs. A page\'s dateModified changes only when its content fingerprint does. Commit this file.',
    release,
    pages: Object.fromEntries(keys.map((k) => [k, { fingerprint: out[k].fingerprint, dateModified: out[k].dateModified }])),
  };
  const text = JSON.stringify(ledger, null, 2) + '\n';
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) fs.writeFileSync(file, text);
  return { byKey: (k) => out[k || '/'], release, latest };
}
