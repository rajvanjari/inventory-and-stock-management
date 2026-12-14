# PartFleet brand guidelines
Version 1.0 — December 2026

## 1. Identity
Brand: **PartFleet** (capital P and F; no spaces). Tagline: **Every Part. Under Control.** Descriptor: Automotive Inventory Management Software. Brand personality: precise, dependable, efficient, industrial and straightforward. Speak in clear business English; avoid hype, speculative savings, fabricated customer statistics, testimonials, partner logos, and unsupported performance promises. Write stock actions as "Receive stock", "Dispatch stock", "Review low-stock items", "Create purchase order", not vague jargon.

## 2. Logo system
Use `partfleet-horizontal-primary.svg` on white/light surfaces and `partfleet-horizontal-reverse.svg` on dark navy surfaces. Use `partfleet-lockup-primary.svg` or reverse for login, marketing/brand presentations when space permits. Use the mark alone for a compact sidebar, app icon and favicon. Use monochrome variant for limited-colour applications. Native viewBox and geometric proportions must remain intact. SVG is the master; PNG is convenience export. Logo assets have transparent outer backgrounds; reverse wordmark needs a dark backing. Provide meaningful alt text "PartFleet" when the wordmark is the sole accessible name; use empty alt for decorative duplicates.

Clear space: at least one quarter of the tile width around the full lockup; on mobile use mark alone if the full wordmark would wrap. Recommended minimum logo height 28 px (full horizontal), 44 px (tagline lockup); mark 16 px minimum and 32+ preferred. Do not stretch, skew, crop, recolor arbitrarily, outline, add drop shadows, apply gradients, animate continuously, or place a navy wordmark on dark navy. Do not use logo as a wallpaper.

## 3. Palette
| Name | HEX | Use |
|---|---|---|
| Midnight Navy | #172C43 | Sidebar, headers, primary application actions, wordmark |
| Industrial Orange | #F47B20 | Accent, selected navigation indicator, marketing CTA and key emphasis |
| Steel Grey | #64748B | Secondary labels on white, muted icons |
| Cloud White | #F5F7FA | Main workspace background |
| White | #FFFFFF | Forms, tables, panels |
| Ink | #132234 | Main body text |
| Muted | #52647B | Muted text over cloud surfaces |
| Border | #D9E1E9 | Panel separation and light dividers; controls requiring a visibly distinct boundary need a sufficiently contrasting border |
| Focus | #1E5E97 | Keyboard focus indicators |

The brand is intentionally not monochromatic: balance light surfaces, navy structure and restrained orange emphasis. Use navy text on orange for normal-sized actions; white on orange is not an appropriate text combination. Approximate computed contrast: navy on brand orange 5.21:1, white on navy 14.21:1, steel on white 4.76:1; steel on cloud is below 4.5:1, use muted or ink instead. Use subtle lighter orange hover with dark text; verify all states including disabled, active and focus. Semantic status pairs are in the token files: green for in-stock/success, amber for low stock/warning, red for out-of-stock/error, blue for information. Always add a label or icon; never rely on color alone.

## 4. Typography
Manrope 700 for headings and prominent marketing display; Inter 400 for paragraphs, forms, labels and data; Inter 700 for primary actions and important metrics. Both families ship with local 400/700 font files and OFL licenses. Prefer 14px in operational tables/forms, 12px minimum for secondary metadata, 16px body on marketing pages, 24–32px page headers and 48–56px desktop hero titles (responsive). Use line-height ~1.4–1.6 for body, ~1.15–1.25 for headings. Use tabular numerals for quantities, prices, and data columns; use mono stack only when it improves identifiers. No all-caps long labels or exotic decorative fonts.

## 5. Interface system
- Calm, highly readable information density; white surfaces on cloud background; navy left nav and restrained orange active indicator. Avoid excessive gradient fills, generic bento layouts, glassmorphism, floating/decorative cards, excessive whitespace, pill-shaped everything and repeated rounded containers. Use structure instead of decoration.
- Desktop sidebar 248px, collapsible to 64px; topbar 64px. Use meaningful breadcrumbs on detail pages. Desktop content max width may be expanded for dense tables. Tablet compact nav; mobile drawer, stacked forms and accessible responsive tables with horizontal scrolling where justified.
- Build on 4px spacing scale; use 6px control, 8px card, 12px larger radius. Standard field/button height about 42px (touch target >=44px on mobile). Use restrained shadow only on popovers/drawers. Buttons have stable dimensions and clear hover, active, loading, disabled and focus states. No animated scaling or position shifts.
- Primary application action: navy with white text. Primary acquisition CTA: orange with navy text. Secondary: white surface, border, navy text. Tertiary: text button. Destructive: red with explicit action wording and confirmation where needed. Do not use orange as an error color.
- Data tables: readable columns, right-align numeric values, fixed row height around 52px, compact mode when useful, visible sort direction, proper headers, selectable rows, realistic empty/error/loading states, accessible pagination.
- Forms: visible labels, helper/error messages close to field; validate on submission and appropriate interaction. Required fields marked textually. Do not use a placeholder as the sole label.
- Motion: fast 120ms, standard 180ms, slow 240ms max; use opacity/color/short transform for menu entrances only; honor prefers-reduced-motion. No blinking, bouncing or endless animation. Never delay transaction completion for decoration.
- Accessibility: target WCAG 2.2 AA, keyboard navigation, focus order, accessible names, live regions for asynchronous results, reduced-motion, text alternatives and tested contrast. This kit has not been audited as an entire application.

## 6. Images and graphic language
Use restrained `industrial-stripe.svg` for dark marketing accents only. Use authentic, owned/licensed photography of organized spare-parts warehouses, parts bins, retail counters or service facilities if available. Product imagery must accurately match the part and be licensed; where none exists use a neutral product thumbnail and meaningful alt. Avoid generic AI robot visuals, car glamour shots unrelated to inventory, unlicensed manufacturer logos, false product photos, and fabricated screenshot data presented as real. Use the actual application screenshots (with clearly labelled demo data) after development. Icons should use a consistent single line-art icon set, never random emoji as navigation icons.

## 7. Delivery and implementation
Use the supplied SVG/PNG assets without redrawing the logo. Keep the master kit unchanged. Copy production assets and font licenses into appropriate project folders. Import tokens or map them to the UI theme; never scatter duplicate hex values across modules. Recheck contrast, overflow, focus, buttons and animation against actual application screens. Use the same identity in public website, business portal and control centre, with different navigation and purposeful density.
