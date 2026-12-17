// A small vocabulary for what schema.org cannot say: who pays a fee, in what circumstances,
// what a fee already includes, and the sentence on the site that says so.
// It is published as vocab/gbs.jsonld so every term resolves to a definition.
// Where a schema.org term exists it is used instead (Offer, PriceSpecification, addOn, and so on).

export function vocabulary(base) {
  const file = 'vocab/gbs.jsonld';
  const ns = new URL(file, base).toString() + '#';
  const C = (id, label, comment, extra = {}) => ({ '@id': 'gbs:' + id, '@type': 'rdfs:Class', 'rdfs:label': label, 'rdfs:comment': comment, ...extra });
  const P = (id, label, comment, domain, range, extra = {}) => ({
    '@id': 'gbs:' + id, '@type': 'rdf:Property', 'rdfs:label': label, 'rdfs:comment': comment,
    'schema:domainIncludes': [].concat(domain).map((d) => ({ '@id': d })),
    'schema:rangeIncludes': [].concat(range).map((r) => ({ '@id': r })),
    ...extra,
  });
  const I = (id, type, label, comment) => ({ '@id': 'gbs:' + id, '@type': 'gbs:' + type, 'rdfs:label': label, 'rdfs:comment': comment });

  const terms = [
    C('ChargingRule', 'Charging rule', 'A rule that changes what a person pays for one or more fees: who qualifies, who does not pay, what is already included, and so on. Each rule quotes the sentences on the site that state it.', { 'rdfs:seeAlso': { '@id': 'http://purl.org/vocab/cpsv#Rule' } }),
    C('RuleType', 'Rule type', 'The kind of charging rule.'),
    C('RuleStatus', 'Rule status', 'Whether the site states the rule in words, or a reading of the site was needed to decide which fees it covers.'),
    C('Evidence', 'Evidence', 'A sentence or phrase on the site, quoted word for word, that states a rule.'),
    C('SubmissionRequirement', 'Submission requirement', 'When a form must reach the council, as stated on the site.'),
    I('Eligibility', 'RuleType', 'Eligibility', 'Who or what the fee is for, such as an age band or where a cremation took place.'),
    I('Exemption', 'RuleType', 'Exemption', 'Circumstances in which the person arranging the funeral does not pay the fee.'),
    I('ThirdPartyFunding', 'RuleType', 'Third-party funding', 'Someone other than the person arranging the funeral pays the fee.'),
    I('IncludedCharge', 'RuleType', 'Included charge', 'The fee already includes another charge, which must not be added again.'),
    I('AdditionalCharge', 'RuleType', 'Additional charge', 'The fee is paid on top of another fee.'),
    I('Residency', 'RuleType', 'Residency', 'The fee depends on whether the person who has died lived in Gloucester.'),
    I('RecurringCharge', 'RuleType', 'Recurring charge', 'The fee is charged again for each period.'),
    I('Term', 'RuleType', 'Term', 'How long the right or memorial paid for lasts.'),
    I('FreeAllowance', 'RuleType', 'Free allowance', 'A number of uses that are free before the fee applies.'),
    I('Calculation', 'RuleType', 'Calculation', 'The amount is worked out from other fees.'),
    I('Total', 'RuleType', 'Total', 'The row is the sum of other fees, not a separate charge.'),
    I('Exclusion', 'RuleType', 'Exclusion', 'Something the fee does not cover.'),
    I('Stated', 'RuleStatus', 'Stated', 'The site says this in words, and the fees it covers are named.'),
    I('Interpreted', 'RuleStatus', 'Interpreted', 'The site says this, but deciding which fees it covers needed a reading of the page. The service should confirm it.'),
    P('ruleType', 'rule type', 'The kind of rule.', 'gbs:ChargingRule', 'gbs:RuleType'),
    P('ruleStatus', 'rule status', 'Whether the rule is stated or interpreted.', 'gbs:ChargingRule', 'gbs:RuleStatus'),
    P('interpretation', 'interpretation', 'For an interpreted rule, the reading of the page that decided which fees it covers.', 'gbs:ChargingRule', 'schema:Text'),
    P('appliesTo', 'applies to', 'A fee the rule applies to.', 'gbs:ChargingRule', 'schema:Offer'),
    P('subjectToRule', 'subject to rule', 'A charging rule that applies to this fee.', 'schema:Offer', 'gbs:ChargingRule'),
    P('condition', 'condition', 'In plain words, when the fee or rule applies. The quoted evidence is the authority; this is a summary of it.', ['gbs:ChargingRule', 'schema:Offer'], 'schema:Text'),
    P('amountPayable', 'amount payable', 'What the person arranging the funeral pays when the condition in its description is met, which can differ from the listed price. When no amount payable applies, the listed price is what is paid.', ['gbs:ChargingRule', 'schema:Offer'], 'schema:MonetaryAmount'),
    P('fundedBy', 'funded by', 'Who pays the fee instead of the person arranging the funeral. On an amount payable, it applies when that amount\'s condition is met.', ['gbs:ChargingRule', 'schema:MonetaryAmount'], ['schema:Organization', 'schema:FundingScheme']),
    P('includesCharge', 'includes charge', 'A charge already included in this fee. Do not add it again.', 'schema:Offer', ['schema:Service', 'schema:Offer']),
    P('chargedInAdditionTo', 'charged in addition to', 'A fee this one is paid on top of.', 'schema:Offer', 'schema:Offer'),
    P('totalOf', 'total of', 'A fee that this row adds up. The row is a total, not a separate charge.', 'schema:Offer', 'schema:Offer'),
    P('calculatedFrom', 'calculated from', 'The fee an amount is worked out from.', 'gbs:ChargingRule', 'schema:Offer'),
    P('calculation', 'calculation', 'How the amount is worked out, in the words of the site.', 'gbs:ChargingRule', 'schema:Text'),
    P('chargingPeriod', 'charging period', 'How often the fee is charged, as an ISO 8601 duration.', 'schema:Offer', 'schema:Duration'),
    P('freePeriod', 'free period', 'An initial period that is not charged, as an ISO 8601 duration.', 'schema:Offer', 'schema:Duration'),
    P('freeAllowance', 'free allowance', 'How many uses are free before the fee applies.', 'schema:Offer', 'schema:Number'),
    P('termOfRight', 'term', 'How long the right or memorial paid for lasts, as an ISO 8601 duration.', 'schema:Offer', 'schema:Duration'),
    P('residencyRequirement', 'residency requirement', "Whether the fee depends on where the person who has died lived: 'resident' (lived in Gloucester), 'non-resident' or 'any'.", 'schema:Offer', 'schema:Text'),
    P('minimumAge', 'minimum age', 'The youngest age the fee applies to, inclusive.', 'schema:Offer', 'schema:QuantitativeValue'),
    P('ageLimit', 'age limit', 'The age at which the fee stops applying. A person who has reached this age uses a different fee.', 'schema:Offer', 'schema:QuantitativeValue'),
    P('includesStillborn', 'includes stillborn', 'The fee applies to a stillborn baby.', 'schema:Offer', 'schema:Boolean'),
    P('excludes', 'excludes', 'Something the fee does not cover, in the words of the site.', ['gbs:ChargingRule', 'schema:Offer'], 'schema:Text'),
    P('evidence', 'evidence', 'A quotation from the site that states the rule.', 'gbs:ChargingRule', 'gbs:Evidence'),
    P('quote', 'quote', 'The words on the site, exactly as written.', 'gbs:Evidence', 'schema:Text'),
    P('contentFingerprint', 'content fingerprint', 'A SHA-256 hash of the meaning of a page: the visible text of its main content, its link targets and image descriptions. It changes only when the content does, so it shows whether a cached copy is still current.', 'schema:WebPage', 'schema:Text'),
    P('submissionDeadline', 'submission deadline', 'When the form must reach the council.', 'schema:DigitalDocument', 'gbs:SubmissionRequirement'),
    P('minimumNotice', 'minimum notice', 'The least notice the council needs, as a quantity and unit.', 'gbs:SubmissionRequirement', 'schema:QuantitativeValue'),
    P('completedBy', 'completed by', 'Who usually fills the form in, in the words of the site.', 'schema:DigitalDocument', 'schema:Text'),
  ];

  const document = {
    '@context': {
      gbs: ns,
      schema: 'https://schema.org/',
      rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
      rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
      owl: 'http://www.w3.org/2002/07/owl#',
      dct: 'http://purl.org/dc/terms/',
    },
    '@graph': [
      {
        '@id': ns.slice(0, -1),
        '@type': 'owl:Ontology',
        'dct:title': 'Gloucester Bereavement Services vocabulary',
        'dct:description': 'Terms used in the structured data of this site where schema.org has none: charging rules, who pays, what a fee includes, quoted evidence, content fingerprints and form deadlines. Rules are modelled to sit alongside the EU Core Public Service Vocabulary (CPSV-AP) and can be mapped to it.',
        'rdfs:seeAlso': [{ '@id': 'https://schema.org/' }, { '@id': 'https://semiceu.github.io/CPSV-AP/' }],
      },
      ...terms,
    ],
  };
  const context = ['https://schema.org', { gbs: ns }];
  return { file, ns, document, context, terms: new Set(terms.map((t) => t['@id'])) };
}
