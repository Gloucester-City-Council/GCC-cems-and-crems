// Builds the machine-readable layer of the site from the finished HTML pages.
//
//   In each page's <head>, between <!-- metadata --> and <!-- /metadata -->:
//     canonical link, a link to the page as Markdown, Open Graph tags, and a
//     schema.org JSON-LD @graph describing the page, the organisation, places,
//     services, events and (on fee pages) every fee as an Offer.
//   index.html.md     next to every page: the page content as Markdown
//   llms.txt          a map of the site for AI tools (https://llmstxt.org)
//   llms-full.txt     every page as Markdown in one file
//   graph.jsonld      every page's graph merged into one file
//
// Run:  npm install && npm run build:meta
//
// Page facts (headings, sections, fees, images, breadcrumbs) are read from the
// page, so the metadata always matches what people see. Facts a page cannot
// show in a structured way (positions, opening hours as times) come from
// metadata.config.json, and the build stops if any phone number, email address
// or opening time there no longer appears on the page it names.

import fs from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import TurndownService from 'turndown';
import gfmPlugin from 'turndown-plugin-gfm';

const ROOT = process.cwd();
const BASE = JSON.parse(fs.readFileSync(path.join(ROOT, 'rag.config.json'), 'utf8')).baseUrl;
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'metadata.config.json'), 'utf8'));
const SKIP_DIRS = ['node_modules', '.git', '.github', '.search-stage', 'pagefind', 'rag', 'scripts', 'assets', 'img', 'fonts'];
const NO_MARKDOWN = ['search/', '404'];
const START = '<!-- metadata: built by scripts/build-meta.mjs from this page and metadata.config.json. Do not edit by hand. -->';
const END = '<!-- /metadata -->';
const DAYS = (d) => d.map((x) => 'https://schema.org/' + x);
const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
const norm = (s) => clean(s).replace(/[\u2018\u2019]/g, "'");
const errors = [];
const review = [];

// ---------- Pages ----------

function listPages(dir, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) {
      if (!rel && SKIP_DIRS.includes(e.name)) continue;
      out.push(...listPages(path.join(dir, e.name), r));
    } else if (e.name.endsWith('.html')) out.push(r);
  }
  return out.sort();
}

const keyOf = (rel) => (rel === '404.html' ? '404' : rel.replace(/index\.html$/, ''));
const urlOf = (key) => new URL(key, BASE).toString();
const id = (frag) => BASE + '#' + frag;
const tel = (t) => '+44' + t.replace(/\D/g, '').replace(/^0/, '');
const isoDate = (s) => {
  const d = new Date(s + ' 12:00 UTC');
  return isNaN(d) ? null : d.toISOString().slice(0, 10);
};

// ---------- Shared nodes ----------

const org = CFG.organisation;
const COUNCIL = { '@type': 'GovernmentOrganization', '@id': CFG.council.id, name: CFG.council.name, url: CFG.council.url };
const ORG = {
  '@type': 'GovernmentOrganization',
  '@id': id('organisation'),
  name: org.name,
  url: BASE,
  parentOrganization: { '@id': CFG.council.id },
  email: org.email,
  telephone: tel(org.telephone),
  address: { '@type': 'PostalAddress', ...org.address, addressCountry: 'GB' },
  areaServed: { '@type': 'City', name: 'Gloucester' },
  contactPoint: org.contactPoints.map((c) => ({
    '@type': 'ContactPoint',
    name: c.name,
    contactType: c.contactType,
    telephone: tel(c.telephone),
    ...(c.email ? { email: c.email } : {}),
    areaServed: 'GB',
    availableLanguage: 'en-GB',
    ...(c.hours ? { hoursAvailable: hoursSpec(c.hours) } : {}),
  })),
};
const WEBSITE = {
  '@type': 'WebSite',
  '@id': id('website'),
  url: BASE,
  name: CFG.siteName,
  description: CFG.summary,
  inLanguage: 'en-GB',
  publisher: { '@id': id('organisation') },
  potentialAction: {
    '@type': 'SearchAction',
    target: { '@type': 'EntryPoint', urlTemplate: urlOf('search/') + '?q={search_term_string}' },
    'query-input': 'required name=search_term_string',
  },
};

function hoursSpec(h) {
  return { '@type': 'OpeningHoursSpecification', dayOfWeek: DAYS(h.days), opens: h.opens, closes: h.closes };
}

const placeById = Object.fromEntries(CFG.places.map((p) => [p.key, p]));
function placeNode(p) {
  return {
    '@type': p.types.length === 1 ? p.types[0] : p.types,
    '@id': id('place-' + p.key),
    name: p.name,
    ...(p.address ? { address: { '@type': 'PostalAddress', ...p.address, addressCountry: 'GB' } } : {}),
    ...(p.geo ? { geo: { '@type': 'GeoCoordinates', ...p.geo } } : {}),
    ...(p.telephone ? { telephone: tel(p.telephone) } : {}),
    ...(p.map ? { hasMap: p.map } : {}),
    ...(p.hours ? { openingHoursSpecification: p.hours.map(hoursSpec) } : {}),
    ...(p.containedIn ? { containedInPlace: { '@id': id('place-' + p.containedIn) } } : {}),
    ...(p.containedIn ? {} : { publicAccess: true }),
  };
}
const serviceNode = (s) => ({
  '@type': 'GovernmentService',
  '@id': urlOf(s.url) + '#service',
  name: s.name,
  url: urlOf(s.url),
  serviceType: s.name,
  provider: { '@id': id('organisation') },
  areaServed: { '@type': 'City', name: 'Gloucester' },
  availableChannel: {
    '@type': 'ServiceChannel',
    servicePhone: { '@type': 'ContactPoint', telephone: tel(org.telephone), hoursAvailable: hoursSpec(org.contactPoints[0].hours) },
    ...(s.place ? { serviceLocation: { '@id': id('place-' + s.place) } } : {}),
  },
});
const eventNode = (e) => ({
  '@type': 'Event',
  '@id': id('event-' + e.key),
  name: e.name,
  description: e.description,
  eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
  eventStatus: 'https://schema.org/EventScheduled',
  isAccessibleForFree: !!e.free,
  location: { '@id': id('place-' + e.place) },
  organizer: { '@id': id('organisation') },
  eventSchedule: {
    '@type': 'Schedule',
    byDay: 'https://schema.org/' + e.byDay,
    startTime: e.startTime,
    endTime: e.endTime,
    repeatFrequency: 'P1W',
    scheduleTimezone: 'Europe/London',
  },
});

// ---------- Read each page ----------

const files = listPages(ROOT);
const pages = files.map((rel) => {
  const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const doc = new JSDOM(html).window.document;
  return { rel, key: keyOf(rel), html, doc };
});
const byKey = Object.fromEntries(pages.map((p) => [p.key, p]));
const visible = (rel) => norm(byKey[keyOf(rel)]?.doc.body.textContent || '');

// ---------- Check the config against the pages ----------

function mustAppear(text, rel, what) {
  if (!byKey[keyOf(rel)]) return errors.push(`${what}: page ${rel} does not exist`);
  if (!visible(rel).includes(norm(text))) errors.push(`${what}: "${text}" is not on ${rel}. Update metadata.config.json or the page.`);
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
  // The event description is the sentence on the page that holds the checked text.
  const t = clean(byKey[keyOf(e.checkOn)].doc.querySelector('main').textContent);
  const i = t.indexOf(e.text);
  e.description = i < 0 ? '' : clean(t.slice(t.lastIndexOf('.', i) + 1, t.indexOf('.', i) + 1)).replace(new RegExp('^' + e.name + ',?\\s*', 'i'), '');
  if (e.description) e.description = e.description[0].toUpperCase() + e.description.slice(1);
}
if (errors.length) {
  console.error('Metadata build stopped. These facts no longer match the pages:\n- ' + errors.join('\n- '));
  process.exit(1);
}

// ---------- Build each page's graph ----------

const abs = (href, pageUrl) => new URL(href, pageUrl).toString();
const MARKDOWN_HREF = 'index.html.md';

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
  return {
    '@type': 'BreadcrumbList',
    '@id': url + '#breadcrumb',
    itemListElement: items.map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x.name, item: x.item })),
  };
}

function feeCatalog(doc, url, name) {
  const main = doc.querySelector('main');
  const m = clean(main.textContent).match(/These fees apply from (\d{1,2} \w+ \d{4}) to (\d{1,2} \w+ \d{4})/);
  const validFrom = m && isoDate(m[1]);
  const validThrough = m && isoDate(m[2]);
  if (!m) review.push(`${url}: no "These fees apply from ... to ..." sentence, so fees have no dates`);
  const groups = [];
  for (const table of main.querySelectorAll('table.table--fees')) {
    const caption = clean(table.querySelector('caption')?.textContent);
    const h2 = clean(table.closest('.section')?.querySelector('h2')?.textContent);
    const offers = [];
    for (const tr of table.querySelectorAll('tbody tr')) {
      const item = clean(tr.querySelector('th')?.textContent);
      const fee = clean(tr.cells[tr.cells.length - 1]?.textContent);
      const p = fee.match(/^(From )?£([\d,]+\.\d\d)$/);
      if (!item || !p) { review.push(`${url}: fee row not understood: "${item}" "${fee}"`); continue; }
      const amount = p[2].replace(/,/g, '');
      // VAT can only be stated on a price specification. Prices marked "(includes VAT)" say so;
      // the pages do not say whether other prices carry VAT, so nothing is claimed for them.
      const vat = /\(includes VAT\)/i.test(item);
      const spec = (o) => ({ priceSpecification: { '@type': 'PriceSpecification', ...o, priceCurrency: 'GBP', ...(vat ? { valueAddedTaxIncluded: true } : {}) } });
      offers.push({
        '@type': 'Offer',
        name: item,
        ...(p[1] ? spec({ minPrice: amount }) : { price: amount, priceCurrency: 'GBP', ...(vat ? spec({ price: amount }) : {}) }),
        ...(validFrom ? { validFrom } : {}),
        ...(validThrough ? { validThrough } : {}),
      });
    }
    // A note straight after a table explains it (for example who pays the child fees).
    // Keep its sentences with the fees, leaving out paragraphs that are only a link.
    const next = (table.closest('.table-wrap') || table).nextElementSibling;
    const note = next?.classList.contains('note')
      ? [...next.querySelectorAll('p')].filter((p) => !(p.children.length === 1 && p.children[0].tagName === 'A' && clean(p.textContent) === clean(p.children[0].textContent))).map((p) => clean(p.textContent)).join(' ')
      : '';
    if (offers.length) groups.push({ '@type': 'OfferCatalog', name: h2 && h2 !== caption ? `${h2}: ${caption}` : caption, ...(note ? { description: note } : {}), itemListElement: offers });
  }
  if (!groups.length) return null;
  return { '@type': 'OfferCatalog', '@id': url + '#fees', name, url, itemListElement: groups };
}

function images(doc, url) {
  const main = doc.querySelector('main');
  const out = [];
  for (const img of main.querySelectorAll('img')) {
    if (img.closest('.site-footer')) continue;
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

function buildGraph(page) {
  const { doc, key } = page;
  const url = urlOf(key);
  const main = doc.querySelector('main');
  const h1 = clean(doc.querySelector('h1')?.textContent);
  const name = key === '' ? CFG.siteName : h1;
  const description = doc.querySelector('meta[name=description]')?.getAttribute('content') || '';
  const type = pageType(key);
  const graph = [WEBSITE, ORG, COUNCIL];
  const about = [];

  const places = new Set(CFG.places.filter((p) => p.pages.includes(key)).map((p) => p.key));
  const services = CFG.services.filter((s) => s.pages.includes(key));
  for (const s of services) if (s.place) places.add(s.place);
  const events = CFG.events.filter((e) => e.pages.includes(key));
  for (const e of events) places.add(e.place);
  for (const k of [...places]) for (let p = placeById[k]; p?.containedIn; p = placeById[p.containedIn]) places.add(p.containedIn);

  const catalog = key.startsWith('fees/') ? feeCatalog(doc, url, h1) : null;
  for (const s of services) {
    const node = serviceNode(s);
    if (catalog && s.pages.includes(key)) node.hasOfferCatalog = { '@id': catalog['@id'] };
    graph.push(node);
    about.push({ '@id': node['@id'] });
  }
  for (const k of places) {
    graph.push(placeNode(placeById[k]));
    if (CFG.places.find((p) => p.key === k).pages.includes(key)) about.push({ '@id': id('place-' + k) });
  }
  for (const e of events) {
    graph.push(eventNode(e));
    about.push({ '@id': id('event-' + e.key) });
  }
  if (!about.length) about.push({ '@id': id('organisation') });

  const crumbs = breadcrumbs(doc, key, url, name);
  if (crumbs) graph.push(crumbs);
  if (catalog) graph.push(catalog);

  const imgs = images(doc, url);
  const first = imgs[0];
  const sections = [...main.querySelectorAll('h2[id]')]
    .filter((h) => !h.closest('nav, aside'))
    .map((h) => ({ '@type': 'WebPageElement', name: clean(h.textContent), url: url + '#' + h.id }));
  const related = [...doc.querySelectorAll('aside .related a')].map((a) => abs(a.getAttribute('href'), url));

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
    ...(crumbs ? { breadcrumb: { '@id': crumbs['@id'] } } : {}),
    ...(catalog ? { mainEntity: { '@id': catalog['@id'] } } : {}),
    ...(key === 'contact/' ? { mainEntity: { '@id': id('organisation') } } : {}),
    ...(events.length && key === 'visiting-us/whats-on/' ? { mainEntity: events.map((e) => ({ '@id': id('event-' + e.key) })) } : {}),
    ...(first ? { primaryImageOfPage: { '@type': 'ImageObject', contentUrl: first.contentUrl, description: first.alt } } : {}),
    ...(type === 'ImageGallery'
      ? { associatedMedia: imgs.filter((i) => i.gallery).map((i) => ({ '@type': 'ImageObject', contentUrl: i.contentUrl, thumbnailUrl: i.thumbnailUrl, name: i.name, description: i.alt })) }
      : {}),
    ...(sections.length ? { hasPart: sections } : {}),
    ...(related.length ? { relatedLink: related } : {}),
    ...(NO_MARKDOWN.includes(key) ? {} : { encoding: { '@type': 'MediaObject', contentUrl: url + MARKDOWN_HREF, encodingFormat: 'text/markdown' } }),
  };
  graph.splice(0, 0, webpage);
  return { graph, url, name, description, image: first || null };
}

// ---------- Write the head block ----------

const attr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function headBlock(key, g) {
  const fallbackAlt = byKey['']?.doc.querySelector(`main img[src$="${CFG.defaultImage}"]`)?.getAttribute('alt') || '';
  const img = g.image || { contentUrl: urlOf(CFG.defaultImage), alt: fallbackAlt };
  // Compact in the page to keep it light; graph.jsonld is the readable copy.
  const json = JSON.stringify({ '@context': 'https://schema.org', '@graph': g.graph }).replace(/</g, '\\u003c');
  return [
    START,
    `<link rel="canonical" href="${attr(g.url)}">`,
    NO_MARKDOWN.includes(key) ? '' : `<link rel="alternate" type="text/markdown" href="${MARKDOWN_HREF}" title="This page as Markdown">`,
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

const td = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced', emDelimiter: '_' });
td.use(gfmPlugin.gfm);
td.remove(['script', 'style', 'svg', 'form', 'dialog']);

function markdown(page, g) {
  const doc = new JSDOM(page.html).window.document;
  const main = doc.querySelector('main');
  main.querySelectorAll('nav.otp, .back-to-top-wrap, .page-end, .map-slot, [aria-hidden="true"], .otp-label').forEach((e) => e.remove());
  main.querySelectorAll('a.gallery-item').forEach((a) => {
    const img = doc.createElement('img');
    img.setAttribute('src', a.getAttribute('href'));
    img.setAttribute('alt', a.querySelector('img')?.getAttribute('alt') || '');
    const cap = doc.createElement('p');
    cap.textContent = clean(a.querySelector('.gallery-caption')?.textContent);
    a.replaceWith(img, cap);
  });
  // Cards and link rows hold a label, a description and a file note inside one link.
  // Keep only the label as link text and put the rest after it.
  main.querySelectorAll('a.start-card, a.link-row, a.card-link').forEach((a) => {
    const label = clean(a.querySelector('h3, .link-row-label, .card-link-label')?.textContent);
    const desc = clean(a.querySelector('p, .link-row-desc, .card-link-desc')?.textContent);
    const meta = clean(a.querySelector('.link-row-meta')?.textContent);
    if (!label) return;
    a.textContent = label;
    const rest = [desc, meta && `(${meta})`].filter(Boolean).join(' ');
    if (rest) a.after(doc.createTextNode(': ' + rest));
  });
  main.querySelectorAll('[href]').forEach((e) => {
    const h = e.getAttribute('href');
    if (!/^(tel:|mailto:|#)/.test(h)) e.setAttribute('href', abs(h, g.url));
    else if (h.startsWith('#')) e.setAttribute('href', g.url + h);
  });
  main.querySelectorAll('[src]').forEach((e) => e.setAttribute('src', abs(e.getAttribute('src'), g.url)));
  main.querySelectorAll('table caption').forEach((c) => {
    const p = doc.createElement('p');
    p.innerHTML = '<strong></strong>';
    p.firstChild.textContent = clean(c.textContent);
    c.closest('table').before(p);
    c.remove();
  });
  const h1 = main.querySelector('h1');
  const src = doc.createElement('p');
  src.textContent = 'Web page: ' + g.url;
  if (h1) h1.after(src);
  let md = td.turndown(main.innerHTML);
  md = md.replace(/^(\s*)-   /gm, '$1- ').replace(/^(\s*)(\d+)\.  /gm, '$1$2. ').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  return md;
}

// ---------- Run ----------

let changed = 0;
const all = [];
const merged = new Map();
for (const page of pages) {
  if (page.key === '404') continue;
  const g = buildGraph(page);
  if (writeHead(page, headBlock(page.key, g))) changed++;
  for (const node of g.graph) {
    const k = node['@id'];
    if (!k) continue;
    merged.set(k, { ...node, ...(merged.get(k) || {}), ...(node.hasOfferCatalog ? { hasOfferCatalog: node.hasOfferCatalog } : {}) });
  }
  if (!NO_MARKDOWN.includes(page.key)) {
    const md = markdown(page, g);
    fs.writeFileSync(path.join(ROOT, page.key, 'index.html.md'), md);
    all.push({ ...g, key: page.key, md });
  }
}
if (errors.length) {
  console.error('Metadata build stopped:\n- ' + errors.join('\n- '));
  process.exit(1);
}

// graph.jsonld
const graphOut = [...merged.values()].sort((a, b) => (a['@id'] < b['@id'] ? -1 : 1));
fs.writeFileSync(path.join(ROOT, 'graph.jsonld'), JSON.stringify({ '@context': 'https://schema.org', '@graph': graphOut }, null, 2) + '\n');

// llms.txt, in the order of sitemap.xml
const order = [...fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const rank = (u) => (order.indexOf(u) < 0 ? 999 : order.indexOf(u));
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
  `- Every page is also available as Markdown by adding ${MARKDOWN_HREF} to its address. Structured data (schema.org JSON-LD) is in each page and merged in graph.jsonld.`,
  '',
  ...sectionsOut.filter(([, items]) => items.length).flatMap(([title, items]) => [
    `## ${title}`,
    '',
    ...items.map((p) => `- [${p.key === '' ? 'Home' : p.name}](${p.url}${MARKDOWN_HREF}): ${p.description}`),
    '',
  ]),
  '## Optional',
  '',
  `- [Every page in one file](${urlOf('llms-full.txt')}): all pages as Markdown`,
  `- [Structured data](${urlOf('graph.jsonld')}): the organisation, places, services, events and fees as schema.org JSON-LD`,
  `- [Page text in chunks](${urlOf('rag/chunks.jsonl')}): for retrieval, one JSON record per section`,
  `- [Sitemap](${urlOf('sitemap.xml')})`,
  '',
].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
fs.writeFileSync(path.join(ROOT, 'llms.txt'), llms);
fs.writeFileSync(path.join(ROOT, 'llms-full.txt'), `# ${CFG.siteName}\n\n> ${CFG.summary}\n\n` + all.map((p) => p.md.trim()).join('\n\n---\n\n') + '\n');

// ---------- Review ----------

const descs = {};
for (const page of pages) {
  if (page.key === '404') continue;
  const d = page.doc.querySelector('meta[name=description]')?.getAttribute('content') || '';
  (descs[d] = descs[d] || []).push(page.key || '/');
  if (!d) review.push(`${page.key}: no meta description`);
  if (page.doc.querySelectorAll('h1').length !== 1) review.push(`${page.key}: should have exactly one h1`);
  page.doc.querySelectorAll('main img:not([alt])').forEach(() => review.push(`${page.key}: image with no alt attribute`));
  page.doc.querySelectorAll('main article h2:not([id])').forEach((h) => { if (!h.closest('nav')) review.push(`${page.key}: heading "${clean(h.textContent)}" has no id, so it cannot be linked to`); });
}
for (const [d, ks] of Object.entries(descs)) if (d && ks.length > 1) review.push(`Same description on ${ks.join(', ')}`);

console.log(`Metadata: ${pages.length - 1} pages, ${changed} updated, ${all.length} Markdown files, ${graphOut.length} nodes in graph.jsonld`);
if (review.length) console.log('To review:\n- ' + review.join('\n- '));
