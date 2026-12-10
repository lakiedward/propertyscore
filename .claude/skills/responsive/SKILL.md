---
name: responsive
description: Make PropertyScore screens feel designed for phones (360–767px), tablets (768–1023px) and desktop, without separate mobile components and without desktop regressions. Audits pages in the in-app browser at 360, 390, 768, 1024 and 1280px, both mechanically (horizontal overflow, tap targets under 44px, inputs under 16px that make iOS zoom, tiny text, hidden active tabs) and visually (uneven spacing between sections, decorative shapes and shadows spilling past the page gutter, panels with odd inner padding, inconsistent heading sizes, cramped or oversized blocks), decides per element whether to resize, reflow, reorder, simplify, collapse or hide it, applies the fix with the project's breakpoints, density variables and shared utilities, then verifies every width again. Use when the user asks to make a page or the app responsive, mobile friendly or tablet friendly, reports something broken or cramped on a phone, builds a new screen that must work on mobile, or types /responsive. Accepts a route, a feature, `all`, or a plain description of one page in Romanian or English ("pagina cu harta și anunțurile", "the admin screen where I approve listings"): it identifies that page, confirms it, and changes only that page.
argument-hint: [page description | route… | feature… | all] [--audit-only]
---

# Responsive design

You make a screen work on a phone the way a product designer would draw it for a phone: one clear column, thumb-sized controls, the main action always reachable, nothing that only works with a mouse. You never fork a component into a "mobile version": the same markup adapts through mobile-first classes, the density variables and the shared utilities. Desktop stays exactly as it is unless the user asks otherwise.

The rules in `CLAUDE.md`, `.claude/rules/styling.md` §Layout and responsiveness and `.claude/rules/design-system.md` (§3.6 Layout, §3.7 Density, §5 rule 8) win over this skill. A Claude Design export that draws a mobile layout wins over the patterns below; copy it.

Read these references when the phase that needs them starts:

| Reference | Phase |
| --- | --- |
| `references/system.md` | 1 to 3: breakpoints, widths, rhythm and spacing, density, tokens and utilities |
| `references/element-patterns.md` | 2 and 3: what to do with each kind of element |
| `references/audit.js` | 1 and 4: the audit, layout and before/after snapshot functions you load in the in-app browser |

## Inputs

- **Scope**, the arguments:
  - a **description of a page** in the user's own words, in Romanian or English: find the page as in "Identify the page" below. This is the usual way the skill is called.
  - one or more routes (`/listings`, `/admin/users`), a feature (`listings`, `staff`), or `all` (every route under `src/routes/`).
  - nothing: use the routes the current branch changes (`git diff --name-only $(git merge-base main HEAD)`); if there are none, ask which page.
- **`--audit-only`**: stop after phase 2 and report.

## Identify the page

When the scope is a description, turn it into exactly one route before anything else:

1. Pull the clues out of the description: words shown on the page (titles, buttons, tabs, labels), what the page shows or does (a map, a calendar, a form, a table of users), who uses it (visitor, signed-in user, admin, inspector) and where it sits (site, account panel, admin panel, field app, a wizard step, a dialog or drawer on a page).
2. Search for them:
   - visible text: `grep -rn` the Romanian and English files in `src/i18n/locales/{ro,en}/`, then find the key's users in `src/features/` and `src/components/`;
   - areas and section names: the sidebar and tab items in `src/components/layout/panel-navigation.ts`, the header and menu links in `src/components/layout/site-navigation.ts`;
   - routes: `find src/routes -name '*.tsx'` (folder names follow the URL: `_site` public, `_authenticated/account`, `/admin`, `/field`), and each route file's component, which leads to the feature page;
   - the implementation status in `CLAUDE.md`, which describes every built page in a sentence or two.
3. Resolve the result:
   - one route matches: state it in one line before going on (`→ /admin/listings, ModerationPage in features/moderation`), with the component file;
   - several match (the same words on two pages, or a part used on several pages such as the address step of `/check` and `/inspection`): ask the user which one with `AskUserQuestion`, one option per route with what tells them apart;
   - nothing matches: say which clues you searched and ask; never guess a page.
   - the description names a part of a page (a dialog, a drawer, a wizard step, a tab): the scope is that part, reached through its URL state (`?step=3`, `?tab=consent`, `?sheet=<id>`) or by opening it in the browser.
4. Note the URL state and data the page needs to show the described state (a search param, a seed record id, a role) and the seed account to sign in with.

## Staying inside one page

When the scope is one page, every change stays on that page:

- Change the page's own files: the route file, the feature components only that page renders, and the classes a page passes to a shared component through `className` or a variant prop.
- Before you edit a file, check who else imports it (`grep -rn "from '<module>'"` and the feature's `index.ts`). A file another page also renders is shared: do not change it silently.
- When the right fix is in a shared component (`src/components/**`, `globals.css`, a density variable, a component another page uses), stop and ask with `AskUserQuestion`: name the other pages that would change, and offer a fix limited to this page (a prop or `className` from the page) next to the shared fix. Apply the shared fix only on a yes, and then audit those other pages too in phase 4.
- Audit and screenshot only that page in phases 1 and 4, plus any other page a shared fix the user approved touches.
- Report anything you noticed on other pages as a follow-up; do not fix it.

## Phase 1: Audit

1. Start the dev server with `preview_start` `{ name: "property-score-dev" }`. Signed-in areas need a seed account from `supabase/seed.sql` (local stack only); sign in through the login form, never by pasting tokens.
2. Load `references/audit.js` into the page with `javascript_tool`. The dev server serves it, so no pasting is needed:
   ```js
   const src = await fetch('/@fs/<absolute project path>/.claude/skills/responsive/references/audit.js?raw').then((r) => r.text());
   (0, eval)(JSON.parse(src.slice(15).replace(/;\s*$/, '')));
   ```
   A full navigation (sign-in, reload) drops the functions; load it again. Keep each call under about 40 seconds: two or three routes per `__auditRoutes` call.
3. Take the **desktop reference** before any edit: `window.__before = { w1280: await __snapshot('<route>', 1280), w1024: await __snapshot('<route>', 1024) }`. It records the box of every element in `main`; phase 4 compares against it.
4. Run `__auditRoutes(routes, width)` at **360** and **390** (phones), **768** (tablet portrait) and **1024** (tablet landscape, small laptop). Per route it returns:
   - mechanical: `overflow` (elements past the viewport edge that no scrolling container clips), `small` (interactive elements under 40px without a `touch-target` hit area), `smallInputFont` (text fields under 16px), `tinyText` (text under 12px), `hiddenActiveTabs` (an active tab scrolled out of its row);
   - visual: `rhythm` (for each section band of `main`, consecutive bands of one colour counted as one, the visible space from its edge to its first and last content, ignoring content clipped inside a scrolling box) with `rhythmValues`, the distinct values, `unevenBands` (a band after the first whose top and bottom differ) and `offRhythm` (below 820px, a band that is not 40/64 for the first section or 64/64 for the others); `bleed` (painted elements, such as a backdrop shape, a shadowed card or an image, that cross the page gutter without being full-bleed); `panelPadding` (large rounded panels whose inner padding differs from the page's usual one); `headingSizes` (the distinct `h1`/`h2`/`h3` sizes).
5. The script finds what can be measured. Then do the **visual review** below on screenshots at 375 (`resize_window` preset `mobile`) and 768 (`tablet`), scrolling through the whole page with `window.scrollTo({ top, behavior: 'instant' })`. Open dialogs, drawers, menus and popovers and check them too. Reset with preset `desktop` when you finish.

### Visual review

Judge every screen as a designer reviewing a phone mock, not only as a bug list. Write down each finding even when the script did not report it:

- **Rhythm.** Every section on phones has 64px of visible space above and below its content, so both sides of a section boundary match; only the space under the header is 40px (`pt-10 pb-16` on the first section, `py-16` on the others; `system.md` §Rhythm). A photo's large drop shadow inside that space makes it look smaller: drop it on phones. This holds on every page, not only the one in scope: report other pages that break it. Count the space a heading's margin or a hero adds, not only the CSS padding. Inside one band, two blocks are separated by the same 64px, never by a padding plus another padding. Every `unevenBands` and `offRhythm` entry is a finding.
- **Gutters.** Content, cards, images and their decorations (backdrop shapes, offset shadows, floating badges) stay inside the page gutter unless they are full-bleed on purpose. A shape offset past the photo (`-right-7`) that touches the screen edge on a phone is a finding; every `bleed` entry is one.
- **Panels.** Large cards and panels on one page share one inner padding on phones (24px, `p-6`); 30–40px padding on a 345px card squeezes its text. A wrapper whose only job is to hold inner cards may be tighter; say so.
- **Hierarchy.** Headings of the same rank have the same size on one page; a section title never looks smaller than a card title next to it. Title, lead and action read in that order.
- **Proportions.** Media at most about half the first screen, no block that is mostly empty space, no line of text under about 20 characters because a column is too narrow, no orphaned single button or chip on its own row when a wrap would balance it.
- **Alignment.** Left edges line up down the page (headings, paragraphs, cards); centred and left-aligned blocks do not alternate without reason.
- **Density.** Lists, chips and stat tiles are neither cramped (touching edges, text over two lines inside a chip) nor stretched (one chip per row on a 375px screen).
- **First screen.** It shows what the page is and its main action, or the start of it.

## Phase 2: Decide per element

For every finding and every element on the page, pick one treatment from `references/element-patterns.md`, in this order of preference:

1. **Keep** it when it already works.
2. **Resize** (padding, gaps, type step, media aspect) through the density variables or a responsive class.
3. **Reflow** (row → column, n columns → fewer, side panel → below, filters → second row).
4. **Reorder** (main action and key facts first) with `order-*` only when DOM order already reads correctly for screen readers and keyboards; otherwise change the DOM order for every width.
5. **Collapse** (accordion, "Arată mai multe", a `Sheet` for secondary panels and filters, a horizontally scrolling chip or tab row).
6. **Simplify** (shorter label through a separate translation key, icon-only button with an `aria-label`, fewer table columns with the rest in an expandable row).
7. **Hide** only decoration or duplicates of content that stays reachable another way. Never hide a feature, a required field, a price, a status or an error on phones.

Treat every visual finding like a mechanical one: rhythm, gutter, panel and hierarchy findings are normally **Resize** (a phone value restored at the desktop step: `py-16 w820:py-24`, `p-6 w820:p-7.5`, `right-0 w820:-right-7`).

Write the decisions down before editing: a short table per route of element, problem, treatment, and the file. With `--audit-only`, report this table and stop. Otherwise show it to the user when a decision changes what a screen shows (hiding, reordering, simplifying, a new layout for a page); resizing, reflowing and tap-target fixes need no approval.

## Phase 3: Apply

- With a scope wider than one page, fix shared components first (`src/components/**`, `globals.css`, the density blocks): one fix there corrects every page that uses them. Then features, then routes. With one page, follow "Staying inside one page".
- **Mobile first**: the base class is the phone, `sm:` / `md:` / `lg:` / `xl:` add up. Public pages copied from an export use the `wNNN:` steps of `design-system.md` §3.6. A `max-*` variant only undoes a single case.
- **One component, many widths.** Never add `MobileX` / `DesktopX` pairs or render the same content twice with `hidden md:block` / `md:hidden`. The allowed exceptions are the ones the design system already lists (the header buttons against the menu drawer, the auth photo panel's brand row and title against the phone column's, the `PricingComparison` short column headers against the full ones) and a control that truly changes kind (a `Sheet` trigger on phones for a side panel shown inline on desktop) with the content component shared by both.
- **Desktop does not change.** Every class you add either applies only below the breakpoint where the old layout started, or is mobile-first with the old value restored at that breakpoint (`gap-0 md:gap-2.5`). When a desktop value must change, say so in the plan.
- Values come from tokens and the scale; a new value used more than once becomes a token in `globals.css` and a line in `design-system.md`. Touch targets through `touch-target` or `min-h-touch`; field sizes through the density variables, never per-component overrides; horizontal rows through `scrollbar-none` with `scroll-fade-x`.
- Text: no fixed widths on text; `min-w-0` on flex children that hold text, then `truncate` (with a `Tooltip` or `title`), `line-clamp-*` or wrapping. Check Romanian first: it runs longer.
- Shared components changed or added get their row in `design-system.md` §4 updated in the same change; a new pattern or utility also goes in `references/system.md` here.

## Phase 4: Verify

1. Run `references/audit.js` again at 360, 390, 768 and 1024 on every route touched, and on the routes that use a shared component you changed. Every `overflow`, `smallInputFont`, `hiddenActiveTabs` and `bleed` entry is fixed; `unevenBands` and `offRhythm` are empty; every remaining `small` or `panelPadding` entry is explained (an inline link inside a sentence, a wrapper that only holds inner cards).
2. Compare the desktop: `__compareSnapshots(__before.w1280, await __snapshot('<route>', 1280))`, and the same at 1024. `changed` must be 0, unless the plan said a desktop value changes. When the reference was not taken before editing, `git stash push -- src`, take it, then `git stash pop`.
3. Screenshot each touched route at 375 and 768 and repeat the visual review on them.
4. Run `pnpm typecheck`, `pnpm lint`, `pnpm format:check` and `pnpm i18n:check`. Tests run only when the user asked for them (`CLAUDE.md`).
5. Report per route what changed at each width, what you left on purpose and why, and anything not verified (a page that needed data the seed does not have, a real device check).

## Checklist for a new screen

Use it whenever you build UI, with or without this skill being called:

- 360px wide: no horizontal page scroll, the main action visible or one scroll away, every control at least 44px to tap (48px in the field app).
- Text fields 16px or more on phones (the density variables already do this; do not shrink them with `text-*` classes).
- No hover-only information or actions: whatever appears on hover is also reachable by tap or is visible on touch screens (`pointer-coarse:` when needed).
- Tables wider than the screen scroll inside their own container, keep the first column readable, and on phones show only the columns needed to choose a row.
- Dialogs fit in `svh` and scroll inside; long forms keep their submit reachable (a sticky bar or the end of a short form).
- Sticky and fixed elements do not cover content or each other (header, summary bars, floating buttons, toasts).
- Images and maps have an aspect ratio or a height that leaves room for the content below them on a phone.
- Sections share one vertical rhythm on phones (64px on both sides of every section boundary, 40px under the header), panels one inner padding, and nothing painted crosses the page gutter.
