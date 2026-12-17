# GCC-cems-and-crems

Gloucester Bereavement Services website: Gloucester Crematorium, Coney Hill Cemetery and Gloucester Old Cemetery.

The site is plain HTML. Every page is its own `index.html` file in its own folder, and all pages share one stylesheet and one script. There is no framework or database, and the pages need no build to run. Edit a page by editing its HTML file. The only build step makes the search index (see Search below), and a workflow runs it for you.

## Running it locally

    python3 -m http.server 8000

Then open http://localhost:8000. Use a local server rather than opening the files directly, because the links point at folders (`fees/`), not files.

## What is where

| Path | Contents |
| --- | --- |
| `index.html` | Home page |
| `arranging-a-funeral/`, `cremation/`, `burials/`, `memorials/`, `visiting-us/`, `support/`, `fees/`, `funeral-directors/`, `gallery/` | One folder per section. The section's own page is the folder's `index.html`. Each page in the section has a folder inside it. |
| `contact/`, `accessibility/`, `forms/`, `search/` | Contact, accessibility statement, forms and search pages |
| `forms/` | The forms page (`forms/index.html`) and the Word and PDF forms it links to |
| `404.html` | "Page not found", shown by GitHub Pages for any address that doesn't exist |
| `assets/site.css` | All styles |
| `assets/site.js` | Menus, display settings, photo viewer and search |
| `assets/settings.js` | Applies saved display settings before a page is drawn |
| `img/` | Photos, logo and the two map images |
| `fonts/` | Newsreader and Work Sans |
| `sitemap.xml` | Every page address, for search engines |
| `pagefind/` | The search index. Built by `npm run build:search`. Do not edit by hand |
| `index.html.md` in every page folder | The page as Markdown, for AI tools. Built by `npm run build:meta`. Do not edit by hand |
| `rag/` | The page text in chunks for AI retrieval (`chunks.jsonl`) and a page list (`pages.json`). Built by the same command |
| `llms.txt`, `llms-full.txt`, `graph.jsonld`, `catalog.jsonld`, `vocab/gbs.jsonld`, `robots.txt` | The guide for AI tools, every page in one Markdown file, all the structured data, the catalogue of machine-readable versions, the vocabulary, and the crawler policy. Built by the same command |
| `provenance.json` | When each page's content last changed. Built by the same command. Commit it |
| `metadata.config.json` | Facts for the structured data that a page can't hold as data: positions, opening times, contact points, form deadlines, review dates, crawler policy |
| `charging-rules.json` | Who pays which fee and when: exemptions, funding, included and extra charges, residency, terms. Every rule quotes the page that states it |
| `scripts/` | `build-meta.mjs` (metadata) and its `lib/` modules, `build-search.mjs` (search index), `check-fees.mjs` (independent fee check), `build-maps.mjs` (map images, run by hand) |
| `rag.config.json`, `package.json` | Build settings |
| `.github/workflows/search-index.yml` | Rebuilds the metadata and search index when pages change, then checks every fee |
| `.nojekyll` | Tells GitHub Pages to publish the files as they are |

## Page addresses

Addresses follow the main menu, two levels at most. For example:

- `/cremation/` is the Cremation page
- `/cremation/collecting-ashes/` is a page in that section
- `/fees/cremation/` is the cremation fees page

The old site used addresses like `#/fees`. The home page sends those straight to the new address, so old links and bookmarks still work.

## Editing a page

Open the page's `index.html`. The content you will usually change sits between `<main id="main" tabindex="-1">` and `</main>`:

- the breadcrumb trail (`<nav class="breadcrumbs">`)
- the page title (`<h1 class="h1">`) and the sentence under it (`<p class="lede">`)
- the sections, one `<div class="section">` for each `<h2>`
- the contact box and related pages in `<aside class="sidebar">`

If you change the page title, also change the `<title>` in the `<head>` and the `<meta name="description">`, which is the summary search engines show.

If you add, remove or rename an `<h2>`, update both "On this page" lists. They appear twice: `otp--top` is shown on small screens and `otp--side` on large ones. Each link points at the heading's `id`.

### Building blocks

Copy an existing example from another page rather than writing these from scratch.

| What | Markup |
| --- | --- |
| Paragraph | `<p>` |
| Bulleted list | `<ul class="list">` |
| Highlighted note | `<div class="note">` |
| Button-style link | `<p class="cta"><a class="button">` |
| List of links with a description and file size | `<ul class="link-list">` with `<a class="link-row">` |
| Large links to other pages | `<ul class="cards">` with `<a class="card-link">` |
| Fee table | `<table class="table table--fees">`, always with a `<caption>` |
| Table with more than two columns | `<table class="table table--grid">` inside `<div class="table-wrap table-scroll" role="region" tabindex="0" aria-labelledby="...">` so it scrolls on small screens |
| Products with photos and prices | `<ul class="items">` with `<li class="item">` |
| Photo with caption | `<figure class="figure">` |
| Photo gallery | `<ul class="gallery">` with `<a class="gallery-item">` linking to the full-size photo |
| Map | `<div class="map">` |

Write phone numbers as links (`<a class="tel" href="tel:01452396902">01452 396 902</a>`) and email addresses as `mailto:` links. Every image needs `alt` text that describes it, and `width` and `height` set to the image's real size.

## Adding a page

1. Copy the folder of a similar page and rename it. Keep folder names lower case, with hyphens between words.
2. Edit the copy: `<title>`, `<meta name="description">`, breadcrumbs, `<h1>`, lede and content. Give every page its own description. Leave the block between `<!-- metadata` and `<!-- /metadata -->` alone: the build rewrites it.
3. Check the `../` at the start of every link and stylesheet path. The number of `../` must match how many folders deep the page is.
4. Link to the new page from its section page. If it belongs in the main menu or footer, see the next section.
5. Add it to the "All pages" list on `search/index.html`. That list is what people see when search finds nothing, or when JavaScript is off. Search itself finds the page without it, after the next index build.
6. Add its address to `sitemap.xml`.
7. Run `npm run build`, or push and let the workflow do it. This adds the page's metadata, its Markdown copy and its entry in `llms.txt`.

## Changing the menu, header or footer

The header, main menu, footer and display settings panel are copied into every page. To change them, make the same change in every `index.html` and in `404.html`. Use find and replace across the folder, then check a few pages at different depths.

`404.html` uses addresses that start with `/GCC-cems-and-crems/`, because GitHub Pages can show it at any address. If the site moves to another web address, change those paths.

## Search

The search page asks Pagefind, a search index built from the finished pages. The index reads only the `<main>` part of each page, so the menu and footer never show up in results. Short pages and short sections are indexed in full.

**Rebuilding.** When a page changes and the change is pushed to `main`, the workflow in `.github/workflows/search-index.yml` rebuilds the metadata, `pagefind/` and `rag/` and commits them. To rebuild by hand:

```
npm install
npm run build
```

Commit the changed files with your page change. The search page does not show new text until the index is rebuilt.

**Words people use that the pages don't.** The list near the top of the search script in `assets/site.js` (called `SYN`) points a word at a page. For example "died" points at the page called "When someone dies". Add a word there when a search that should work doesn't. Each entry names a page by the `data-key` of its link in the "All pages" list on `search/index.html`.

**Page text for AI.** See "Retrieval chunks" below.

## Metadata for search engines and AI

`npm run build:meta` (part of `npm run build`) adds a block to the `<head>` of every page and writes the files that AI tools and search engines read. Everything it says about a page is read from that page, or from a config file that the build checks against the page's words.

### In each page

- a canonical link, the page's one true address
- Open Graph tags, which set the title, description and photo shown when the page is shared
- a link to the page as Markdown (`index.html.md` in the same folder) and to the catalogue
- schema.org JSON-LD: one `@graph` that links the page to the site, the organisation, its places, services and events. Nodes share `@id`s across pages, so they join up into one graph.
- when the page's content last changed (`dateModified`), a fingerprint of its content, the service that maintains it, and the outside sources it links to (`citation`)

The home page also links to `llms.txt`, `llms-full.txt`, `graph.jsonld`, the chunks and the sitemap, and its graph lists them as a `DataCatalog`.

### Fees and charging rules

A listed fee is not always what a person pays. Every fee is published as an `Offer` with its own identifier, and `charging-rules.json` says what changes the amount payable.

| Rule type | Example on this site |
| --- | --- |
| Eligibility | The child cremation fees are by age; scattering ashes costs more when the cremation was elsewhere |
| Exemption | You do not pay for the burial or cremation of a child under 17 |
| Third-party funding | We claim child fees from the Children's Funeral Fund for England |
| Included charge | Cremation fees for people aged 17 or over include the medical referee fee and the mercury abatement fee |
| Additional charge | A 4pm service; extra photos for a slideshow; the organ |
| Residency | Burial rights cost more if the person who has died did not live in Gloucester |
| Recurring charge | Grave maintenance each year; holding ashes each month after the first |
| Term | Exclusive Right of Burial for 50, 75 or 99 years; 20 year memorials |
| Free allowance | The first three record searches are free |
| Calculation | A grave dug for three where the first burial is a child |
| Total | The cremated remains garden total is the sum of its three fees, not an extra fee |
| Exclusion | The Lavender Lane tablet is bought through a stonemason |

Each rule names the fee rows it covers by their exact text and table caption, and quotes the sentences on the site that state it. A rule is **stated** when the page says it and names the fees, or **interpreted** when deciding which fees it covers needed a reading of the page. Interpreted rules say what that reading was, and the service should confirm them. The build lists them every time it runs.

Terms schema.org does not have (amount payable, funded by, includes charge, and so on) are defined in `vocab/gbs.jsonld`, which is published with the site so every term resolves to a definition.

**Fee identifiers.** A charge keeps the same identifier from year to year, for example `fees/cremation/#charge/cremation-services/medical-referee-fee`. Each year's price is an offer with the year added: `fees/cremation/#fee/cremation-services/medical-referee-fee/2026-27`. Identifiers come from the table caption and the fee's wording, so changing either changes the identifier. Change them only when the charge itself changes.

**Changing fees each year.**

1. Change the prices in the fee tables and the "These fees apply from ... to ..." sentence on each fee page.
2. Run `npm run build`. If a rule names a fee that has been renamed or removed, or quotes a sentence that has changed, the build stops and says which. Update `charging-rules.json` to match the page.
3. Run `npm run check`.

**How the fees are checked.** Three ways, on every build:

1. The build stops if a rule names a row, table or quote that is not on the page word for word, if a £ amount in a quote is not the price of a fee the rule names, or if a total does not add up.
2. `npm run check` (`scripts/check-fees.mjs`) reads the fee tables straight from the HTML and compares every row with what was published: name, price, "From" prices, VAT, dates, descriptions and chunks. It shares no code with the build. The workflow runs it and stops before committing if anything disagrees.
3. People: the service confirms the interpreted rules, and records page reviews (below).

### Keeping it true

The build checks every phone number, email address, postcode and opening time in `metadata.config.json` against the text of the page it names, every form deadline against the forms page, and every position against Gloucester. If one has changed on the page and not in the config, the build stops and says which.

### Dates, reviews and releases

- **Date last changed.** `provenance.json` holds a fingerprint of each page's content (its visible text, link targets and images) and the date that content last changed. A page's date moves only when its fingerprint does, so tidying the HTML does not count as a change. Commit the file.
- **Date last reviewed.** Record a review in `metadata.config.json` under `reviews`, for example `"fees/cremation/": { "date": "2027-03-15", "by": "Bereavement Services Manager" }`. The page's structured data then carries `lastReviewed` and `reviewedBy`. No reviews are recorded yet.
- **Release.** Every build has a release identifier: the latest date any page changed, then a short hash of all the content, for example `2026-12-16.b31223ff0d`. It is in the graph, the catalogue, `llms.txt` and `rag/pages.json`. If the release has not changed, nothing has.
- **Checksums.** The catalogue gives a SHA-256 checksum and size for every file it lists. Each page's graph gives the checksum of its Markdown copy.

### Catalogue

`catalog.jsonld` is a DCAT catalogue (the W3C standard for data catalogues) of every machine-readable version of the site:

- the structured data and the vocabulary
- `llms.txt` and `llms-full.txt`
- the retrieval chunks
- the forms
- the sitemap
- each page as HTML and Markdown

For each one it gives what it is for, its format, the standard it follows, its size, checksum and date. Every page links to it with `<link rel="describedby">`. A system that cached the site can compare checksums or fingerprints to see what has changed.

### Retrieval chunks

`rag/chunks.jsonl` has one record per section of a page:

- **Sections:** every h2, h3 and h4 starts a section, and so does every table with a caption, so each fee table is its own chunk.
- **Links:** every chunk links straight to its section or table (`anchor_url`).
- **Left out:** the contact panel, related links and page navigation. A section that reads the same on several pages (such as "Paying" on the fee pages) is kept once, and lists the other pages in `also_on`.
- **Tables:** these stay as Markdown tables. A long table is split by rows, and every part repeats the caption, the header and the note under it.
- **Fee chunks:** these start with the sentences that qualify the fees, such as the dates, how VAT is shown and the section's opening sentence. They end with statements elsewhere on the site that change what the fees mean, quoted with their source. They list the identifiers of the fees and rules they cover (`fee_ids`, `rule_ids`).
- **Dates:** each chunk carries its page's date last changed and content fingerprint.

### For AI tools

- `llms.txt` lists every page with its description, grouped by section, plus key facts. It follows the format at llmstxt.org.
- `llms-full.txt` is every page as Markdown in one file.
- `graph.jsonld` is the structured data from every page merged into one file.

### Crawlers

`robots.txt` is built from `crawlerPolicy` in `metadata.config.json`. It allows all crawlers and gives the sitemap, the guide for AI tools and the catalogue. Crawlers only read it at the root of a domain, so it has no effect on github.io and applies once the site has its own address. Decide the council's policy for AI crawlers before then. `sitemap.xml` gets each page's date last changed as `lastmod`.

### Moving to the live address

Change `baseUrl` in `rag.config.json`, then run `npm run build`. Canonical links, Open Graph, the graph, fee identifiers, the vocabulary, the catalogue, `llms.txt`, the chunks and `robots.txt` all take their addresses from it. Fee identifiers and vocabulary terms change once, when the site moves, and stay the same after that.

### Not set yet

- **Licence:** set `licence` in `metadata.config.json` to say how the content may be reused, for example the Open Government Licence if the council uses it. The catalogue then states it.
- **Reviews:** no page review dates are recorded yet.

## Without JavaScript

Every page works without JavaScript:

- **Menu:** the main menu items are ordinary links to the section pages.
- **Photos:** each photo opens as an image file.
- **Search:** the search page lists every page.

With JavaScript, the menu items open dropdowns, photos open in a viewer, and search shows results.

## Display settings

The round button at the bottom left of every page opens the display settings: text size (up to 150%) and high contrast. Choices are saved in the browser and carried from page to page. All font sizes in `assets/site.css` are in `rem`, so the text size setting and the browser's own text size both scale the whole page.

## Accessibility

`ACCESSIBILITY-CHANGES.md` lists what an audit of the old site found and what this version has fixed.

## Not done yet

- **Accessibility statement:** it doesn't yet have the sections the accessibility regulations require.

## Security

GitHub Pages cannot set HTTP headers, so each page carries its protections in `<meta>` tags in the head.

- **Content-Security-Policy:** scripts, styles, images, fonts and search files may only come from this site. No outside source is allowed, and no page may contain a frame (`frame-src 'none'`). Inline scripts and inline `style` attributes are blocked, so put JavaScript in `assets/` and styles in `assets/site.css`. `'wasm-unsafe-eval'` is there because Pagefind search runs WebAssembly.
- **Maps:** the maps are plain images on this site, made from OpenStreetMap tiles, so nothing loads from Google or anywhere else and no cookies are set. `scripts/build-maps.mjs` stitches the tiles into `img/map-coney-hill.webp` and `img/map-old-cemetery.webp`, each with a smaller version for phones, with a marker at each site's position from `metadata.config.json` and the OpenStreetMap credit. The tiles are not kept in the repository, because everything on the branch is published and OpenStreetMap's tile usage policy does not allow redistributing tiles; `osm-tiles/` is in `.gitignore`. To rebuild a map, save the tiles while viewing the map at zoom 16 in `osm-tiles/crem/` or `osm-tiles/old/`, named `<prefix>_<x>_<y>.png`, then run `npm install --no-save sharp && node scripts/build-maps.mjs`. OpenStreetMap's licence requires the credit, so keep the caption "Map data © OpenStreetMap contributors" with its link under every map. Keep a "Get directions" link beside each map: it opens Google Maps only when someone chooses it.
- **Referrer:** only the site address is sent to other websites, never the full page address.
- **Not possible here:** `frame-ancestors` (stops other sites framing this one) and `X-Frame-Options` only work as headers. They need a host that can set headers.
- **Adding a new page:** copy the head from an existing page so it gets the same policy.
- **Search results** are built from text nodes, and only `<mark>` is kept, so nothing in the index can add markup to the page.
- **Workflow:** `npm ci --ignore-scripts`, write access limited to contents, and the branch name is passed as an environment variable.
