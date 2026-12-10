# The responsive system

One set of breakpoints, widths, densities and utilities for the whole app. The values live in `src/styles/globals.css` and `.claude/rules/design-system.md`; this page says which to use where.

## Device bands

| Band | Widths | Test at | Typical layout |
| --- | --- | --- | --- |
| Phone | 360–639 | 360, 390 | one column, full-width controls, tab rows that scroll, sheets for secondary panels |
| Large phone, small tablet | 640–767 | 640 | one column with two-column groups (fields, cards) |
| Tablet portrait | 768–1023 | 768 | panel sidebar appears (`md`), two columns, side panels still stacked |
| Tablet landscape, laptop | 1024–1279 | 1024 | side panels inline (`lg`), three or four card columns |
| Desktop | 1280+ | 1280, 1440 | the design export as drawn |

## Breakpoints

- **App shells, panels, wizards and new screens:** Tailwind's `sm` 640, `md` 768, `lg` 1024, `xl` 1280, `2xl` 1536, mobile first.
- **Public pages copied from a design export:** the export's max-width steps as `wNNN:` variants (`w480` … `w1180`, `design-system.md` §3.6). `wNNN:` applies above NNN px, `max-wNNN:` at NNN px and below.
- `short:` (height 640px or less, width above 920px) for low laptop screens only.
- No new breakpoints. A design that needs one adds it to `design-system.md` §3.6 and `globals.css` first.

## Widths and gutters

- Public pages: `page-wrap` (side margins 32px, 18px from 820px down, 15px from 520px down).
- Panels: the shell's main padding (20/16/40 on phones).
- Reading width: `max-w-copy` (68ch) for paragraphs, `max-w-narrow` 760px for forms and reports.
- Never a fixed `w-*` on something that holds text; use `min-w-0`, `max-w-*` and `basis-*` with `grow`.

## Rhythm and spacing

The space people see, not the CSS value, is what must match. Both sides of a boundary between two sections show the same space, 64px; only the space under the header is smaller, 40px. Absolutely positioned decorations count: a floating card that sits 16px above the section's padding adds 16px to what people see. Measure it with `__layout` (`rhythm`).

| What | Phone and tablet (below the desktop step, `w820` on public pages, `md` in panels) | Desktop |
| --- | --- | --- |
| First section under the header (hero, wizard intro, single-section page) | 40px visible above, 64px below, so its bottom matches the next section's top: `pt-10 pb-16` | as drawn, restored at the step (`pt-10 pb-16 w820:pt-16 w820:pb-26`) |
| Every other section band, top and bottom | 64px visible above and below: `py-16`, less any margin the first heading adds (`pt-12.5` when the title has `my-3.5`) | as drawn, restored at the step (`py-16 w820:py-24`) |
| Two blocks inside one band | 64px between them: one side keeps its padding, the other drops it (`pt-0 w820:pt-14`) | as drawn |
| Large card or panel, inner padding | 24px (`p-6`); 16px for a compact list card; tighter only for a wrapper that holds inner cards | as drawn |
| Gap between cards in a grid | 12–14px (`gap-3`, `gap-3.5`) | as drawn |
| Heading to its content | 28–36px (`mb-7` … `mb-9`) | as drawn |

- Decorations (backdrop shapes, offset shadows, floating badges) stay inside the gutter on phones: offset them inwards (`-top-3 right-0 bottom-6 left-6`) and pull the media in by the same amount (`right-3`), then restore the drawn offsets at the step.
- Section titles keep their `clamp()` size tokens; headings of the same rank match on one page.

## Density

`data-density` on the shell sets the control variables. On phones the `compact` density keeps 44px controls and 16px control text (`globals.css`), so panel forms are thumb-sized and iOS Safari does not zoom into a field on focus. Read the variables through the primitives (`Input`, `Select`, `Textarea`, `SearchSelect`, `DatePicker`); never override `text-*` or `h-*` on a field unless the override is 16px or more on phones.

| Variable | comfortable | compact | compact below 768 | field |
| --- | --- | --- | --- | --- |
| `--control-height` | 44 | 40 | 44 | 56 |
| `--control-font-size` | 16 | 15 | 16 | 17 |
| `--touch-min` | 44 | 44 | 44 | 48 |

## Type on small screens

- Display and section titles already use `clamp()` tokens (`text-display`, `text-hero-title`, `text-section`, `text-h1`, `text-h2`); do not add smaller mobile sizes on top of them.
- Body copy stays 16px (`text-body`); 14–15px for secondary lines; 12–13px for meta and captions; 10–11px only for photo captions and labels copied from a design (`text-micro`, `text-nav-sm`), never for sentences someone must read to act.
- Long words (Romanian compounds, emails, addresses) get `break-words` or `truncate` with a `title`.

## Utilities

| Utility | Use |
| --- | --- |
| `touch-target` | widens a control drawn smaller than 44px with an invisible centred `::after` hit area; not on absolutely positioned elements or inside elements that clip overflow; neighbours need at least `(44 - height) / 2` px between them or their hit areas overlap |
| `min-h-touch` | a row or list item that must itself be 44px tall (footer and menu links on phones) |
| `scrollbar-none` | a horizontally scrolling row of tabs, chips or filters |
| `scroll-fade-x` | fades the right edge of that row so people see it continues; give the row `pr-6` so the last item can scroll clear of the fade |
| `page-gutter-bleed`, `page-gutter-x` | a panel that reaches the screen edges on phones from inside a page-width block, or a bar padded to the page gutter |
| `page-wrap` | public page width; its left and right edges are the gutter nothing painted may cross unless full-bleed |
| `h-svh`, `min-h-svh`, `max-h-svh` | full-screen panels and dialogs; never `100vh` or `h-screen` (mobile browser bars) |

## Shared behaviour already built

- `PanelShell`: sidebar from `md`, below it a sticky forest bar sized like the site header whose menu button opens the sidebar itself (`SidebarBody`) in a full-width left `Sheet`.
- `SiteHeader`: one row below 821px, section links and the three buttons in the `SiteMenu` drawer.
- `Stepper`: labels only for the current step from 481 to 760px, none below 481px.
- `WizardSummaryBar`: sticky from `md`, the next button wraps its label instead of overflowing.
- `ConfirmDialog`: scrolls inside the screen when taller than it.
- `MapCanvas` `hasCooperativeGestures`: one finger scrolls the page past a map, two fingers move the map.
- `TextLink`, `PillLink`, `LoadMoreButton`, `Button` `size="nav"`: carry `touch-target`.
- `Logo` `isCompactOnPhones`: the 19px phone wordmark below 821px, the chosen size from `w820`.
- `StickyTabBar`: holds a tab row or switch on phones and sticks under the site header; `until` `sm` or `w820`.
- `useMediaQuery` with the named queries in `hooks/use-media-query.ts`: for a structure that changes per width (tabs on phones, columns on desktop), one tree at a time.
- `useActiveTabInView`: keeps the active tab of a scrolling row in view (`shouldAlwaysCenter` to centre it).
- `revealIfScrolledPast` and `preferredScrollBehavior` (`lib/scroll.ts`): bring back a block whose top went under the sticky header; smooth scrolling that respects reduced motion.
- `wizardPanelVariants`: a wizard step sits on the page below 821px and in a white card from `w820`.
- `TextLink` `hitArea="inline"`: a link inside a sentence, without the 44px area.
