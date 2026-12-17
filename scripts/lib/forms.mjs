// Each downloadable form on the forms page as a document in the graph: its format, real size,
// the service it belongs to, who usually fills it in, and any deadline the page states.

import fs from 'node:fs';
import path from 'node:path';
import { clean, norm, sha256 } from './util.mjs';

const TYPES = {
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.pdf': 'application/pdf',
};

export function readForms({ root, page, url, cfg, serviceId, visibleText, errors, review }) {
  const main = page.doc.querySelector('main');
  const docs = [];
  for (const a of main.querySelectorAll('a.link-row')) {
    const href = a.getAttribute('href');
    const ext = path.extname(href).toLowerCase();
    if (!TYPES[ext]) continue;
    const file = path.join(root, path.dirname(page.rel), href);
    if (!fs.existsSync(file)) { errors.push(`Form ${href} on ${page.rel} does not exist`); continue; }
    const bytes = fs.readFileSync(file);
    const name = clean(a.querySelector('.link-row-label')?.textContent).replace(/\s*\(opens in a new tab\)$/i, '');
    const desc = clean(a.querySelector('.link-row-desc')?.textContent);
    const meta = clean(a.querySelector('.link-row-meta')?.textContent);
    const section = clean(a.closest('.section')?.querySelector('h2')?.textContent);
    const shown = meta.match(/(\d+)\s*KB/i);
    if (shown && Math.abs(Number(shown[1]) - bytes.length / 1024) > 2) review.push(`Form "${name}": the page says ${shown[1]}KB, the file is ${Math.round(bytes.length / 1024)}KB`);
    const fill = desc.split(/(?<=\.)\s+/).find((s) => /fill/i.test(s));
    const service = cfg.sectionService?.[section];
    docs.push({
      name, file: path.relative(root, file), bytes: bytes.length, sha: sha256(bytes),
      node: {
        '@type': 'DigitalDocument',
        '@id': new URL(href, url).toString(),
        name,
        url: new URL(href, url).toString(),
        description: desc,
        encodingFormat: TYPES[ext],
        ...(service ? { about: { '@id': serviceId(service) } } : {}),
        ...(fill ? { 'gbs:completedBy': fill } : {}),
        isPartOf: { '@id': url + '#webpage' },
        genre: section,
      },
    });
  }
  // Deadlines the page states, attached to the forms they name.
  for (const d of cfg.deadlines || []) {
    if (!norm(visibleText(page.key)).includes(norm(d.quote))) { errors.push(`Form deadline: quote not found on ${page.key}: "${d.quote}"`); continue; }
    for (const n of d.forms) {
      const doc = docs.find((x) => norm(x.name) === norm(n));
      if (!doc) { errors.push(`Form deadline: no form "${n}" on ${page.key}`); continue; }
      doc.node['gbs:submissionDeadline'] = {
        '@type': 'gbs:SubmissionRequirement',
        description: d.quote,
        'gbs:minimumNotice': { '@type': 'QuantitativeValue', value: d.notice.value, unitText: d.notice.unit },
      };
    }
  }
  return docs;
}
