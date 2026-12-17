// catalog.jsonld: a DCAT catalogue of every machine-readable version of the site, with what each
// is for, its format, the standard it follows, its size, its checksum and when its content last
// changed. Also robots.txt and the lastmod dates in sitemap.xml.

import fs from 'node:fs';
import path from 'node:path';
import { sha256 } from './util.mjs';

const IANA = (t) => ({ '@id': 'https://www.iana.org/assignments/media-types/' + t });

export function writeCatalog({ root, base, siteName, summary, org, release, latest, pages, forms, extra }) {
  const file = (rel) => {
    const buf = fs.readFileSync(path.join(root, rel));
    return { size: buf.length, sha: sha256(buf) };
  };
  const dist = (rel, { title, description, mediaType, conformsTo, modified }) => {
    const f = file(rel);
    return {
      '@type': 'dcat:Distribution',
      'dct:title': title,
      'dct:description': description,
      'dcat:downloadURL': { '@id': new URL(rel.replace(/(^|\/)index\.html$/, '$1'), base).toString() },
      'dcat:mediaType': IANA(mediaType),
      ...(conformsTo ? { 'dct:conformsTo': [].concat(conformsTo).map((c) => ({ '@id': c })) } : {}),
      'dcat:byteSize': f.size,
      'spdx:checksum': { '@type': 'spdx:Checksum', 'spdx:algorithm': { '@id': 'spdx:checksumAlgorithm_sha256' }, 'spdx:checksumValue': f.sha },
      ...(modified ? { 'dct:modified': modified } : {}),
    };
  };
  const ds = (id, title, description, distributions, more = {}) => ({
    '@type': 'dcat:Dataset', '@id': base + 'catalog.jsonld#' + id, 'dct:title': title, 'dct:description': description,
    'dct:publisher': { '@id': org }, 'dct:language': { '@id': 'http://id.loc.gov/vocabulary/iso639-1/en' },
    'dcat:distribution': distributions, ...more,
  });

  const datasets = [
    ds('structured-data', 'Structured data for the whole site',
      'Every page\'s schema.org graph merged into one file: the organisation, places, services, events, forms, every fee with a persistent identifier, and the charging rules that say what a person actually pays.',
      [dist('graph.jsonld', { title: 'Merged graph', description: 'JSON-LD. Uses schema.org and the Gloucester Bereavement Services vocabulary for charging rules.', mediaType: 'application/ld+json', conformsTo: ['https://schema.org/', base + 'vocab/gbs.jsonld'], modified: latest }),
       dist('vocab/gbs.jsonld', { title: 'Vocabulary', description: 'Definitions of the terms used where schema.org has none.', mediaType: 'application/ld+json', conformsTo: ['http://www.w3.org/2000/01/rdf-schema#'] })],
      { 'dcat:version': release, 'dct:modified': latest }),
    ds('ai-guide', 'Guide to the site for AI tools',
      'A map of every page with its description and key facts, and every page as Markdown in one file.',
      [dist('llms.txt', { title: 'llms.txt', description: 'Start here. Lists every page by section, with links to Markdown copies.', mediaType: 'text/markdown', conformsTo: 'https://llmstxt.org/', modified: latest }),
       dist('llms-full.txt', { title: 'llms-full.txt', description: 'Every page as Markdown, in one file.', mediaType: 'text/markdown', conformsTo: 'https://llmstxt.org/', modified: latest })],
      { 'dcat:version': release, 'dct:modified': latest }),
    ds('retrieval-chunks', 'Page text in chunks for retrieval',
      'One JSON record per section of each page, with a link to that section, the heading path, the date the page last changed, and the identifiers of any fees and charging rules it covers.',
      [dist('rag/chunks.jsonl', { title: 'Chunks', description: 'JSON Lines, one chunk per line.', mediaType: 'application/jsonl', conformsTo: 'https://jsonlines.org/', modified: latest }),
       dist('rag/pages.json', { title: 'Pages', description: 'One record per page: title, description, date last changed, fingerprint, Markdown address.', mediaType: 'application/json', modified: latest })],
      { 'dcat:version': release, 'dct:modified': latest }),
    ds('forms', 'Forms and documents',
      'The forms and policies people download from the forms page.',
      forms.map((f) => dist(f.file, { title: f.name, description: f.node.description, mediaType: f.node.encodingFormat })),
      { 'dcat:landingPage': { '@id': base + 'forms/' } }),
    ds('sitemap', 'Sitemap', 'Every page address, with the date its content last changed.',
      [dist('sitemap.xml', { title: 'sitemap.xml', description: 'XML sitemap.', mediaType: 'application/xml', conformsTo: 'https://www.sitemaps.org/protocol.html', modified: latest })]),
    ...pages.map((p) => ds('page/' + (p.key || 'home').replace(/\/$/, '').replace(/\//g, '-'), p.title, p.description, [
      dist(p.rel, { title: 'Web page', description: 'HTML, with schema.org JSON-LD in the head.', mediaType: 'text/html', modified: p.dateModified }),
      ...(p.md ? [dist(p.md, { title: 'Markdown', description: 'The main content of the page as Markdown.', mediaType: 'text/markdown', modified: p.dateModified })] : []),
    ], { 'dcat:landingPage': { '@id': p.url }, 'dct:modified': p.dateModified, 'gbs:contentFingerprint': p.fingerprint })),
  ];

  const catalog = {
    '@context': {
      dcat: 'http://www.w3.org/ns/dcat#',
      dct: 'http://purl.org/dc/terms/',
      foaf: 'http://xmlns.com/foaf/0.1/',
      spdx: 'http://spdx.org/rdf/terms#',
      xsd: 'http://www.w3.org/2001/XMLSchema#',
      gbs: base + 'vocab/gbs.jsonld#',
      'dct:modified': { '@type': 'xsd:date' },
      'dcat:byteSize': { '@type': 'xsd:nonNegativeInteger' },
    },
    '@id': base + 'catalog.jsonld#catalog',
    '@type': 'dcat:Catalog',
    'dct:title': `${siteName}: machine-readable versions`,
    'dct:description': `${summary} This catalogue lists every machine-readable version of the site, what each is for, its format, size and checksum, and when its content last changed. Compare a checksum or a page's content fingerprint with a cached copy to see whether it is still current.`,
    'dct:publisher': { '@id': org, '@type': 'foaf:Organization', 'foaf:name': siteName },
    'foaf:homepage': { '@id': base },
    'dcat:version': release,
    'dct:modified': latest,
    ...extra,
    'dcat:dataset': datasets,
  };
  fs.writeFileSync(path.join(root, 'catalog.jsonld'), JSON.stringify(catalog, null, 2) + '\n');
  return datasets.length;
}

export function writeSitemap(root, dateFor) {
  const p = path.join(root, 'sitemap.xml');
  const s = fs.readFileSync(p, 'utf8');
  const missing = [];
  const out = s.replace(/<url><loc>([^<]+)<\/loc>(?:<lastmod>[^<]*<\/lastmod>)?<\/url>/g, (m, loc) => {
    const d = dateFor(loc);
    if (!d) { missing.push(loc); return m; }
    return `<url><loc>${loc}</loc><lastmod>${d}</lastmod></url>`;
  });
  if (out !== s) fs.writeFileSync(p, out);
  return missing;
}

export function writeRobots(root, base, policy) {
  const lines = [
    '# Crawler policy for Gloucester Bereavement Services.',
    '# Built by scripts/build-meta.mjs from metadata.config.json. Edit the policy there.',
    '# Crawlers only read robots.txt at the root of a domain. On github.io this file sits in the',
    '# project folder and has no effect; it applies once the site has its own domain.',
    '',
    ...policy.flatMap((p) => [`User-agent: ${p.userAgent}`, ...(p.allow || []).map((a) => `Allow: ${a}`), ...(p.disallow || []).map((d) => `Disallow: ${d}`), '']),
    `Sitemap: ${base}sitemap.xml`,
    '',
    `# Guide for AI tools: ${base}llms.txt`,
    `# Catalogue of machine-readable versions: ${base}catalog.jsonld`,
    '',
  ];
  fs.writeFileSync(path.join(root, 'robots.txt'), lines.join('\n'));
}
