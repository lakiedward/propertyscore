# Element patterns

What each kind of element does on phones and tablets. Pick the first row that fits, then check the result at 360, 768 and 1024. "Phone" means below `md` (768) in panels and wizards, and below the export's step in public pages.

## Page structure

| Element | Phone | Tablet | Notes |
| --- | --- | --- | --- |
| Two or three columns of content | one column, the main column first | two columns from `md` where both are readable at 360px each, otherwise stack until `lg` | `grid gap-* lg:grid-cols-[…]`; the aside (summary, price card, score panel) goes after the main content unless it holds the main action |
| Side panel next to a list (queue, filters, details) | below the list, collapsible, or a `Sheet` opened from a button in the toolbar | stacked or `Sheet` until `lg` | the panel content is one component used in both places |
| Sticky aside (price card, score) | not sticky; a slim sticky bottom bar with the price and the main action when the page is long | sticky from `lg` | never two sticky bars at the bottom |
| Hero with media | text first, media below with a fixed aspect (4/3 or 16/9) and no more than about 45% of the screen height | side by side from the export's step | decorative floating cards over the media may shrink or hide on phones; a backdrop shape behind the photo moves inside the gutter |
| Section spacing | 64px above and below each band (`py-16`), except 40px under the header (`pt-10 pb-16` on the first section), restored at the step; 64px between two blocks inside one band, never two paddings added up | as desktop from the step | `system.md` §Rhythm; check with `offRhythm` |
| Band split into sub-bands of the same background | the second sub-band drops its top padding so the gap stays 64px | as drawn | |
| Large panel or feature card | `p-6`; the drawn 28–40px returns at the step | as drawn | a wrapper that only holds inner cards may stay tighter |

## Navigation

| Element | Phone | Tablet | Notes |
| --- | --- | --- | --- |
| Panel sidebar | the same sidebar in a left `Sheet` opened from the bar | sidebar from `md` | built in `PanelShell` |
| Tabs, status tabs, segmented filters | one scrolling row: `scrollbar-none scroll-fade-x`, `w-max` list, the active one scrolled into view | as desktop | never wrap tabs onto two lines |
| Header actions | into the menu drawer, keep the account control and the one main action | as the export draws it | built in `SiteHeader` |
| Breadcrumbs, back links | only the back link ("← Anunțurile mele") with `touch-target` | as desktop | |
| Stepper | numbers with the current label only | labels from `sm` | built in `Stepper` |
| Pagination | "Arată mai multe" (`LoadMoreButton`) | same | no numbered pages on phones |

## Controls and forms

| Element | Phone | Tablet | Notes |
| --- | --- | --- | --- |
| Text field, select, date | full width, 44px, 16px text | fields side by side in a `sm:grid-cols-2` grid where they belong together | never `text-body-sm` or smaller on a field below `sm` |
| Row of filters (search + selects) | search full width, the selects two by two in a `grid grid-cols-2`, chips in a scrolling row | one row from `sm` or `md` | selects `w-full min-w-0` on phones, their fixed width from the breakpoint |
| Filter bar over a map | selects on a second row (`grow basis-32`), never squeezed until their value disappears | as desktop | |
| Button groups | the main action full width or last on the right of a sticky bar; secondary actions as `outline` beside it or in a menu | inline | at most two buttons side by side at 360px; three or more wrap or move to a `DropdownMenu` |
| Icon-only and small buttons | 44px hit area through `touch-target` or `size-11` | same | |
| Choice tiles (`TilePicker`) | one per row when each tile has an icon and two lines; two per row for short labels | the designed grid | |
| Checkbox, radio, switch | the whole label row is the hit target | same | built in the primitives |
| Long forms | sections collapsed after the first, a sticky bar with save or continue | same | built in the listing editor and wizards |
| Keyboard type | `type`, `inputMode` and `autoComplete` set on every field (`tel`, `email`, `numeric`, `decimal`, `street-address`) | | changes which keyboard a phone opens |

## Data display

| Element | Phone | Tablet | Notes |
| --- | --- | --- | --- |
| Table with many columns | scrolls inside its container; first column readable; secondary columns may hide below `md` when the expandable row or the detail view shows them | all columns from `lg` if they fit | never shrink cells until text breaks letter by letter |
| Card grid | one column at 360px; two from `sm` when a card stays at least about 280px wide | three from `lg`, four from `xl` | image aspect fixed so cards line up |
| Stat cards | two per row | four per row | short labels; figures `tabular-nums` |
| Key–value lists | label above value | two columns from `sm` | |
| Calendars and boards | day view first; the week view scrolls sideways inside its panel; drag-and-drop has a tap alternative (select, then choose the target) | as desktop | |
| Maps | full width; height about 50–60svh inside a page, full screen in map-first pages; cooperative gestures on | as desktop | the list below is the accessible path |
| Charts | full width, fewer ticks, legend below | as desktop | |

## Overlays

| Element | Phone | Tablet | Notes |
| --- | --- | --- | --- |
| Dialog | nearly full width (16px margins), `max-h-svh` with the body scrolling, the footer always visible | 520–560px centred | `ConfirmDialog` does this |
| Drawer (`Sheet`) side panel | full width | its set width (420–640px) | |
| Popover, dropdown | at most the screen width minus 16px, flips above when there is no room | as desktop | Radix collision handling; set `collisionPadding` when it sits near an edge |
| Tooltip | never the only way to see information on touch | | show the text inline, in `title`, or behind a tap |
| Toast | bottom, 16px from the edges, above any sticky bottom bar | | |

## Media

| Element | Phone | Tablet | Notes |
| --- | --- | --- | --- |
| Photo mosaic | the large photo with "+N poze" on it, the small ones hidden or as a scrolling strip | as desktop | the gallery opens from any photo |
| Gallery | full screen, swipe or the previous / next buttons, pinch to zoom | same | built in `PhotoGallery` |
| Decorative illustrations, floating badges | smaller or hidden when they push content below the first screen | as desktop | hide with the breakpoint only when they are decorative (`aria-hidden`) |
| Backdrop shapes and offset shadows behind media | offset inwards so they stay inside the gutter, the media pulled in by the same amount | the drawn offsets | every `bleed` entry is a finding |

## Interaction details

- Hover effects stay, but nothing depends on them: actions revealed on hover are always visible on touch screens (`pointer-coarse:opacity-100`) or moved into a menu.
- Swipe and drag always have a button alternative.
- Sticky elements: at most one at the top (header) and one at the bottom (summary or action bar) at a time; the floating map / list toggle counts as the bottom one.
- Focus order follows the visual order at every width.
- Respect `prefers-reduced-motion` for any new transition (the global rule in `globals.css` already shortens durations).
