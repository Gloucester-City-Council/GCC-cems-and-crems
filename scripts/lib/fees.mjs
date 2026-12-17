// Reads the fee tables, gives every fee a persistent identifier, and applies the charging rules
// in charging-rules.json. Everything here is checked against the words on the pages: a rule that
// names a row, table or quote that is not on the page stops the build.

import { clean, norm, slug, money } from './util.mjs';

const isoDate = (s) => {
  const d = new Date(s + ' 12:00 UTC');
  return isNaN(d) ? null : d.toISOString().slice(0, 10);
};
const UNIT = { Y: 'ANN', M: 'MON', D: 'DAY' };
const duration = (iso) => {
  const m = /^P(\d+)([YMD])$/.exec(iso || '');
  return m ? { value: Number(m[1]), unitCode: UNIT[m[2]] } : null;
};

// ---------- Reading the tables ----------

export function readFees(page, url) {
  const main = page.doc.querySelector('main');
  const text = clean(main.textContent);
  const period = text.match(/These fees apply from (\d{1,2} \w+ \d{4}) to (\d{1,2} \w+ \d{4})\./);
  const validFrom = period && isoDate(period[1]);
  const validThrough = period && isoDate(period[2]);
  const label = validFrom && validThrough ? `${validFrom.slice(0, 4)}-${validThrough.slice(2, 4)}` : 'undated';
  const intro = clean(main.querySelector('.lede')?.textContent);
  const groups = [];
  for (const table of main.querySelectorAll('table.table--fees')) {
    const caption = clean(table.querySelector('caption')?.textContent);
    const section = table.closest('.section');
    const h2 = clean(section?.querySelector('h2')?.textContent);
    // Paragraphs between the section heading and its first table qualify the tables that follow,
    // up to the first sub-heading. A table after a sub-heading has no lead.
    const lead = [];
    if (section) {
      let open = true, tableSeen = false, mine = null;
      for (const el of section.querySelectorAll('h3, p, table')) {
        if (el.tagName === 'H3') open = false;
        else if (el.tagName === 'TABLE') { tableSeen = true; if (el === table) { mine = open; break; } }
        else if (open && !tableSeen && !el.closest('.note, nav, table')) lead.push(clean(el.textContent));
      }
      if (!mine) lead.length = 0;
    }
    const next = (table.closest('.table-wrap') || table).nextElementSibling;
    const note = next?.classList.contains('note')
      ? [...next.querySelectorAll('p')]
          .filter((p) => !(p.children.length === 1 && p.children[0].tagName === 'A' && clean(p.textContent) === clean(p.children[0].textContent)))
          .map((p) => clean(p.textContent))
          .join(' ')
      : '';
    const group = {
      caption, h2, name: h2 && h2 !== caption ? `${h2}: ${caption}` : caption,
      tableId: table.id, anchor: url + '#' + (table.id || section?.querySelector('h2')?.id || 'main'),
      lead: lead.join(' '), note, rows: [],
    };
    for (const tr of table.querySelectorAll('tbody tr')) {
      const name = clean(tr.querySelector('th')?.textContent);
      const feeText = clean(tr.cells[tr.cells.length - 1]?.textContent);
      const p = feeText.match(/^(From )?£([\d,]+\.\d\d)$/);
      if (!name || !p) { group.unreadable = (group.unreadable || []).concat(`${name} | ${feeText}`); continue; }
      const base = name.replace(/\s*\(includes VAT\)\s*$/i, '');
      const chargeId = `${url}#charge/${slug(caption)}/${slug(base)}`;
      group.rows.push({
        name, base, feeText, amount: p[2].replace(/,/g, ''), from: !!p[1], vat: /\(includes VAT\)/i.test(name),
        chargeId, offerId: `${url}#fee/${slug(caption)}/${slug(base)}/${label}`,
        page: page.key, table: caption, group, rules: [], add: {},
      });
    }
    groups.push(group);
  }
  const title = clean(page.doc.querySelector('h1')?.textContent);
  return { url, key: page.key, title, validFrom, validThrough, label, intro, groups };
}

// ---------- Rules ----------

export function applyRules(cfg, feePages, visibleText, errors) {
  const find = (sel, ctx) => {
    const fp = feePages[sel.page];
    if (!fp) { errors.push(`${ctx}: "${sel.page}" is not a fee page`); return []; }
    const groups = fp.groups.filter((g) => norm(g.caption) === norm(sel.table));
    if (!groups.length) { errors.push(`${ctx}: no table "${sel.table}" on ${sel.page}`); return []; }
    if (groups.length > 1) { errors.push(`${ctx}: more than one table "${sel.table}" on ${sel.page}`); return []; }
    const rows = groups[0].rows;
    const names = sel.rows || (sel.row ? [sel.row] : null);
    if (!names) return rows;
    return names.flatMap((n) => {
      const r = rows.filter((x) => norm(x.name) === norm(n));
      if (r.length !== 1) errors.push(`${ctx}: row "${n}" ${r.length ? 'appears more than once' : 'is not'} in table "${sel.table}" on ${sel.page}`);
      return r;
    });
  };

  const rowNames = new Set(Object.values(feePages).flatMap((fp) => fp.groups.flatMap((g) => g.rows.map((r) => norm(r.name)))));
  const funders = {};
  for (const [k, f] of Object.entries(cfg.funders || {})) {
    if (!norm(visibleText(f.checkOn)).includes(norm(f.name))) errors.push(`Funder "${f.name}" is not named on ${f.checkOn}`);
    funders[k] = { '@type': 'FundingScheme', '@id': f.url + '#funder', name: f.name, url: f.url };
  }

  const rules = [];
  for (const r of cfg.rules) {
    const ctx = `Rule ${r.key}`;
    const id = `${cfg.base}fees/#rule/${r.key}`;
    const targets = [];
    for (const sel of r.appliesTo) for (const row of find(sel, ctx)) targets.push({ row, sel });
    if (!targets.length) errors.push(`${ctx}: applies to no fees`);
    const related = (list) => (list || []).flatMap((s) => find(s, ctx));
    const extra = related(r.inAdditionTo);
    const components = related(r.components);
    const includedRows = (r.includes || []).filter((i) => i.row).flatMap((i) => find(i.row, ctx));
    const calcFrom = r.calculation ? find(r.calculation.from, ctx) : [];

    // Every quote must be on its page word for word.
    for (const e of r.evidence) {
      if (!norm(visibleText(e.page)).includes(norm(e.quote))) errors.push(`${ctx}: quote not found on ${e.page}: "${e.quote}"`);
    }
    // Every £ amount in a quote must be the price of a fee the rule names.
    const named = [...targets.map((t) => t.row), ...extra, ...components, ...includedRows, ...calcFrom];
    for (const e of r.evidence) {
      for (const m of e.quote.matchAll(/£([\d,]+\.\d\d)/g)) {
        const amt = m[1].replace(/,/g, '');
        if (!named.some((row) => row.amount === amt)) errors.push(`${ctx}: the quote gives £${m[1]}, which is not the price of any fee this rule names`);
      }
    }
    if (r.type === 'Total') {
      const sum = components.reduce((s, c) => s + Math.round(Number(c.amount) * 100), 0);
      for (const t of targets) if (Math.round(Number(t.row.amount) * 100) !== sum) errors.push(`${ctx}: ${money(t.row.amount)} is not the sum of its parts (${money(sum / 100)})`);
    }
    if (r.fundedBy && !funders[r.fundedBy]) errors.push(`${ctx}: unknown funder ${r.fundedBy}`);
    if (!['stated', 'interpreted'].includes(r.status)) errors.push(`${ctx}: status must be stated or interpreted`);
    if (r.status === 'interpreted' && !r.interpretation) errors.push(`${ctx}: an interpreted rule must say what the interpretation was`);

    const node = {
      '@type': 'gbs:ChargingRule',
      '@id': id,
      name: r.name,
      'gbs:ruleType': { '@id': 'gbs:' + r.type },
      'gbs:ruleStatus': { '@id': r.status === 'stated' ? 'gbs:Stated' : 'gbs:Interpreted' },
      ...(r.interpretation ? { 'gbs:interpretation': r.interpretation } : {}),
      ...(r.condition ? { 'gbs:condition': r.condition } : {}),
      'gbs:appliesTo': [...new Set(targets.map((t) => t.row.offerId))].map((i) => ({ '@id': i })),
      ...(r.amountPayable !== undefined ? { 'gbs:amountPayable': { '@type': 'MonetaryAmount', value: r.amountPayable, currency: 'GBP' } } : {}),
      ...(r.fundedBy ? { 'gbs:fundedBy': { '@id': funders[r.fundedBy]['@id'] } } : {}),
      ...(r.excludes ? { 'gbs:excludes': r.excludes } : {}),
      ...(calcFrom.length ? { 'gbs:calculatedFrom': { '@id': calcFrom[0].offerId }, 'gbs:calculation': `${money(calcFrom[0].amount)} (${calcFrom[0].name}) ${r.calculation.less ? 'less ' + r.calculation.less : ''}`.trim() } : {}),
      'gbs:evidence': r.evidence.map((e) => ({ '@type': 'gbs:Evidence', 'gbs:quote': e.quote, url: new URL(e.page, cfg.base).toString() })),
    };
    rules.push({ cfg: r, node, targets, extra, components, includedRows, calcFrom });

    // Attach what the rule means to each fee it covers.
    for (const { row, sel } of targets) {
      // Quotes for the fee's description: those on the fee's own page, or else the first one.
      // Row labels and headings are not sentences, so they are left out.
      const usable = r.evidence.filter((e) => !rowNames.has(norm(e.quote)) && e.quote.split(' ').length >= 5 && !/:$/.test(e.quote));
      const own = usable.filter((e) => e.page === row.page);
      row.rules.push({ rule: r, id, quotes: (own.length ? own : usable.slice(0, 1)).map((e) => clean(e.quote)) });
      const a = row.add;
      // Exemption and funding conditions belong to the amount payable, not to the fee as a whole.
      const cond = sel.condition || r.condition;
      if (cond && !['Exemption', 'ThirdPartyFunding'].includes(r.type)) (a.conditions ||= []).push(cond);
      const age = sel.age || r.age;
      if (age) a.age = age;
      if (r.amountPayable !== undefined) (a.payable ||= []).push({ amount: r.amountPayable, condition: sel.condition || r.condition });
      if (r.fundedBy) (a.funders ||= new Set()).add(funders[r.fundedBy]['@id']);
      if (r.type === 'IncludedCharge') {
        for (const i of r.includes || []) {
          const id = i.row ? find(i.row, ctx)[0]?.chargeId : `${feePages[row.page].url}#charge/included/${slug(i.name)}`;
          if (id && !(a.includes ||= []).includes(id)) a.includes.push(id);
        }
      }
      if (r.type === 'AdditionalCharge') (a.additionalTo ||= []).push(...extra);
      if (r.type === 'Total') a.totalOf = components;
      if (r.period) a.period = r.period;
      if (r.freePeriod) a.freePeriod = r.freePeriod;
      if (r.freeAllowance !== undefined) a.freeAllowance = r.freeAllowance;
      if (sel.term || r.term) a.term = sel.term || r.term;
      if (r.residency) a.residency = r.residency;
      if (r.excludes) a.excludes = r.excludes;
    }
    for (const base of extra) for (const { row } of targets) (base.add.addOns ||= []).push(row.offerId);
  }
  return { rules, funders };
}

// ---------- Nodes ----------

const quantity = (v, unit) => ({ '@type': 'QuantitativeValue', value: v, unitCode: unit });

export function offerNode(row, fp, org) {
  const a = row.add;
  const vat = row.vat ? { valueAddedTaxIncluded: true } : {};
  let priceSpec = null;
  const per = duration(a.period);
  if (row.from) priceSpec = { '@type': 'PriceSpecification', minPrice: row.amount, priceCurrency: 'GBP', ...vat };
  else if (per) priceSpec = {
    '@type': 'UnitPriceSpecification', price: row.amount, priceCurrency: 'GBP', ...vat,
    referenceQuantity: quantity(per.value, per.unitCode),
  };
  else if (a.totalOf) priceSpec = {
    '@type': 'CompoundPriceSpecification', price: row.amount, priceCurrency: 'GBP', ...vat,
    priceComponent: a.totalOf.map((c) => ({ '@type': 'UnitPriceSpecification', name: c.name, price: c.amount, priceCurrency: 'GBP' })),
  };
  else if (row.vat) priceSpec = { '@type': 'PriceSpecification', price: row.amount, priceCurrency: 'GBP', ...vat };

  // A plain description built from the page's own words, so a fee read on its own is not misleading.
  const quotes = [];
  for (const { quotes: qs } of row.rules) for (const q of qs) if (!quotes.some((x) => norm(x) === norm(q))) quotes.push(q);
  const years = fp.validFrom && fp.validThrough ? `, ${fp.validFrom.slice(0, 4)} to ${fp.validThrough.slice(0, 4)}` : '';
  const head = `${row.name}: listed fee ${row.from ? 'from ' : ''}${money(row.amount)}${years}${row.vat ? ', including VAT' : ''}, in the table "${row.group.name}" on the ${fp.title} page.`;
  const description = [head, ...(a.totalOf ? ['This is the total of the fees above it in the table, not an extra charge.'] : []), ...quotes].join(' ');

  const includes = (a.includes || []).map((i) => ({ '@id': i }));
  const age = a.age || {};
  return {
    '@type': 'Offer',
    '@id': row.offerId,
    name: row.name,
    ...(row.from ? {} : { price: row.amount, priceCurrency: 'GBP' }),
    ...(priceSpec ? { priceSpecification: priceSpec } : {}),
    ...(fp.validFrom ? { validFrom: fp.validFrom } : {}),
    ...(fp.validThrough ? { validThrough: fp.validThrough } : {}),
    itemOffered: { '@id': row.chargeId },
    offeredBy: { '@id': org },
    url: row.group.anchor,
    description,
    ...(row.rules.length ? { 'gbs:subjectToRule': [...new Set(row.rules.map((r) => r.id))].map((i) => ({ '@id': i })) } : {}),
    ...(a.conditions ? { 'gbs:condition': [...new Set(a.conditions)] } : {}),
    // What the person arranging the funeral pays, when, and who pays instead.
    ...(a.payable ? { 'gbs:amountPayable': a.payable.map((p) => ({
      '@type': 'MonetaryAmount', value: p.amount, currency: 'GBP', description: p.condition,
      ...(a.funders ? { 'gbs:fundedBy': [...a.funders].map((i) => ({ '@id': i })) } : {}),
    })) } : {}),
    ...(includes.length ? { 'gbs:includesCharge': includes } : {}),
    ...(a.additionalTo?.length ? { 'gbs:chargedInAdditionTo': a.additionalTo.map((r) => ({ '@id': r.offerId })) } : {}),
    ...(a.addOns ? { addOn: [...new Set(a.addOns)].map((i) => ({ '@id': i })) } : {}),
    ...(a.totalOf ? { 'gbs:totalOf': a.totalOf.map((r) => ({ '@id': r.offerId })) } : {}),
    ...(a.period ? { 'gbs:chargingPeriod': a.period } : {}),
    ...(a.freePeriod ? { 'gbs:freePeriod': a.freePeriod } : {}),
    ...(a.freeAllowance !== undefined ? { 'gbs:freeAllowance': a.freeAllowance } : {}),
    ...(a.term ? { 'gbs:termOfRight': a.term } : {}),
    ...(a.residency ? { 'gbs:residencyRequirement': a.residency } : {}),
    ...(age.minYears ? { 'gbs:minimumAge': quantity(age.minYears, 'ANN') } : age.minMonths ? { 'gbs:minimumAge': quantity(age.minMonths, 'MON') } : {}),
    ...(age.maxYears ? { 'gbs:ageLimit': quantity(age.maxYears, 'ANN') } : age.maxMonths ? { 'gbs:ageLimit': quantity(age.maxMonths, 'MON') } : {}),
    ...(age.includesStillborn ? { 'gbs:includesStillborn': true } : {}),
    ...(a.excludes ? { 'gbs:excludes': a.excludes } : {}),
  };
}

export function chargeNodes(fp, org) {
  const out = [];
  for (const g of fp.groups) for (const r of g.rows) {
    out.push({ '@type': 'Service', '@id': r.chargeId, name: r.base, category: g.name, provider: { '@id': org } });
  }
  return out;
}

export function includedChargeNodes(fp, rules, org) {
  const seen = new Map();
  for (const { cfg } of rules) for (const i of cfg.includes || []) {
    if (i.row) continue;
    const used = fp.groups.some((g) => g.rows.some((r) => r.rules.some((x) => x.rule === cfg)));
    if (!used) continue;
    const id = `${fp.url}#charge/included/${slug(i.name)}`;
    seen.set(id, { '@type': 'Service', '@id': id, name: i.name, description: 'Included in other fees. No separate price is published.', provider: { '@id': org } });
  }
  return [...seen.values()];
}

export function catalogNode(fp, name, offer) {
  return {
    '@type': 'OfferCatalog',
    '@id': fp.url + '#fees',
    name,
    url: fp.url,
    ...(fp.intro ? { description: fp.intro } : {}),
    itemListElement: fp.groups.filter((g) => g.rows.length).map((g) => ({
      '@type': 'OfferCatalog',
      '@id': g.anchor.replace(/#.*$/, '') + '#fees/' + slug(g.caption),
      name: g.name,
      url: g.anchor,
      ...([g.lead, g.note].filter(Boolean).length ? { description: [g.lead, g.note].filter(Boolean).join(' ') } : {}),
      itemListElement: g.rows.map(offer),
    })),
  };
}
