---
paths:
  - 'src/**/*.tsx'
  - 'src/**/*.css'
  - 'components.json'
---

# Styling rules

Which tokens and components exist, their values and their meaning are defined in `.claude/rules/design-system.md`; this file governs how styling code is written.

## Rules

- **Tailwind 4 utilities in `className`** for layout, spacing, typography, colour and radius. Configuration is CSS-first in `src/styles/globals.css` (`@import "tailwindcss"`, `@theme`, the tokens); no `tailwind.config.js` unless a plugin requires one.
- **Colours only through semantic tokens** (`bg-background`, `text-foreground`, `text-muted-foreground`, `bg-primary`, `border-border`, `text-destructive`, and the PropertyScore tokens such as `bg-cta`, `text-brand`, `bg-trust-physical`, `text-data-declared`) defined as CSS variables in `globals.css` with the shadcn names plus the design-system additions. Never a raw hex, `rgb()` or Tailwind palette class (`text-gray-500`, `bg-blue-600`) in components; a new colour is a new token used in both themes.
- **No arbitrary values for magic numbers** (`p-[13px]`, `w-[37%]`, `text-[0.7rem]`). Use the scale; when the design truly needs an off-scale value used more than once, add a token. Arbitrary values are allowed for CSS-variable references, grid templates (`grid-cols-[9rem_1fr]`) and one-off values copied exactly from a design export (a single title size, weight or tracking that appears once).
- **Merge classes with `cn()`** from `@/lib/utils` whenever a component accepts `className` or classes are conditional; never template-string concatenation. `@/lib/utils` registers the design-system font sizes, tracking and radii with the merger, so `text-caption` and `text-foreground` survive together; the shadcn CLI writes `import { cn } from 'cn'`, which is changed to `@/lib/utils` when a primitive is added.
- **Variants with `cva`** (`class-variance-authority`) as the shadcn components do; never a chain of ternaries producing class strings.
- **No `@apply`**, no CSS Modules, no inline `style` except for values computed at runtime (a progress width, a chart colour from data). When the same set of classes repeats, extract a component.
- Long class lists are fine; `prettier-plugin-tailwindcss` orders them.

## Components

- shadcn/ui is added with `pnpm dlx shadcn@latest add <name>` into `src/components/ui/`; the files are ours. Edit them only for system-wide changes, and replace their hidden English strings with `t()` on add (`.claude/rules/i18n.md`).
- Feature-specific looks wrap a primitive in a feature component; never fork a primitive into a feature folder.
- Use the existing primitive before writing markup: `Button`, `Input`, `Field`, `Dialog`, `Sheet`, `DropdownMenu`, `Select`, `Tabs`, `Card`, `Badge`, `Skeleton`, `Alert`, `Tooltip`, `Table`, `Calendar`. Never a hand-built modal, menu, popover or select.
- Toasts only through `sonner`'s `toast` (normally from the global mutation error handler); one `<Toaster />` in the app root.

## Layout and responsiveness

- Mobile first: base classes target phones, `sm:` 640, `md:` 768, `lg:` 1024, `xl:` 1280 add up. Public pages copied from a design export use the design's breakpoints (`w480` … `w1180`, `design-system.md` §3.6); no other custom breakpoints. `max-*` variants are allowed only for a change that applies below the desktop layout and leaves desktop as drawn: `max-md:` for phones, `md:max-lg:` for tablets, `max-lg:` for both (the admin panels are adapted this way, one width range at a time); anything else is written mobile first.
- No horizontal page scroll at 360px; wide tables scroll inside their own container.
- Text containers wrap or truncate with `truncate` + `Tooltip`; never fixed widths on text-bearing elements (Romanian strings are longer).
- **One component for every width.** Adapt a component with mobile-first classes, the density variables and the shared utilities; never a second "mobile" copy of it, and never the same content rendered twice with `hidden md:block` / `md:hidden`. The exceptions are those the design system lists (the header buttons against the menu drawer, the auth photo panel's brand row and title against the phone column's, the `PricingComparison` short column headers against the full ones, and the components that switch their structure in JavaScript through `useMediaQuery`, listed in `design-system.md` §3.6) and a secondary panel that becomes a `Sheet` on phones, with its content component shared.
- **Phones get thumb-sized, zoom-free controls:** every control at least `--touch-min` to tap (`touch-target` or `min-h-touch`), text fields at 16px or more below `md` (the density variables do it; never shrink a field with a `text-*` class on phones, because iOS Safari zooms into fields under 16px), nothing reachable only on hover.
- Horizontally scrolling rows (tabs, chips, filters) use `scrollbar-none` with `scroll-fade-x`, keep the active item in view and never wrap onto two lines.
- Desktop stays as drawn: a responsive change applies below the breakpoint where the desktop layout starts, or restores the desktop value at it (`gap-0 md:gap-2.5`).
- One rhythm on phones: every section has 64px of visible space above and below its content, so both sides of a section boundary match, and only the space under the header is 40px, one inner padding for large panels, nothing painted past the page gutter (`design-system.md` §3.6).
- Smooth scrolling from script passes `preferredScrollBehavior()` from `@/lib/scroll` (or no `behavior`, which follows the page's CSS), never a bare `behavior: 'smooth'`, so reduced motion is respected.
- Check every screen at 360, 390, 768, 1024 and 1280px; the `/responsive` skill (`.claude/skills/responsive/`) audits pages in the browser and holds the per-element patterns.

## Theme, icons, fonts

- The theme is light-only until a dark design is approved (`design-system.md` §3.3). Do not add a `.dark` block, `dark:` variants or a theme toggle; when the dark design lands, every semantic token gets its dark value in one change and the `dark` class on `<html>` switches them.
- Icons: `lucide-react` only (the one exception: the Google sign-in mark in `components/brand/`), `size-4` inline with text and `size-5` by default; decorative icons `aria-hidden`, icon-only buttons with a translated `aria-label`. No emoji, inline SVG copies or a second icon set.
- Fonts are self-hosted through `@fontsource/*` with the `latin` and `latin-ext` subsets (ș, ț, ă, â, î); no Google Fonts request.
- Charts, when needed, use `recharts` through the shadcn chart wrapper with the `--chart-*` tokens.
- Focus styles stay visible (`focus-visible:ring-*` as the shadcn primitives ship them); never `outline-none` without a replacement.
