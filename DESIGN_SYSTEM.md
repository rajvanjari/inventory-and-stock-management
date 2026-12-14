# Design system

Production copies live in `public/brand`. The approved source remains in `PartFleet-Brand-Kit`. Local Inter and Manrope faces, both SIL OFL notices, approved logo masters and PNG fallbacks, favicon, manifest icons, the stripe and Open Graph graphic are included.

- Manrope headlines and Inter controls, tables and metadata. Identifiers use the monospace token. Quantity and financial columns use tabular numerals and right alignment.
- Midnight Navy structures navigation and actions. Orange marks acquisition and the current navigation item. Text labels accompany stock-state colours.
- Workspace uses a sticky top bar, collapsible desktop sidebar, a small-screen drawer and horizontally scrollable data tables. Forms use one column at phone widths.
- Shared view and input patterns are in `src/ui`, with styles in `app/theme.css` and local brand CSS from the kit.
- WCAG 2.2 AA is the target. Keyboard, contrast and responsive testing for all screens is still in progress.
