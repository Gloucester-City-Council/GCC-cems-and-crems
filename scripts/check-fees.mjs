// An independent check of the published fees, run after every build.
//
// It shares no code with scripts/build-meta.mjs on purpose: it reads the fee tables straight from
// the HTML and compares them with what was published in graph.jsonld and rag/chunks.jsonl.
// If the build ever got a fee wrong, this check and the build would have to make the same
// mistake in two different ways for it to go unnoticed.
//
// Run:  npm run check

import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const ROOT = process.cwd();
const BASE = JSON.parse(fs.readFileSync(`${ROOT}/rag.config.json`, 'utf8')).baseUrl;
const fails = [];
const ok = (cond, msg) => { if (!cond) fails.push(msg); };
const n = (s) => String(s).replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim();
const text = {};
const pageText = (key) => (text[key] ??= n(new JSDOM(fs.readFileSync(`${ROOT}/${key}index.html`, 'utf8')).window.document.body.textContent));

const graph = JSON.parse(fs.readFileSync(`${ROOT}/graph.jsonld`, 'utf8'))['@graph'];
const offers = [];
const walk = (o) => { if (Array.isArray(o)) return o.forEach(walk); if (o && typeof o === 'object') { if (o['@type'] === 'Offer') offers.push(o); Object.values(o).forEach(walk); } };
walk(graph);
const rules = graph.filter((x) => x['@type'] === 'gbs:ChargingRule');

// 1. Every fee row on the fee pages has exactly one published offer with the same name, price,
//    VAT flag and dates, and there are no other offers.
let rows = 0;
const matched = new Set();
for (const key of fs.readdirSync(`${ROOT}/fees`, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => `fees/${d.name}/`)) {
  const doc = new JSDOM(fs.readFileSync(`${ROOT}/${key}index.html`, 'utf8')).window.document;
  const period = n(doc.querySelector('main').textContent).match(/These fees apply from (\d+ \w+ \d{4}) to (\d+ \w+ \d{4})/);
  const iso = (s) => new Date(s + ' 12:00Z').toISOString().slice(0, 10);
  for (const table of doc.querySelectorAll('main table')) {
    const caption = n(table.querySelector('caption')?.textContent || '');
    for (const tr of table.querySelectorAll('tbody tr')) {
      const name = n(tr.cells[0].textContent);
      const fee = n(tr.cells[tr.cells.length - 1].textContent);
      rows++;
      const m = fee.match(/^(From )?£([\d,]+\.\d\d)$/);
      ok(m, `${key} ${name}: "${fee}" is not a price`);
      if (!m) continue;
      const amount = m[2].replace(/,/g, '');
      const found = offers.filter((o) => o.url === `${BASE}${key}#${table.id}` && n(o.name) === name);
      ok(found.length === 1, `${key} "${caption}" / ${name}: ${found.length} published offers`);
      const o = found[0];
      if (!o) continue;
      matched.add(o['@id']);
      ok((m[1] ? o.priceSpecification?.minPrice : o.price) === amount, `${key} ${name}: page says ${fee}, published ${o.price || o.priceSpecification?.minPrice}`);
      ok(!!m[1] === !o.price, `${key} ${name}: a "From" price must be published as a minimum price only`);
      ok(/\(includes VAT\)/.test(name) === (o.priceSpecification?.valueAddedTaxIncluded === true), `${key} ${name}: VAT flag does not match the page`);
      ok(period && o.validFrom === iso(period[1]) && o.validThrough === iso(period[2]), `${key} ${name}: dates ${o.validFrom} to ${o.validThrough} do not match the page`);
      ok(o.description.startsWith(`${name}: listed fee ${m[1] ? 'from ' : ''}£${m[2]}`), `${key} ${name}: description does not start with the listed fee`);
    }
  }
}
ok(rows === offers.length && matched.size === offers.length, `${rows} fee rows on the pages, ${offers.length} published offers, ${matched.size} matched`);

// 2. Every quote in every charging rule is on its page.
let quotes = 0;
for (const r of rules) for (const e of r['gbs:evidence']) {
  quotes++;
  ok(pageText(e.url.replace(BASE, '')).includes(n(e['gbs:quote'])), `${r.name}: quote not on ${e.url}: "${e['gbs:quote']}"`);
}

// 3. Every £ amount anywhere in the descriptions, conditions and rules is a listed fee.
const prices = new Set(offers.map((o) => Number(o.price || o.priceSpecification.minPrice).toFixed(2)));
for (const m of JSON.stringify([offers.map((o) => [o.description, o['gbs:condition']]), rules]).matchAll(/£([\d,]+\.\d\d)/g)) {
  ok(prices.has(m[1].replace(/,/g, '')), `£${m[1]} appears in the structured data but is not a listed fee`);
}

// 4. "You pay nothing" is only ever said where a rule quotes the site saying so.
for (const o of offers.filter((o) => o['gbs:amountPayable'])) {
  const ids = (o['gbs:subjectToRule'] || []).map((x) => x['@id']);
  ok(rules.some((r) => ids.includes(r['@id']) && r['gbs:ruleType']['@id'] === 'gbs:Exemption'), `${o.name}: has an amount payable but no exemption rule`);
}

// 5. Totals add up.
for (const o of offers.filter((o) => o['gbs:totalOf'])) {
  const parts = o['gbs:totalOf'].map((p) => offers.find((x) => x['@id'] === p['@id']));
  ok(parts.every(Boolean) && Math.round(parts.reduce((s, p) => s + Number(p.price) * 100, 0)) === Math.round(Number(o.price) * 100), `${o.name}: total does not add up`);
}

// 6. Every fee is in exactly one retrieval chunk, showing the same price, and with the fee dates.
const chunks = fs.readFileSync(`${ROOT}/rag/chunks.jsonl`, 'utf8').trim().split('\n').map(JSON.parse);
for (const o of offers) {
  const shown = (o.price ? '' : 'From ') + '£' + Number(o.price || o.priceSpecification.minPrice).toLocaleString('en-GB', { minimumFractionDigits: 2 });
  const hits = chunks.filter((c) => c.fee_ids?.includes(o['@id']));
  ok(hits.length === 1, `${o.name}: in ${hits.length} chunks, should be 1`);
  ok(hits[0]?.text.includes(`| ${o.name} | ${shown} |`), `${o.name}: its chunk does not show ${shown}`);
  ok(hits[0]?.text.includes('These fees apply from'), `${o.name}: its chunk does not say when the fees apply`);
}

console.log(`Fee check: ${rows} fee rows, ${offers.length} offers, ${rules.length} rules, ${quotes} quotes, ${chunks.filter((c) => c.fee_ids).length} fee chunks.`);
if (fails.length) {
  console.error('Fee check FAILED:\n- ' + fails.join('\n- '));
  process.exit(1);
}
console.log('Fee check passed.');
