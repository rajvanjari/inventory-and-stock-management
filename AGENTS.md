# PartFleet workspace instructions

Read PROGRESS.md and the implementation-specific design documents before extending the application. Keep the original PartFleet-Brand-Kit folder intact.

Run `npm.cmd run check` and the relevant tests when changing application code. Add transactional verification for changes to stock, permissions or tenant boundaries. Use the ledger service for physical stock changes. Record tested and outstanding work in TEST_REPORT.md and PROGRESS.md.

Use local fictional accounts and tenant data for development. Commercial infrastructure and external provider actions require separate authorization.
