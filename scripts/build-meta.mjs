// Builds the machine-readable layer of the site from the finished HTML pages.
//
//   In each page's <head>, between <!-- metadata --> and <!-- /metadata -->:
//     canonical link, links to the page as Markdown and to the catalogue, Open Graph tags,
//     and a schema.org JSON-LD @graph for the page.
//   index.html.md     next to every page: the main content as Markdown
//   llms.txt          a map of the site for AI tools (https://llmstxt.org)
//   llms-full.txt     every page as Markdown in one file
//   graph.jsonld      every page's graph merged into one file
//   catalog.jsonld    a DCAT catalogue of every machine-readable version, with checksums
//   vocab/gbs.jsonld  definitions of the terms schema.org lacks (charging rules and so on)
//   rag/chunks.jsonl  page text in chunks for retrieval; rag/pages.json, one record per page
//   provenance.json   when each page's content last changed
//   robots.txt        crawler policy; sitemap.xml gets lastmod dates
//
// Run:  npm install && npm run build:meta
//
// Page facts (headings, sections, fees, forms, images, breadcrumbs) are read from the page.
// Facts a page cannot hold as data come from metadata.config.json and charging-rules.json, and
// the build stops if any of them no longer matches the words on the page.

import fs from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { clean, norm, sha256, listPages } from './lib/util.mjs';
import { prepare, toMarkdown } from './lib/markdown.mjs';
import { vocabulary } from './lib/vocab.mjs';
import { readFees, applyRules, offerNode, chargeNodes, includedChargeNodes, catalogNode } from './lib/fees.mjs';
import { provenance } from './lib/provenance.mjs';
import { buildChunks } from './lib/chunks.mjs';
import { readForms } from './lib/forms.mjs';
import { writeCatalog, writeSitemap, writeRobots } from './lib/catalog.mjs';

const ROOT = process.cwd();
const RAG = JSON.parse(fs.readFileSync(path.join(ROOT, 'rag.config.json'), 'utf8'));
const BASE = RAG.baseUrl;
const CFG_TEXT = fs.readFileSync(path.join(ROOT, 'metadata.config.json'), 'utf8');
const CFG = JSON.parse(CFG_TEXT);
const RULES_TEXT = fs.readFileSync(path.join(ROOT, 'charging-rules.json'), 'utf8');
const RULES = { ...JSON.parse(RULES_TEXT), base: BASE };
const VOCAB = vocabulary(BASE);
const NO_MARKDOWN = ['search/', '404'];
const START = '<!-- metadata: built by scripts/build-meta.mjs from this page, metadata.config.json and charging-rules.json. Do not edit by hand. -->';
const END = '<!-- /metadata -->';
const MARKDOWN_HREF = 'index.html.md';
const TODAY = new Date().toISOString().slice(0, 10);
const DAYS = (d) => d.map((x) => 'https://schema.org/' + x);
const errors = [];
const review = [];

const keyOf = (rel) => (rel === '404.html' ? '404' : rel.replace(/index\.html$/, ''));
const urlOf = (key) => new URL(key, BASE).toString();
const id = (frag) => BASE + '#' + frag;
const tel = (t) => '+44' + t.replace(/\D/g, '').replace(/^0/, '');
const abs = (href, pageUrl) => new URL(href, pageUrl).toString();

// ---------- Pages ----------

const pages = listPages(ROOT).map((rel) => {
  const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const doc = new JSDOM(html).window.document;
  const key = keyOf(rel);
  return { rel, key, html, doc, url: urlOf(key) };
});
const byKey = Object.fromEntries(pages.map((p) => [p.key, p]));
const visible = (k) => norm(byKey[keyOf(k)]?.doc.body.textContent || byKey[k]?.doc.body.textContent || '');

// ---------- Shared nodes ----------

const org = CFG.organisation;
const ORG_ID = id('organisation');
const COUNCIL = { '@type': 'GovernmentOrganization', '@id': CFG.council.id, name: CFG.council.name, url: CFG.council.url, ...(CFG.council.sameAs ? { sameAs: CFG.council.sameAs } : {}) };
const hoursSpec = (h) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: DAYS(h.days), opens: h.opens, closes: h.closes });
const ORG = {
  '@type': 'GovernmentOrganization',
  '@id': ORG_ID,
  name: org.name,
  url: BASE,
  parentOrganization: { '@id': CFG.council.id },
  email: org.email,
  telephone: tel(org.telephone),
  address: { '@type': 'PostalAddress', ...org.address, addressCountry: 'GB' },
  areaServed: { '@type': 'City', name: 'Gloucester' },
  contactPoint: org.contactPoints.map((c) => ({
    '@type': 'ContactPoint', name: c.name, contactType: c.contactType, telephone: tel(c.telephone),
    ...(c.email ? { email: c.email } : {}), areaServed: 'GB', availableLanguage: 'en-GB',
    ...(c.hours ? { hoursAvailable: hoursSpec(c.hours) } : {}),
  })),
};
const placeById = Object.fromEntries(CFG.places.map((p) => [p.key, p]));
const placeNode = (p) => ({
  '@type': p.types.length === 1 ? p.types[0] : p.types,
  '@id': id('place-' + p.key),
  name: p.name,
  ...(p.address ? { address: { '@type': 'PostalAddress', ...p.address, addressCountry: 'GB' } } : {}),
  ...(p.geo ? { geo: { '@type': 'GeoCoordinates', ...p.geo } } : {}),
  ...(p.telephone ? { telephone: tel(p.telephone) } : {}),
  ...(p.map ? { hasMap: p.map } : {}),
  ...(p.hours ? { openingHoursSpecification: p.hours.map(hoursSpec) } : {}),
  ...(p.containedIn ? { containedInPlace: { '@id': id('place-' + p.containedIn) } } : { publicAccess: true }),
});
const serviceId = (key) => urlOf(CFG.services.find((s) => s.key === key).url) + '#service';
const serviceNode = (s) => ({
  '@type': 'GovernmentService',
  '@id': serviceId(s.key),
  name: s.name,
  url: urlOf(s.url),
  serviceType: s.name,
  provider: { '@id': ORG_ID },
  areaServed: { '@type': 'City', name: 'Gloucester' },
  availableChannel: {
    '@type': 'ServiceChannel',
    servicePhone: { '@type': 'ContactPoint', telephone: tel(org.telephone), hoursAvailable: hoursSpec(org.contactPoints[0].hours) },
    ...(s.place ? { serviceLocation: { '@id': id('place-' + s.place) } } : {}),
  },
});
const eventNode = (e) => ({
  '@type': 'Event', '@id': id('event-' + e.key), name: e.name, description: e.description,
  eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode', eventStatus: 'https://schema.org/EventScheduled',
  isAccessibleForFree: !!e.free, location: { '@id': id('place-' + e.place) }, organizer: { '@id': ORG_ID },
  eventSchedule: { '@type': 'Schedule', byDay: 'https://schema.org/' + e.byDay, startTime: e.startTime, endTime: e.endTime, repeatFrequency: 'P1W', scheduleTimezone: 'Europe/London' },
});

// ---------- Check the config against the pages ----------

function mustAppear(text, rel, what) {
  if (!byKey[keyOf(rel)] && !byKey[rel]) return errors.push(`${what}: page ${rel} does not exist`);
  if (!visible(rel).includes(norm(text))) errors.push(`${what}: "${text}" is not on ${rel}. Update the config or the page.`);
}
const on = org.checkOn;
mustAppear(org.telephone, on, 'Organisation phone');
mustAppear(org.email, on, 'Organisation email');
mustAppear(org.address.postalCode, on, 'Organisation postcode');
for (const c of org.contactPoints) {
  mustAppear(c.telephone, on, c.name + ' phone');
  if (c.email) mustAppear(c.email, on, c.name + ' email');
  if (c.hours) mustAppear(c.hours.text, on, c.name + ' hours');
}
for (const p of CFG.places) {
  if (p.address) mustAppear(p.address.postalCode, on, p.name + ' postcode');
  if (p.telephone) mustAppear(p.telephone, on, p.name + ' phone');
  for (const h of p.hours || []) mustAppear(h.text, h.checkOn, p.name + ' hours');
  if (p.geo && Math.hypot(p.geo.latitude - 51.86, p.geo.longitude + 2.24) > 0.1) errors.push(`${p.name}: position ${p.geo.latitude}, ${p.geo.longitude} is not in Gloucester`);
  for (const k of p.pages) if (!byKey[k]) errors.push(`${p.name}: page "${k}" does not exist`);
}
for (const s of CFG.services) for (const k of [s.url, ...s.pages]) if (!byKey[k]) errors.push(`${s.name}: page "${k}" does not exist`);
for (const e of CFG.events) {
  mustAppear(e.text, e.checkOn, e.name);
  const t = clean(byKey[keyOf(e.checkOn)].doc.querySelector('main').textContent);
  const i = t.indexOf(e.text);
  e.description = i < 0 ? '' : clean(t.slice(t.lastIndexOf('.', i) + 1, t.indexOf('.', i) + 1)).replace(new RegExp('^' + e.name + ',?\\s*', 'i'), '');
  if (e.description) e.description = e.description[0].toUpperCase() + e.description.slice(1);
}

// ---------- Fees and charging rules ----------

const feePages = {};
for (const p of pages) {
  if (!p.key.startsWith('fees/') || !p.doc.querySelector('main table.table--fees')) continue;
  const fp = readFees(p, p.url);
  for (const g of fp.groups) for (const u of g.unreadable || []) errors.push(`${p.key}: fee row not understood: "${u}"`);
  if (!fp.validFrom) errors.push(`${p.key}: no "These fees apply from ... to ..." sentence`);
  feePages[p.key] = fp;
}
{
  const ids = new Map();
  for (const fp of Object.values(feePages)) for (const g of fp.groups) for (const r of g.rows) {
    if (ids.has(r.offerId)) errors.push(`Two fees would share the identifier ${r.offerId}: "${r.name}"`);
    ids.set(r.offerId, r);
  }
}
const { rules, funders } = applyRules(RULES, feePages, visible, errors);
const feeByTable = (key, tableId) => {
  const fp = feePages[key];
  const g = fp?.groups.find((x) => x.tableId === tableId);
  return g ? { fp, g } : null;
};

// ---------- Forms ----------

const formsPage = byKey[CFG.forms.page];
const forms = formsPage ? readForms({ root: ROOT, page: formsPage, url: formsPage.url, cfg: CFG.forms, serviceId, visibleText: visible, errors, review }) : [];

if (errors.length) {
  console.error('Metadata build stopped. These no longer match the pages:\n- ' + errors.join('\n- '));
  process.exit(1);
}

// ---------- Provenance ----------

const prov = provenance({ root: ROOT, pages: pages.filter((p) => p.key !== '404'), today: TODAY, reviews: CFG.reviews || {}, extraInputs: [sha256(CFG_TEXT), sha256(RULES_TEXT)] });
const WEBSITE = {
  '@type': 'WebSite',
  '@id': id('website'),
  url: BASE,
  name: CFG.siteName,
  description: CFG.summary,
  inLanguage: 'en-GB',
  publisher: { '@id': ORG_ID },
  version: prov.release,
  dateModified: prov.latest,
  potentialAction: {
    '@type': 'SearchAction',
    target: { '@type': 'EntryPoint', urlTemplate: urlOf('search/') + '?q={search_term_string}' },
    'query-input': 'required name=search_term_string',
  },
};

// ---------- Each page's graph ----------

function pageType(key) {
  if (key === '') return 'WebPage';
  if (key === 'contact/') return 'ContactPage';
  if (key === 'search/') return 'SearchResultsPage';
  if (key.startsWith('gallery/')) return 'ImageGallery';
  if (key === 'fees/' || key === 'forms/') return 'CollectionPage';
  return 'WebPage';
}

function breadcrumbs(doc, key, url, name) {
  const items = [...doc.querySelectorAll('nav.breadcrumbs li')].map((li) => {
    const a = li.querySelector('a');
    return { name: clean(li.textContent), item: a ? abs(a.getAttribute('href'), url) : url };
  });
  if (!items.length && key !== '') items.push({ name: 'Home', item: BASE }, { name, item: url });
  if (!items.length) return null;
  return { '@type': 'BreadcrumbList', '@id': url + '#breadcrumb', itemListElement: items.map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x.name, item: x.item })) };
}

function images(doc, url) {
  const out = [];
  for (const img of doc.querySelector('main').querySelectorAll('img')) {
    const a = img.closest('a.gallery-item');
    out.push({
      contentUrl: abs(a ? a.getAttribute('href') : img.getAttribute('src'), url),
      thumbnailUrl: a ? abs(img.getAttribute('src'), url) : undefined,
      name: a ? clean(a.querySelector('.gallery-caption')?.textContent) : undefined,
      alt: img.getAttribute('alt') || '',
      gallery: !!a,
    });
  }
  return out;
}

const DATA_FILES = [
  { key: 'graph', name: 'Structured data for the whole site', file: 'graph.jsonld', format: 'application/ld+json', about: 'Every page\'s schema.org graph merged into one file, including every fee and the charging rules.' },
  { key: 'llms', name: 'Guide to this site for AI tools', file: 'llms.txt', format: 'text/markdown', about: 'Every page by section, with descriptions, key facts and links to Markdown copies.' },
  { key: 'llms-full', name: 'Every page as Markdown', file: 'llms-full.txt', format: 'text/markdown', about: 'The main content of every page in one file.' },
  { key: 'chunks', name: 'Page text in chunks for retrieval', file: 'rag/chunks.jsonl', format: 'application/jsonl', about: 'One record per section, with a link to the section and the identifiers of any fees and rules it covers.' },
];

function buildGraph(page) {
  const { doc, key, url } = page;
  const main = doc.querySelector('main');
  const h1 = clean(doc.querySelector('h1')?.textContent);
  const name = key === '' ? CFG.siteName : h1;
  const description = doc.querySelector('meta[name=description]')?.getAttribute('content') || '';
  const type = pageType(key);
  const p = prov.byKey(key);
  const graph = [WEBSITE, ORG, COUNCIL];
  const about = [];
  let usesVocab = false;

  const places = new Set(CFG.places.filter((x) => x.pages.includes(key)).map((x) => x.key));
  const services = CFG.services.filter((s) => s.pages.includes(key));
  for (const s of services) if (s.place) places.add(s.place);
  const events = CFG.events.filter((e) => e.pages.includes(key));
  for (const e of events) places.add(e.place);
  for (const k of [...places]) for (let x = placeById[k]; x?.containedIn; x = placeById[x.containedIn]) places.add(x.containedIn);

  // Fees, their charges, and every rule that touches a fee on this page.
  const fp = feePages[key];
  const catalog = fp ? catalogNode(fp, h1, (row) => offerNode(row, fp, ORG_ID)) : null;
  const pageRules = rules.filter((r) => r.targets.some((t) => t.row.page === key) || r.extra.some((x) => x.page === key));
  for (const s of services) {
    const node = serviceNode(s);
    if (catalog) node.hasOfferCatalog = { '@id': catalog['@id'] };
    graph.push(node);
    about.push({ '@id': node['@id'] });
  }
  for (const k of places) {
    graph.push(placeNode(placeById[k]));
    if (placeById[k].pages.includes(key)) about.push({ '@id': id('place-' + k) });
  }
  for (const e of events) { graph.push(eventNode(e)); about.push({ '@id': id('event-' + e.key) }); }
  if (!about.length) about.push({ '@id': ORG_ID });

  const crumbs = breadcrumbs(doc, key, url, name);
  if (crumbs) graph.push(crumbs);
  if (catalog) {
    graph.push(catalog, ...chargeNodes(fp, ORG_ID), ...includedChargeNodes(fp, rules, ORG_ID));
    usesVocab = true;
  }
  if (pageRules.length) {
    graph.push(...pageRules.map((r) => r.node));
    const used = new Set(pageRules.map((r) => r.cfg.fundedBy).filter(Boolean));
    for (const f of used) graph.push(funders[f]);
    usesVocab = true;
  }

  // Forms on this page.
  const pageForms = key === CFG.forms.page ? forms : [];
  if (pageForms.length) usesVocab = true;

  const imgs = images(doc, url);
  const first = imgs[0];
  const sections = [...main.querySelectorAll('h2[id], h3[id]')]
    .filter((h) => !h.closest('nav, aside'))
    .map((h) => ({ '@type': 'WebPageElement', name: clean(h.textContent), url: url + '#' + h.id }));
  const related = [...doc.querySelectorAll('aside .related a')].map((a) => abs(a.getAttribute('href'), url));
  const citations = [...main.querySelectorAll('a[href^="http"]')]
    .filter((a) => !a.closest('aside') && CFG.sourceDomains.includes(new URL(a.href).hostname))
    // A link row also holds the site's name and an arrow: cite its label only.
    .map((a) => ({ '@type': 'CreativeWork', name: clean((a.querySelector('.link-row-label') || a).textContent).replace(/\s*\(opens in a new tab\)$/i, ''), url: a.href }))
    .filter((c, i, all) => all.findIndex((x) => x.url === c.url) === i);

  const webpage = {
    '@type': type,
    '@id': url + '#webpage',
    url,
    name,
    ...(key === '' ? { alternateName: h1 } : {}),
    description,
    inLanguage: 'en-GB',
    isPartOf: { '@id': id('website') },
    about,
    ...(p ? { dateModified: p.dateModified, 'gbs:contentFingerprint': p.fingerprint } : {}),
    ...(p?.lastReviewed ? { lastReviewed: p.lastReviewed, reviewedBy: { '@type': 'Organization', name: p.reviewedBy } } : {}),
    maintainer: { '@id': ORG_ID },
    ...(crumbs ? { breadcrumb: { '@id': crumbs['@id'] } } : {}),
    ...(catalog ? { mainEntity: { '@id': catalog['@id'] } } : {}),
    ...(key === 'contact/' ? { mainEntity: { '@id': ORG_ID } } : {}),
    ...(events.length && key === 'visiting-us/whats-on/' ? { mainEntity: events.map((e) => ({ '@id': id('event-' + e.key) })) } : {}),
    ...(pageForms.length ? { mainEntity: { '@type': 'ItemList', name: 'Forms and documents', itemListElement: pageForms.map((f, i) => ({ '@type': 'ListItem', position: i + 1, item: f.node })) } } : {}),
    ...(first ? { primaryImageOfPage: { '@type': 'ImageObject', contentUrl: first.contentUrl, description: first.alt } } : {}),
    ...(type === 'ImageGallery'
      ? { associatedMedia: imgs.filter((i) => i.gallery).map((i) => ({ '@type': 'ImageObject', contentUrl: i.contentUrl, thumbnailUrl: i.thumbnailUrl, name: i.name, description: i.alt })) }
      : {}),
    ...(sections.length ? { hasPart: sections } : {}),
    ...(related.length ? { relatedLink: related } : {}),
    ...(citations.length ? { citation: citations } : {}),
  };
  if (key === '') {
    graph.push({
      '@type': 'DataCatalog',
      '@id': BASE + 'catalog.jsonld#catalog',
      name: `${CFG.siteName}: machine-readable versions`,
      url: BASE + 'catalog.jsonld',
      description: 'Every machine-readable version of this site, with formats, checksums and dates. The full catalogue, in DCAT, is at this address.',
      publisher: { '@id': ORG_ID },
      version: prov.release,
      dataset: DATA_FILES.map((d) => ({
        '@type': 'Dataset', '@id': BASE + 'catalog.jsonld#' + d.key, name: d.name, description: d.about,
        distribution: { '@type': 'DataDownload', contentUrl: urlOf(d.file), encodingFormat: d.format },
      })),
    });
  }
  graph.splice(0, 0, webpage);
  return { graph, url, name, description, image: first || null, usesVocab, webpage };
}

// ---------- Head block ----------

const attr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function headBlock(key, g) {
  const fallbackAlt = byKey['']?.doc.querySelector(`main img[src$="${CFG.defaultImage}"]`)?.getAttribute('alt') || '';
  const img = g.image || { contentUrl: urlOf(CFG.defaultImage), alt: fallbackAlt };
  // Every page uses at least one gbs: term (the content fingerprint), so every page declares it.
  const ctx = VOCAB.context;
  // Compact in the page to keep it light; graph.jsonld is the readable copy.
  const json = JSON.stringify({ '@context': ctx, '@graph': g.graph }).replace(/</g, '\\u003c');
  return [
    START,
    `<link rel="canonical" href="${attr(g.url)}">`,
    NO_MARKDOWN.includes(key) ? '' : `<link rel="alternate" type="text/markdown" href="${MARKDOWN_HREF}" title="This page as Markdown">`,
    `<link rel="describedby" type="application/ld+json" href="${attr(urlOf('catalog.jsonld'))}" title="Catalogue of machine-readable versions of this site">`,
    ...(key === ''
      ? [
          `<link rel="alternate" type="text/markdown" href="llms.txt" title="Guide to this site for AI tools (llms.txt)">`,
          `<link rel="alternate" type="text/markdown" href="llms-full.txt" title="Every page as Markdown">`,
          `<link rel="alternate" type="application/ld+json" href="graph.jsonld" title="Structured data for the whole site">`,
          `<link rel="alternate" type="application/jsonl" href="rag/chunks.jsonl" title="Page text in chunks for retrieval">`,
          `<link rel="sitemap" type="application/xml" href="sitemap.xml" title="Sitemap">`,
        ]
      : []),
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${attr(CFG.siteName)}">`,
    `<meta property="og:locale" content="en_GB">`,
    `<meta property="og:title" content="${attr(g.name)}">`,
    `<meta property="og:description" content="${attr(g.description)}">`,
    `<meta property="og:url" content="${attr(g.url)}">`,
    `<meta property="og:image" content="${attr(img.contentUrl)}">`,
    img.alt ? `<meta property="og:image:alt" content="${attr(img.alt)}">` : '',
    `<meta name="twitter:card" content="summary_large_image">`,
    `<script type="application/ld+json">`,
    json,
    `</script>`,
    END,
  ].filter(Boolean).join('\n');
}

function writeHead(page, block) {
  let html = page.html;
  const s = html.indexOf(START.slice(0, 20));
  if (s >= 0) html = html.slice(0, s) + html.slice(html.indexOf(END) + END.length + 1);
  const anchor = html.match(/<meta name="description"[^>]*>\n/);
  if (!anchor) { errors.push(`${page.rel}: no meta description to place the metadata after`); return false; }
  html = html.replace(anchor[0], anchor[0] + block + '\n');
  if (html !== page.html) { fs.writeFileSync(path.join(ROOT, page.rel), html); page.html = html; return true; }
  return false;
}

// ---------- Markdown ----------

function markdown(page, g) {
  const doc = new JSDOM(page.html).window.document;
  const main = doc.querySelector('main');
  prepare(doc, main, g.url);
  const h1 = main.querySelector('h1');
  const src = doc.createElement('p');
  const p = prov.byKey(page.key);
  src.textContent = `Web page: ${g.url}` + (p ? ` | Last changed: ${p.dateModified}` : '');
  if (h1) h1.after(src);
  return toMarkdown(main.innerHTML) + '\n';
}

// ---------- Run ----------

const order = [...fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const rank = (u) => (order.indexOf(u) < 0 ? 999 : order.indexOf(u));

let changed = 0;
const all = [];
const merged = new Map();
const mergeNode = (node) => {
  const k = node['@id'];
  if (!k) return;
  const prev = merged.get(k);
  if (!prev) return merged.set(k, node);
  for (const [p, v] of Object.entries(node)) if (!(p in prev)) prev[p] = v;
};
for (const page of pages) {
  if (page.key === '404') continue;
  const g = buildGraph(page);
  let mdFile = null;
  if (!NO_MARKDOWN.includes(page.key)) {
    const md = markdown(page, g);
    mdFile = path.join(page.key, MARKDOWN_HREF);
    fs.writeFileSync(path.join(ROOT, mdFile), md);
    g.webpage.encoding = { '@type': 'MediaObject', contentUrl: g.url + MARKDOWN_HREF, encodingFormat: 'text/markdown', sha256: sha256(md) };
    all.push({ ...g, key: page.key, md });
  }
  if (writeHead(page, headBlock(page.key, g))) changed++;
  for (const node of g.graph) mergeNode(structuredClone(node));
  page.mdFile = mdFile;
}
if (errors.length) {
  console.error('Metadata build stopped:\n- ' + errors.join('\n- '));
  process.exit(1);
}

// vocab/gbs.jsonld and graph.jsonld
fs.mkdirSync(path.join(ROOT, 'vocab'), { recursive: true });
fs.writeFileSync(path.join(ROOT, VOCAB.file), JSON.stringify(VOCAB.document, null, 2) + '\n');
const graphOut = [...merged.values()].sort((a, b) => (a['@id'] < b['@id'] ? -1 : 1));
fs.writeFileSync(path.join(ROOT, 'graph.jsonld'), JSON.stringify({ '@context': VOCAB.context, '@graph': graphOut }, null, 2) + '\n');

// llms.txt and llms-full.txt, in the order of sitemap.xml
all.sort((a, b) => rank(a.url) - rank(b.url));
const used = new Set();
const sectionsOut = CFG.llmsSections.map(([title, ...prefixes]) => {
  const items = all.filter((p) => !used.has(p.key) && prefixes.some((x) => (x === '' ? p.key === '' : p.key.startsWith(x))));
  items.forEach((p) => used.add(p.key));
  return [title, items];
});
const left = all.filter((p) => !used.has(p.key));
if (left.length) sectionsOut.push(['Other pages', left]);
const office = org.contactPoints[0];
const feePeriod = clean(byKey['fees/']?.doc.querySelector('main')?.textContent).match(/These fees apply from [^.]+\./)?.[0];
const grounds = CFG.places[0].hours?.[0];
const llms = [
  `# ${CFG.siteName}`,
  '',
  `> ${CFG.summary}`,
  '',
  'Key facts, taken from the pages linked below:',
  '',
  `- Office: ${office.telephone}, ${office.hours.text}. Email ${office.email}.`,
  `- Address: ${org.address.streetAddress}, ${org.address.addressLocality} ${org.address.postalCode}.`,
  grounds ? `- ${CFG.places[0].name} grounds: open every day, ${grounds.text}.` : '',
  feePeriod ? `- Fees: ${feePeriod.replace(/^These fees apply/, 'Prices on this site apply')}` : '',
  '- A listed fee is not always what a person pays. You do not pay for the burial or cremation of a child under 17. Read the charging rules in graph.jsonld, or the notes under each fee table, before quoting a fee.',
  `- Every page is also available as Markdown by adding ${MARKDOWN_HREF} to its address. Structured data (schema.org JSON-LD) is in each page and merged in graph.jsonld.`,
  `- Content release ${prov.release}. Pages last changed on ${prov.latest}. Each page gives its own date.`,
  '',
  ...sectionsOut.filter(([, items]) => items.length).flatMap(([title, items]) => [
    `## ${title}`,
    '',
    ...items.map((p) => `- [${p.key === '' ? 'Home' : p.name}](${p.url}${MARKDOWN_HREF}): ${p.description}`),
    '',
  ]),
  '## Optional',
  '',
  `- [Catalogue](${urlOf('catalog.jsonld')}): every machine-readable version of the site, with formats, sizes, checksums and dates (DCAT)`,
  `- [Every page in one file](${urlOf('llms-full.txt')}): all pages as Markdown`,
  `- [Structured data](${urlOf('graph.jsonld')}): the organisation, places, services, events, forms, every fee with its own identifier, and the charging rules (schema.org JSON-LD)`,
  `- [Vocabulary](${urlOf(VOCAB.file)}): definitions of the terms used for charging rules`,
  `- [Page text in chunks](${urlOf('rag/chunks.jsonl')}): for retrieval, one JSON record per section`,
  `- [Sitemap](${urlOf('sitemap.xml')})`,
  '',
].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
fs.writeFileSync(path.join(ROOT, 'llms.txt'), llms);
fs.writeFileSync(path.join(ROOT, 'llms-full.txt'), `# ${CFG.siteName}\n\n> ${CFG.summary}\n\nContent release ${prov.release}.\n\n` + all.map((p) => p.md.trim()).join('\n\n---\n\n') + '\n');

// Retrieval chunks
const chunkPages = pages.filter((p) => !NO_MARKDOWN.includes(p.key)).map((p) => ({
  ...p,
  title: p.key === '' ? CFG.siteName : clean(p.doc.querySelector('h1')?.textContent),
  description: p.doc.querySelector('meta[name=description]')?.getAttribute('content') || '',
}));
const { records, pages: pageRecords } = buildChunks({ pages: chunkPages, feeByTable, prov, max: RAG.chunk.maxTokens, order: rank });
fs.mkdirSync(path.join(ROOT, 'rag'), { recursive: true });
const LS = String.fromCharCode(0x2028), PS = String.fromCharCode(0x2029);
fs.writeFileSync(path.join(ROOT, 'rag/chunks.jsonl'), records.map((r) => JSON.stringify(r).split(LS).join('').split(PS).join('')).join('\n') + '\n');
fs.writeFileSync(path.join(ROOT, 'rag/pages.json'), JSON.stringify({ release: prov.release, pages: pageRecords }, null, 2) + '\n');

// Sitemap dates, robots.txt, and last of all the catalogue (it holds checksums of the rest)
const missingDates = writeSitemap(ROOT, (loc) => prov.byKey(loc.replace(BASE, ''))?.dateModified);
for (const m of missingDates) review.push(`sitemap.xml lists ${m}, which is not a page`);
for (const p of pages) if (p.key !== '404' && !order.includes(p.url)) review.push(`${p.key || '/'} is not in sitemap.xml`);
writeRobots(ROOT, BASE, CFG.crawlerPolicy);
const nDatasets = writeCatalog({
  root: ROOT, base: BASE, siteName: CFG.siteName, summary: CFG.summary, org: ORG_ID, release: prov.release, latest: prov.latest,
  pages: pages.filter((p) => p.key !== '404').sort((a, b) => rank(a.url) - rank(b.url)).map((p) => ({
    key: p.key, rel: p.rel, md: p.mdFile, url: p.url,
    title: p.key === '' ? CFG.siteName : clean(p.doc.querySelector('h1')?.textContent),
    description: p.doc.querySelector('meta[name=description]')?.getAttribute('content') || '',
    dateModified: prov.byKey(p.key).dateModified, fingerprint: prov.byKey(p.key).fingerprint,
  })),
  forms,
  extra: CFG.licence ? { 'dct:license': { '@id': CFG.licence } } : {},
});

// ---------- Review ----------

const descs = {};
for (const page of pages) {
  if (page.key === '404') continue;
  const d = page.doc.querySelector('meta[name=description]')?.getAttribute('content') || '';
  (descs[d] = descs[d] || []).push(page.key || '/');
  if (!d) review.push(`${page.key}: no meta description`);
  if (page.doc.querySelectorAll('h1').length !== 1) review.push(`${page.key}: should have exactly one h1`);
  page.doc.querySelectorAll('main img:not([alt])').forEach(() => review.push(`${page.key}: image with no alt attribute`));
  page.doc.querySelectorAll('main h2:not([id]), main h3:not([id])').forEach((h) => { if (!h.closest('nav, aside, a')) review.push(`${page.key}: heading "${clean(h.textContent)}" has no id, so it cannot be linked to`); });
}
for (const [d, ks] of Object.entries(descs)) if (d && ks.length > 1) review.push(`Same description on ${ks.join(', ')}`);
if (!CFG.licence) review.push('No licence is set (metadata.config.json "licence"), so the catalogue does not say how the content may be reused');
const reviewed = Object.keys(CFG.reviews || {}).filter((k) => !k.startsWith('_')).length;
if (!reviewed) review.push('No page review dates are recorded yet (metadata.config.json "reviews")');
const interpreted = rules.filter((r) => r.cfg.status === 'interpreted').map((r) => r.cfg.key);
if (interpreted.length) review.push(`Charging rules the service should confirm: ${interpreted.join(', ')}`);

const offers = Object.values(feePages).reduce((n, fp) => n + fp.groups.reduce((m, g) => m + g.rows.length, 0), 0);
console.log(`Metadata: ${pages.length - 1} pages, ${changed} updated, ${all.length} Markdown files, ${graphOut.length} nodes in graph.jsonld`);
console.log(`Fees: ${offers}. Charging rules: ${rules.length}. Forms: ${forms.length}. Chunks: ${records.length}. Catalogue datasets: ${nDatasets}. Release ${prov.release}`);
if (review.length) console.log('To review:\n- ' + review.join('\n- '));
