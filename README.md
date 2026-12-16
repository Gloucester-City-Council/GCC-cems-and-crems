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
| `img/` | Photos and logo |
| `fonts/` | Newsreader and Work Sans |
| `sitemap.xml` | Every page address, for search engines |
| `pagefind/` | The search index. Built by `npm run build:search`. Do not edit by hand |
| `rag/` | The same page text cut into chunks (`chunks.jsonl`) and a page list (`pages.json`), for AI retrieval. Built by the same command |
| `scripts/build-search.mjs`, `rag.config.json`, `package.json` | The search build and its settings |
| `.github/workflows/search-index.yml` | Rebuilds the search index when pages change |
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
2. Edit the copy: `<title>`, `<meta name="description">`, breadcrumbs, `<h1>`, lede and content.
3. Check the `../` at the start of every link and stylesheet path. The number of `../` must match how many folders deep the page is.
4. Link to the new page from its section page. If it belongs in the main menu or footer, see the next section.
5. Add it to the "All pages" list on `search/index.html`. That list is what people see when search finds nothing, or when JavaScript is off. Search itself finds the page without it, after the next index build.
6. Add its address to `sitemap.xml`.

## Changing the menu, header or footer

The header, main menu, footer and display settings panel are copied into every page. To change them, make the same change in every `index.html` and in `404.html`. Use find and replace across the folder, then check a few pages at different depths.

`404.html` uses addresses that start with `/GCC-cems-and-crems/`, because GitHub Pages can show it at any address. If the site moves to another web address, change those paths.

## Search

The search page asks Pagefind, a search index built from the finished pages. The index reads only the `<main>` part of each page, so the menu and footer never show up in results. Short pages and short sections are indexed in full.

**Rebuilding.** When a page changes and the change is pushed to `main`, the workflow in `.github/workflows/search-index.yml` rebuilds `pagefind/` and `rag/` and commits them. To rebuild by hand:

```
npm install
npm run build:search
```

Commit the changed `pagefind/` and `rag/` files with your page change. The search page does not show new text until the index is rebuilt.

**Words people use that the pages don't.** The list near the top of the search script in `assets/site.js` (called `SYN`) points a word at a page. For example "died" points at the page called "When someone dies". Add a word there when a search that should work doesn't. Each entry names a page by the `data-key` of its link in the "All pages" list on `search/index.html`.

**Page text for AI.** `rag/chunks.jsonl` holds the page text in chunks of up to about 450 tokens, split at headings. Each record has the page address, a link to the nearest heading, and the text. Change `baseUrl` in `rag.config.json` when the site moves to its live address, then rebuild.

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

- **Photos:** several are much larger than they need to be. Four of them are PNG files totalling 6.8MB.
- **Maps:** the Google Maps embeds load as soon as a page opens, before any cookie choice.
- **Accessibility statement:** it doesn't yet have the sections the accessibility regulations require.

## Security

GitHub Pages cannot set HTTP headers, so each page carries its protections in `<meta>` tags in the head.

- **Content-Security-Policy:** scripts, styles, images, fonts and search files may only come from this site. The only outside source allowed is the Google Maps frame (`frame-src https://maps.google.com`). Inline scripts and inline `style` attributes are blocked, so put JavaScript in `assets/` and styles in `assets/site.css`. `'wasm-unsafe-eval'` is there because Pagefind search runs WebAssembly.
- **Maps:** Google Maps is not loaded until someone presses "Show map of ...". Until then no request goes to Google and no cookies are set. To add a map, put `<div class="map-slot" data-src="EMBED-URL" data-title="Map showing PLACE" data-place="PLACE"></div>` where it should appear. `assets/site.js` fills it in. Keep a "Get directions" link beside it for people without JavaScript.
- **Referrer:** only the site address is sent to other websites, never the full page address.
- **Not possible here:** `frame-ancestors` (stops other sites framing this one) and `X-Frame-Options` only work as headers. They need a host that can set headers.
- **Adding a new page:** copy the head from an existing page so it gets the same policy.
- **Search results** are built from text nodes, and only `<mark>` is kept, so nothing in the index can add markup to the page.
- **Workflow:** `npm ci --ignore-scripts`, write access limited to contents, and the branch name is passed as an environment variable.
