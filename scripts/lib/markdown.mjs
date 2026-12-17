// Turns page HTML into clean Markdown, for the .md copies of pages and for the retrieval chunks.

import TurndownService from 'turndown';
import gfmPlugin from 'turndown-plugin-gfm';
import { clean } from './util.mjs';

export const turndown = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced', emDelimiter: '_' });
turndown.use(gfmPlugin.gfm);
turndown.remove(['script', 'style', 'svg', 'form', 'dialog']);

export function tidy(md) {
  return md
    .replace(/^(\s*)-   /gm, '$1- ')
    .replace(/^(\s*)(\d+)\.  /gm, '$1$2. ')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const toMarkdown = (html) => tidy(turndown.turndown(html));

// Things that are not content: page navigation, the back-to-top link, map placeholders, icons.
export const NOT_CONTENT = 'nav.otp, .back-to-top-wrap, .page-end, .map-slot, [aria-hidden="true"], .otp-label, script, form, dialog, svg';

// Rewrites links and images to full addresses, and flattens cards and gallery items so the
// Markdown reads as a sentence: [label](url): description (file note).
export function prepare(doc, root, pageUrl, { captionsToText = true } = {}) {
  const abs = (h) => new URL(h, pageUrl).toString();
  root.querySelectorAll(NOT_CONTENT).forEach((e) => e.remove());
  root.querySelectorAll('a.gallery-item').forEach((a) => {
    const img = doc.createElement('img');
    img.setAttribute('src', a.getAttribute('href'));
    img.setAttribute('alt', a.querySelector('img')?.getAttribute('alt') || '');
    const cap = doc.createElement('p');
    cap.textContent = clean(a.querySelector('.gallery-caption')?.textContent);
    a.replaceWith(img, cap);
  });
  root.querySelectorAll('a.start-card, a.link-row, a.card-link').forEach((a) => {
    const label = clean(a.querySelector('h3, .link-row-label, .card-link-label')?.textContent);
    const desc = clean(a.querySelector('p, .link-row-desc, .card-link-desc')?.textContent);
    const meta = clean(a.querySelector('.link-row-meta')?.textContent);
    if (!label) return;
    a.textContent = label;
    const rest = [desc, meta && `(${meta})`].filter(Boolean).join(' ');
    if (rest) a.after(doc.createTextNode(': ' + rest));
  });
  root.querySelectorAll('[href]').forEach((e) => {
    const h = e.getAttribute('href');
    if (h.startsWith('#')) e.setAttribute('href', pageUrl + h);
    else if (!/^(tel:|mailto:)/.test(h)) e.setAttribute('href', abs(h));
  });
  root.querySelectorAll('[src]').forEach((e) => e.setAttribute('src', abs(e.getAttribute('src'))));
  if (captionsToText) root.querySelectorAll('table caption').forEach((c) => captionToText(doc, c));
}

export function captionToText(doc, caption) {
  const p = doc.createElement('p');
  p.innerHTML = '<strong></strong>';
  p.firstChild.textContent = clean(caption.textContent);
  caption.closest('table').before(p);
  caption.remove();
}
