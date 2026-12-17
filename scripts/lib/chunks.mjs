// Retrieval chunks: one per section of a page, each with its own link.
//
// - A section starts at every h2, h3 or h4, and at every table with a caption, so each fee
//   table is its own chunk and links straight to the table.
// - The contact panel, related links and page navigation are left out. Sections whose text is
//   the same on several pages (such as "Paying" on the fee pages) are kept once, with a list of
//   the other pages they appear on.
// - Tables stay as Markdown tables. A long table is split by rows, and every part repeats the
//   caption, the header row and the note under the table.
// - Fee chunks start with the sentences that qualify the fees: the dates they apply, how VAT is
//   shown, and the section's opening sentence (for example "Prices for people aged 17 or over
//   include the medical referee fee..."). Each fee chunk lists the fees and rules it covers, by
//   their identifiers in the structured data.

import { JSDOM } from 'jsdom';
import { clean, norm, tokens } from './util.mjs';
import { prepare, toMarkdown, captionToText } from './markdown.mjs';

const CONTAINERS = new Set(['DIV', 'SECTION', 'ARTICLE', 'HEADER', 'MAIN']);

function segments(main, title) {
  const out = [];
  let h2 = null;
  let cur = { path: [], anchor: 'main', blocks: [] };
  out.push(cur);
  const start = (path, anchor, extra = {}) => { cur = { path, anchor, blocks: [], ...extra }; out.push(cur); };
  const walk = (node) => {
    for (const el of [...node.children]) {
      const t = el.tagName;
      if (t === 'H1') continue;
      if (t === 'H2') { h2 = clean(el.textContent); start([h2], el.id || cur.anchor); continue; }
      if (t === 'H3' || t === 'H4') { start([h2, clean(el.textContent)].filter(Boolean), el.id || cur.anchor); continue; }
      if (t === 'TABLE' && el.querySelector('caption')) {
        start([h2, clean(el.querySelector('caption').textContent)].filter(Boolean), el.id || cur.anchor, { table: el });
        cur.blocks.push(el);
        continue;
      }
      if (CONTAINERS.has(t) && !el.classList.contains('note')) { walk(el); continue; }
      cur.blocks.push(el);
    }
  };
  walk(main);
  return out.filter((s) => s.blocks.some((b) => clean(b.textContent) || b.tagName === 'IMG' || b.querySelector?.('img')));
}

// Split a table into parts of about `max` tokens, each repeating the caption and header row.
function tableParts(doc, table, max) {
  const rows = [...table.querySelectorAll('tbody tr')];
  const head = table.querySelector('thead')?.outerHTML || '';
  const caption = table.querySelector('caption')?.outerHTML || '';
  const groups = [];
  let buf = [];
  for (const r of rows) {
    buf.push(r);
    if (tokens(buf.map((x) => x.textContent).join(' ')) > max * 0.8) { groups.push(buf); buf = []; }
  }
  if (buf.length) groups.push(buf);
  return groups.map((rs) => {
    const box = doc.createElement('div');
    box.innerHTML = '<table>' + caption + head + '<tbody>' + rs.map((r) => r.outerHTML).join('') + '</tbody></table>';
    const c = box.querySelector('caption');
    if (c) captionToText(doc, c);
    return { html: box.innerHTML, rows: rs };
  });
}

export function buildChunks({ pages, feeByTable, prov, max, order }) {
  const records = [];
  const pagesOut = [];
  const seen = new Map();
  const sorted = [...pages].sort((a, b) => order(a.url) - order(b.url));
  for (const page of sorted) {
    const dom = new JSDOM(page.html);
    const doc = dom.window.document;
    const main = doc.querySelector('main');
    main.querySelectorAll('aside, nav.breadcrumbs').forEach((e) => e.remove());
    prepare(doc, main, page.url, { captionsToText: false });
    const title = page.title;
    const p = prov.byKey(page.key);
    let index = 0;
    const segs = segments(main, title);
    // Sentences that are attached to fee chunks as qualifiers are not repeated as chunks of their own.
    const qualifierText = norm(segs.map((s) => (s.table ? feeByTable(page.key, s.table.id) : null)).filter(Boolean).map((x) => [x.fp.intro, x.g.lead].join(' ')).join(' '));
    for (const seg of segs) {
      const group = seg.table ? feeByTable(page.key, seg.table.id) : null;
      // Body: every block of the section, with a long table split by rows.
      const pieces = [];
      const other = seg.blocks.filter((b) => b !== seg.table);
      const otherMd = other.map((b) => toMarkdown(b.outerHTML)).filter(Boolean).join('\n\n');
      if (seg.table) {
        const parts = tableParts(doc, seg.table, max);
        for (const part of parts) pieces.push({ md: [toMarkdown(part.html), otherMd].filter(Boolean).join('\n\n'), rows: part.rows });
      } else {
        // Split long text sections by block.
        let buf = [];
        for (const b of other) {
          const md = toMarkdown(b.outerHTML);
          if (!md) continue;
          if (buf.length && tokens(buf.join(' ') + ' ' + md) > max) { pieces.push({ md: buf.join('\n\n') }); buf = []; }
          buf.push(md);
        }
        if (buf.length) pieces.push({ md: buf.join('\n\n') });
      }
      pieces.forEach((piece, part) => {
        const body = piece.md.replace(/^!\[[^\]]*\]\([^)]*\)\s*$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
        if (!body) return;
        const key = norm(body);
        if (!seg.table && qualifierText && qualifierText.includes(key)) return;
        if (seen.has(key)) { seen.get(key).also_on.push(page.url + '#' + seg.anchor); return; }
        const anchorUrl = page.url + '#' + seg.anchor;
        const heading = seg.path.length ? seg.path[seg.path.length - 1] : title;
        const qualifiers = group ? [group.fp.intro, group.g.lead].filter(Boolean).join(' ') : '';
        const rowEls = piece.rows ? new Set(piece.rows.map((r) => clean(r.querySelector('th')?.textContent))) : null;
        const feeRows = group ? group.g.rows.filter((r) => !rowEls || rowEls.has(clean(r.name))) : [];
        // Statements elsewhere on the site that change what these fees mean, quoted word for word.
        const related = [];
        for (const r of feeRows) for (const { rule } of r.rules) {
          for (const e of rule.evidence) {
            if (e.page === page.key || e.quote.split(' ').length < 5 || norm(body).includes(norm(e.quote))) continue;
            const site = page.url.slice(0, page.url.length - page.key.length);
            const line = `- "${clean(e.quote)}" (source: ${site}${e.page})`;
            if (!related.some((x) => x.includes(clean(e.quote)))) related.push(line);
          }
          if (rule.type === 'Total' && !related.some((x) => x.startsWith('- Total'))) related.push(`- Total: the "${r.name}" row is the sum of the other rows in this table, not an extra charge.`);
        }
        const text = [
          [title, ...seg.path].join(' > ') + (pieces.length > 1 ? ` (part ${part + 1} of ${pieces.length})` : ''),
          'Source: ' + anchorUrl,
          ...(qualifiers ? ['Applies to these fees: ' + qualifiers] : []),
          '',
          body,
          ...(related.length ? ['', 'Related statements on this site:', ...related] : []),
        ].join('\n');
        const rec = {
          id: `${page.url}#chunk=${index}`,
          url: page.url,
          anchor_url: anchorUrl,
          title,
          heading,
          heading_path: seg.path,
          source_path: page.rel,
          chunk_index: index,
          token_estimate: tokens(text),
          date_modified: p.dateModified,
          content_fingerprint: p.fingerprint,
          ...(feeRows.length ? { fee_ids: feeRows.map((r) => r.offerId), rule_ids: [...new Set(feeRows.flatMap((r) => r.rules.map((x) => x.id)))] } : {}),
          also_on: [],
          text,
        };
        seen.set(key, rec);
        records.push(rec);
        index++;
      });
    }
    pagesOut.push({
      url: page.url, title, source_path: page.rel, description: page.description,
      date_modified: p.dateModified, content_fingerprint: p.fingerprint,
      markdown_url: page.url + 'index.html.md', chunk_count: index,
    });
  }
  for (const r of records) if (!r.also_on.length) delete r.also_on;
  return { records, pages: pagesOut };
}
