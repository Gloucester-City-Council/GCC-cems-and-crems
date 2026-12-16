# Accessibility changes needed

Gloucester Bereavement Services prototype. Audited 16 December 2026 against `index.html` at commit `056209a`. Line numbers below refer to that commit.

Scope: the home page only (`#/`). The other pages in the site have not been audited yet.

The main problem is keyboard focus. Of the 56 items a keyboard user can tab to on the home page, 31 show no visible focus. They sit on the dark green header, venues band and footer, and the focus outline is the same dark green. The two changes under "Must fix" are the ones to make before go-live.

## Status after the rebuild as plain HTML pages

The site has since been rebuilt as one HTML page per folder. The old single-file `index.html` that the line numbers below refer to has been replaced. All six changes are in the new version:

| Change | Status |
|---|---|
| 1. Focus on dark green surfaces | Fixed. The header, venues band and footer carry the class `dark`, and focused items on them get a yellow outline (`assets/site.css`). The white dropdown panels keep the dark outline. |
| 2. Accessibility tools panel order | Fixed. The panel now comes after its button, focus moves into it when it opens, and Escape closes it and returns focus to the button. The panel is now called "Display settings" and keeps text size and high contrast only. |
| 3. Menu `aria-controls` | Fixed. The dropdown panels are always in the page, hidden with the `hidden` attribute until opened. |
| 4. Content outside page regions | Fixed. The utility bar is inside `<header>` and Back to top is inside `<main>`. |
| 5. Phone numbers that can't be tapped | Fixed. Every phone number and email address in the text is a link. On the venue cards, the link is on the heading, so the Mulberry Room number can be tapped on its own. |
| 6. Naming The Arbor | Done. A line under "Two spaces on site at Coney Hill" says both rooms are in The Arbor. |

**Checks on the rebuilt site (all 50 pages):**
- axe-core found no WCAG 2.2 A or AA violations.
- Every link, anchor and image resolves.
- The HTML validates (html-validate, recommended rules).
- At 320px no tested page scrolls sideways. The 4-column table on "Types of cremation service" scrolls inside its own box.
- Focus is visible on every tab stop of the home page.

**Still open:**
- The accessibility statement still needs the legally required sections from the model statement: compliance status, non-accessible content, the enforcement procedure and the date it was prepared.
- Screen reader testing.
- Windows high contrast mode.
- The Google Maps embeds load before any cookie choice.

## How it was tested

- The page was fetched with the Web-get MCP and rendered in headless Chrome. React 18.3.1 and the Newsreader and Work Sans fonts were served from local copies.
- Widths tested: 1280px and 320px, plus 768px and 1024px for the accessibility tools button.
- Automated rules: axe-core 4.11, with the WCAG 2.2 A and AA tags and the best-practice tags.
- Keyboard: a scripted Tab walk through every focusable item, recording its focus style.
- Colour pairs and HTML fragments were checked with the Accessibility MCP. Its classifications are quoted as it returned them, and my reading is marked separately where it differs.

## Must fix

### 1. Focus is invisible on the dark green surfaces

**WCAG:** 2.4.7 Focus Visible (AA) and 1.4.11 Non-text Contrast (AA).

**Problem.** Line 321 sets one focus style for the whole page: a 3px `#1c2b23` outline with a brown ring, `rgba(156, 90, 44, 0.28)`. On a white or cream background it shows clearly. On the dark surfaces it doesn't:

| Surface | Line | Background | Outline | Brown ring |
|---|---|---|---|---|
| `<header>` | 416 | `#1c2b23` | 1:1 (same colour) | 1.28:1 |
| Venues band ("Two spaces on site at Coney Hill") | 539 | `#21382c` | 1.17:1 | 1.23:1 |
| `<footer>` | 916 | `#1c2b23` | 1:1 (same colour) | 1.28:1 |

The Accessibility MCP classified each of these colour pairs as a **failure**. It measured them against the 1.4.3 text threshold. For a focus indicator the governing criteria are 1.4.11 and 2.4.7, which need 3:1, and every pair fails that as well.

**Affected at 1280px:**
- the site name link (line 418)
- the six menu buttons (line 430)
- the Mulberry Room and Willows Tea Room cards (lines 543 and 548)
- the 22 text links in the footer

**Also affected at mobile widths:**
- the Menu button (line 423)
- "Call 01452 396 902" (line 422)
- the extra Fees and Contact links in the open menu (lines 451 and 452)

**Change.**

1. Add a `data-dark` attribute to the three dark containers: the `<header>` on line 416, the venues band `<div>` on line 539, and the `<footer>` on line 916.
2. Add this after line 321:

```css
[data-dark] a:focus-visible,
[data-dark] button:focus-visible {
  outline-color: #ffdd00;
  box-shadow: none;
}
/* The dropdown panels inside the header are white: keep the dark outline there. */
[data-dark] [data-r="dd"] a:focus-visible {
  outline-color: #1c2b23;
  box-shadow: 0 0 0 7px rgba(156, 90, 44, 0.28);
}
```

Use an attribute rather than `header` and `footer` selectors. The yellow is too faint on light backgrounds: 1.35:1 on white and 1.21:1 on the cream `#f6f2eb`. The attribute keeps the rule off the white dropdown panels, and off the cream utility bar if change 4 moves it inside `<header>`.

`#ffdd00` measures 10.99:1 on `#1c2b23` and 9.36:1 on `#21382c` (Accessibility MCP, contrast calculation, pass). The site already uses this yellow for focus on the footer logo (line 956).

**Design decision to make separately.** The page uses two focus styles:
- the dark outline with a brown ring, on most items
- a GOV.UK-style yellow block, on the directions links, Back to top, the fee tabs and the link cards (`style-focus` on lines 522–533, 609–622, 729, 805 and 910)

The change above fixes the failing contrast only. Settling on one style is a separate decision.

**Check it's fixed.** Tab through the home page at 1280px and at 320px with the menu open. Every focused item in the header, venues band and footer should show a yellow outline. Items inside an open dropdown should still show the dark outline.

### 2. The accessibility tools panel comes before its button in the tab order

**WCAG:** 2.4.3 Focus Order (A).

**Problem.**
- Opening the panel with the "Accessibility tools" button leaves focus on the button.
- Pressing Tab then leaves the page, because the panel (`role="dialog"`, line 967) comes before the button (line 1060) in the source.
- The panel's controls can only be reached with Shift+Tab, which a keyboard user has no reason to try.

**Change.**

1. Move the dialog `<div>` (lines 967–1045) so it comes after the launcher `<button>` (lines 1060–1067), inside the same `<div data-a11y-ui="root">` (line 965).
2. Change that root `<div>` from `flex-direction: column` to `flex-direction: column-reverse`, so the panel still appears above the button.
3. The mobile rule on line 391 (`[data-a11y-ui="root"] > [role="dialog"]`) uses a child selector, so it still matches after the move.
4. Optional, and better: in `togglePanel` (line 3895), move focus to the "Close accessibility tools" button when the panel opens.
5. Keep the existing Escape handling (line 3353). It closes the panel and returns focus to the launcher, which is correct.

**Check it's fixed.** Tab to "Accessibility tools" and press Enter, then press Tab. Focus should land inside the panel, and Tab should move through its controls in order. Escape should close the panel and put focus back on the launcher.

## Should fix

### 3. Menu buttons point to panels that don't exist until opened

**WCAG:** 4.1.2 Name, Role, Value (A).

**Problem.** Each menu button (line 430) has `aria-controls="{{ g.panelId }}"`. The panel it names is only rendered when the menu is open, because of `<sc-if value="{{ g.open }}">` on lines 431–447. While the menu is closed, the reference points to nothing.

- **MCP result:** the static fragment check classified this as a **failure** (4.1.2), because the ID was not found.
- **Browser result:** the reference resolves once a menu is opened, and axe-core did not flag it.
- **My reading:** low impact, but a screen reader may announce a broken relationship.

**Change.** Pick one:
- Always render the panel, and hide it with the `hidden` attribute while `g.open` is false.
- Or remove `aria-controls` from the menu buttons. It is optional on a disclosure button, and `aria-expanded` already carries the open or closed state.

The mobile Menu button (line 423) is fine as it is. Its target, `site-nav`, always exists.

### 4. Content outside the page regions

**WCAG:** not a WCAG failure. axe-core best-practice rule `region` (moderate).

**Problem.** Screen reader users who move between page regions (header, navigation, main, footer) will miss two blocks:
- The utility bar (lines 404–414), with Skip to content, Fees and charges, Forms and documents, Contact us, the opening hours and the phone number. It sits before `<header>`.
- The Back to top link (lines 909–914). It sits between `</main>` and `<footer>`.

**Change.**
- Move the utility bar `<div>` inside `<header>` as its first child. The header's padding is on its inner wrapper, so the layout won't move. Make this after change 1, so the yellow focus rule doesn't reach the cream bar.
- Move the Back to top wrapper to the end of `<main>`. Don't put it in `<footer>`: its dark text is styled for a white background.

## Content and design (not WCAG failures)

### 5. Phone numbers that can't be tapped

- **"Speak to someone":** the number is the largest text in that panel, but it's a plain `<span>` (line 568, `{{ homePhone }}`). Make it a `tel:01452396902` link, as the utility bar (line 412) and the mobile header (line 422) already do.
- **Mulberry Room:** the number 01452 396705 sits inside the whole-card link (line 546), so on a phone it can't be tapped or selected on its own. Moving it out of the card, or giving the card a single link on the heading instead of the whole card, would fix this.

### 6. Name The Arbor next to the two venue cards

Both venue cards (lines 543 and 548) link to `#/the-arbor`, whose title is "The Arbor". The Arbor page explains that the building holds both the Mulberry Room and the Willows Tea Room. The home page section heading is "Two spaces on site at Coney Hill" and never names The Arbor, so someone selecting "The Mulberry Room" lands on a page with a different name.

Link purpose (2.4.4) is met, because the destination has a section for each room. This is about clarity. Naming The Arbor in the heading, or in a line under it, would close the gap.

## No change needed

**Checked on the rendered home page:**
- axe-core found no WCAG 2.2 A or AA violations. This covers automated rules only.
- **Text contrast:** all 82 visible text items meet the threshold. The lowest is 5.37:1, on the "Every Wednesday" label and the "Contact us" button.
- **Reflow:** no sideways scrolling at 320px.
- **Text spacing:** the 1.4.12 overrides clip nothing.
- **Target size:** every control is at least 24px. The one smaller one is a link inside a sentence, which is exempt.
- **Keyboard order:** logical.
- **Skip link:** works, and its target `<main>` has `tabindex="-1"`.
- **Menus:** the dropdowns open with Enter, Tab moves into them, and Escape closes them and returns focus. The mobile menu has no axe violations when open.
- **Page structure:** one H1, no skipped heading levels, `lang="en-GB"`, and a page title.
- **Images and frames:** every image has alt text and both map iframes have titles.
- **New tabs:** links that open a new tab say so in the link text.
- **Motion:** the reduced-motion setting is respected.
- **Focus not hidden (2.4.11):** the fixed accessibility tools button doesn't hide focused items at 768px or 1024px. The most it covers is 8% of the footer logo link.

**Accessibility MCP warnings left as they are.** The fragment check returned four **warnings** (4.1.2) on `aria-label` for the ×, − and + buttons and on the launcher. These are not confirmed failures.
- The first three are symbol-only buttons, so `aria-label` is the right way to name them.
- The launcher's name, "Accessibility tools", starts with its visible text, "Accessibility", so 2.5.3 Label in Name is met.

## Not tested yet

- Screen readers (NVDA, JAWS, VoiceOver)
- Browser zoom to 200% and 400% in a real browser
- Windows high contrast and forced colours mode
- The other pages, including:
  - fee tabs
  - gallery lightbox
  - fee tables
  - forms and documents list
  - search results
- The inside of the Google Maps embeds, which were blocked in the test environment
- Photo content, because the images weren't downloaded for the test
