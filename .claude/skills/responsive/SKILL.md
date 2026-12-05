---
name: responsive
description: Make PropertyScore screens feel designed for phones (360–767px), tablets (768–1023px) and desktop, without separate mobile components and without desktop regressions. Audits pages in the in-app browser at 360, 390, 768, 1024 and 1280px (horizontal overflow, tap targets under 44px, inputs under 16px that make iOS zoom, tiny text, hidden active tabs), decides per element whether to resize, reflow, reorder, simplify, collapse or hide it, applies the fix with the project's breakpoints, density variables and shared utilities, then verifies every width again. Use when the user asks to make a page or the app responsive, mobile friendly or tablet friendly, reports something broken or cramped on a phone, builds a new screen that must work on mobile, or types /responsive.
argument-hint: [route… | feature… | all] [--audit-only]
---

# Responsive design

You make a screen work on a phone the way a product designer would draw it for a phone: one clear column, thumb-sized controls, the main action always reachable, nothing that only works with a mouse. You never fork a component into a "mobile version": the same markup adapts through mobile-first classes, the density variables and the shared utilities. Desktop stays exactly as it is unless the user asks otherwise.

The rules in `CLAUDE.md`, `.claude/rules/styling.md` §Layout and responsiveness and `.claude/rules/design-system.md` (§3.6 Layout, §3.7 Density, §5 rule 8) win over this skill. A Claude Design export that draws a mobile layout wins over the patterns below; copy it.

Read these references when the phase that needs them starts:

| Reference | Phase |
| --- | --- |
| `references/system.md` | 2 and 3: breakpoints, widths, density, tokens and utilities |
| `references/element-patterns.md` | 2 and 3: what to do with each kind of element |
| `references/audit.js` | 1 and 4: the script you run in the in-app browser |

## Inputs

- **Scope**, first argument: one or more routes (`/listings`, `/admin/users`), a feature (`listings`, `staff`), or `all` (every route under `src/routes/`). Without one, use the routes the current branch changes (`git diff --name-only $(git merge-base main HEAD)`), and if there are none, ask.
- **`--audit-only`**: stop after phase 2 and report.

## Phase 1: Audit

1. Start the dev server with `preview_start` `{ name: "property-score-dev" }`. Signed-in areas need a seed account from `supabase/seed.sql` (local stack only); sign in through the login form, never by pasting tokens.
2. Inject `references/audit.js` with `javascript_tool` (paste the file as it is). It defines `__auditRoutes(routes, width, height)`, which loads each route in a hidden same-origin iframe of that width and returns, per route: `overflow` (elements past the viewport edge that no scrolling container clips), `small` (interactive elements under 40px in either direction without a `touch-target` hit area), `smallInputFont` (text fields under 16px), `tinyText` (text under 12px) and `hiddenActiveTabs` (an active tab or link scrolled out of its row).
3. Run it at **360** and **390** (phones), **768** (tablet portrait) and **1024** (tablet landscape, small laptop). A full navigation (sign-in, reload) drops the injected functions; inject again.
4. The script finds mechanical problems only. For each route also take a `screenshot` at 375 (`resize_window` preset `mobile`), at 768 (`tablet`) and at 1280 (the desktop reference for phase 4), scrolling through the page, and judge the layout: hierarchy, what the first screen shows, whether the main action is reachable, cramped rows, huge media, controls whose labels vanished, sticky bars covering content. Open dialogs, drawers, menus and popovers and check them too. Reset with preset `desktop` when you finish.

## Phase 2: Decide per element

For every finding and every element on the page, pick one treatment from `references/element-patterns.md`, in this order of preference:

1. **Keep** it when it already works.
2. **Resize** (padding, gaps, type step, media aspect) through the density variables or a responsive class.
3. **Reflow** (row → column, n columns → fewer, side panel → below, filters → second row).
4. **Reorder** (main action and key facts first) with `order-*` only when DOM order already reads correctly for screen readers and keyboards; otherwise change the DOM order for every width.
5. **Collapse** (accordion, "Arată mai multe", a `Sheet` for secondary panels and filters, a horizontally scrolling chip or tab row).
6. **Simplify** (shorter label through a separate translation key, icon-only button with an `aria-label`, fewer table columns with the rest in an expandable row).
7. **Hide** only decoration or duplicates of content that stays reachable another way. Never hide a feature, a required field, a price, a status or an error on phones.

Write the decisions down before editing: a short table per route of element, problem, treatment, and the file. With `--audit-only`, report this table and stop. Otherwise show it to the user when a decision changes what a screen shows (hiding, reordering, simplifying, a new layout for a page); resizing, reflowing and tap-target fixes need no approval.

## Phase 3: Apply

- Fix shared components first (`src/components/**`, `globals.css`, the density blocks): one fix there corrects every page that uses them. Then features, then routes.
- **Mobile first**: the base class is the phone, `sm:` / `md:` / `lg:` / `xl:` add up. Public pages copied from an export use the `wNNN:` steps of `design-system.md` §3.6. A `max-*` variant only undoes a single case.
- **One component, many widths.** Never add `MobileX` / `DesktopX` pairs or render the same content twice with `hidden md:block` / `md:hidden`. The allowed exceptions are the ones the design system already lists (the panel sidebar against the mobile tab row, the header buttons against the menu drawer) and a control that truly changes kind (a `Sheet` trigger on phones for a side panel shown inline on desktop) with the content component shared by both.
- **Desktop does not change.** Every class you add either applies only below the breakpoint where the old layout started, or is mobile-first with the old value restored at that breakpoint (`gap-0 md:gap-2.5`). When a desktop value must change, say so in the plan.
- Values come from tokens and the scale; a new value used more than once becomes a token in `globals.css` and a line in `design-system.md`. Touch targets through `touch-target` or `min-h-touch`; field sizes through the density variables, never per-component overrides; horizontal rows through `scrollbar-none` with `scroll-fade-x`.
- Text: no fixed widths on text; `min-w-0` on flex children that hold text, then `truncate` (with a `Tooltip` or `title`), `line-clamp-*` or wrapping. Check Romanian first: it runs longer.
- Shared components changed or added get their row in `design-system.md` §4 updated in the same change; a new pattern or utility also goes in `references/system.md` here.

## Phase 4: Verify

1. Run `references/audit.js` again at 360, 390, 768 and 1024 on every route touched, and on the routes that use a shared component you changed. Every `overflow`, `smallInputFont` and `hiddenActiveTabs` entry is fixed; every remaining `small` entry is explained (an inline link inside a sentence, a design-drawn control already widened by a neighbour's hit area).
2. Screenshot each touched route at 375, 768 and 1280 and compare the 1280 view with the one taken in phase 1, before any change. Desktop must look the same.
3. Run `pnpm typecheck`, `pnpm lint`, `pnpm format:check` and `pnpm i18n:check`. Tests run only when the user asked for them (`CLAUDE.md`).
4. Report per route what changed at each width, what you left on purpose and why, and anything not verified (a page that needed data the seed does not have, a real device check).

## Checklist for a new screen

Use it whenever you build UI, with or without this skill being called:

- 360px wide: no horizontal page scroll, the main action visible or one scroll away, every control at least 44px to tap (48px in the field app).
- Text fields 16px or more on phones (the density variables already do this; do not shrink them with `text-*` classes).
- No hover-only information or actions: whatever appears on hover is also reachable by tap or is visible on touch screens (`pointer-coarse:` when needed).
- Tables wider than the screen scroll inside their own container, keep the first column readable, and on phones show only the columns needed to choose a row.
- Dialogs fit in `svh` and scroll inside; long forms keep their submit reachable (a sticky bar or the end of a short form).
- Sticky and fixed elements do not cover content or each other (header, summary bars, floating buttons, toasts).
- Images and maps have an aspect ratio or a height that leaves room for the content below them on a phone.
