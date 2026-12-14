# Test plan

Run type checking, the production build, the SQLite integration suite, Playwright and the benchmark. The browser suite covers a complete account, product, receipt and dispatch workflow plus public/protected entry points at representative viewport widths. Test errors, empty states and permission decisions through application entry points.

Database testing includes one business and two businesses, idempotent replay, rejected movement rollback, multi-process stock dispatch, balance checks, cost projection, warehouse restriction, membership revocation, fitment, 750-row import, duplicate SKUs, malformed data, negative import quantities and local session verification and reset.

Benchmark 10,000 opening stock rows, 100,000 product records, date/warehouse-aware search and backup restoration. Record local conditions and p95, then repeat with PostgreSQL and HTTP when that adapter is available. Run a dedicated accessibility audit across focus, labels, contrast, mobile touch targets, reduced motion and assistive technology.

Tests for purchase receipt, reservation, transfer, return, damaged stock, configurable approvals, invitations, billing and Control Centre are contingent on implementation.

## Inventory refinement regression checks

Run the database suite, then the production-build browser suite on an isolated test port. The browser suite exercises the 750-row upload, header mapping, opening stock and export, catalogue return navigation, cross-business and warehouse permission enforcement, and HTTP search with 10,000 fixture-derived products. The database suite covers quantity boundaries, rollback, process concurrency, duplicate prevention, alert threshold changes and progress resumption after reopening SQLite.
