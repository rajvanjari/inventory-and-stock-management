# Executed test report

## Initial local build results

Environment. Windows, Node 24.19.0, npm 11.17.0, SQLite file with WAL, and Chrome via Playwright. No network service or external provider credentials were used.

## Integration checks

`npm.cmd test` passed 10 tests. These exercised product creation, case-insensitive duplicate SKUs, independent tenant SKUs, permission and cost projections, search and fitment, receipt of 100, dispatch of 30, rejection of 71 with the balance preserved at 70, retry replay, later-line rollback, one successful dispatch in a two-process race, stock alert lifecycle, warehouse restrictions, suspended membership, immutable history, persistence after reopening the database, and session revocation on password reset. The CSV test imported 750 valid products and 1,500 units of opening stock while rejecting three malformed, duplicate or invalid rows and checking retry behavior. Additional cases verified that metadata updates preserve unlisted fields and that vehicle-category settings remain tenant-specific and preserve existing fitment records.

## Measured SQLite benchmark

`npm.cmd run benchmark` completed on a fresh file-backed temporary database. Previewing 10,000 rows took 364 ms and committing them with 10,000 opening stock movements took 10,671 ms. The benchmark then generated a total of 100,000 product rows and used 5 warm-ups and 50 measured repetitions per query class. Each result measured the catalogue service, including total count and the requested 25-row page.

| Query class | Local p95 |
| --- | --- |
| Exact identifier with text fallbacks | 238.1 ms |
| Substring query | 241.4 ms |
| SKU-sorted listing | 142.1 ms |

This benchmark measures local service queries. The requested PostgreSQL HTTP API p95 still needs measurement. SQLite snapshot restoration passed the movement and stock totals, foreign-key check and database integrity check.

## Pending verification

PostgreSQL concurrency, migration and restore tests await infrastructure and a PostgreSQL adapter. Procurement, reservations, transfer, returns, MFA, invitations, subscription security and Control Centre tests await implementation. Comprehensive WCAG 2.2 AA verification and a launch security review remain open.


## Browser and visual review

The two Playwright scenarios passed on the local production build. The signed-in workflow registered and verified an account, created a product, uploaded and read back a private product image, received 100 units, prevented submission of a dispatch above available stock, dispatched 30, and verified the posted balance of 70. The public/authentication scenario exercised key entry points, rejected an unsolicited mutation, and rejected an unauthenticated mutation.

Viewport assertions covered 360, 390, 768, 1024 and 1440 pixels for public landing and authenticated movement pages. Manual screenshot review covered the marketing homepage, stock overview, desktop and mobile product lists, and the mobile receipt form. The mobile product view now prioritizes product identifiers, available quantities and stock status. A full accessibility assessment remains pending.

The strict TypeScript check and production build passed.



## Inventory foundation refinement, 14 December 2026

Final automated verification used Windows 11 Pro, a four-core Intel Xeon E-2224G environment, Node 24.19.0, the local SQLite file with WAL, and Chromium through Playwright against the Next.js production build on loopback. Business records were seeded in separate test databases.

| Check | Observed result |
| --- | --- |
| Strict TypeScript and production build | Passed. |
| Node database and integration suite | 14 passed. Covered invalid and zero quantities, direct database constraints, atomic rollback, idempotent replay, concurrent dispatch, suspended membership, field- and warehouse-level controls, threshold updates, import recovery, and additive index migration against an existing ledger. |
| Playwright on port 3076 | 6 passed. Covered login, product creation, private images, two warehouses, selected-location stock, one rejected 71-unit request after a 30-unit dispatch, alert resolution, 750-row CSV import/export, queued import progress, role checks and viewport widths of 360, 390, 768, 1024 and 1440 pixels. |
| Main browser import | 750 created, zero updates, skips or errors. Header remapping included SKU, product name and brand. The selected warehouse received 1,000 units on 250 product balances. A second connection verified persistence. The filtered export returned 750 rows including quoted multiline fields and classifications. |
| Queued import browser case | Started at 0 of 1,001 rows, observed 250 committed rows, then completed with 1,000 created and one invalid row. Preview and result error downloads identified the invalid row. The browser test invoked the same batch service used by the worker between UI assertions. |
| Visual review | Reviewed the real import preview. The warehouse and row result summary remain visible alongside confirmation. Reviewed keyboard focus, cancel and Escape on the branded stock dialog. Verified the same sidebar element survives workspace navigation. |
| Demo credentials | Owner, Warehouse Staff and Viewer each signed in successfully on the separately seeded loopback demo. |
| Brand asset hashes | All 32 copied production assets matched the supplied originals, including both font licenses. |

### Authenticated HTTP catalogue benchmark

The test inserted 10,000 synthetic products into a fresh workspace using varied names and classifications from the 750-part automotive fixture. It made sequential loopback requests to the live server-rendered catalogue route. Timing includes the whole HTTP response body, including rendering, scoped count and page retrieval. Three warm-up requests and 20 measured requests were collected per query class. These results apply to the tested local environment and sequential workload.

| Query | p50 | p95 |
| --- | --- | --- |
| OEM identifier | 65.3 ms | 70.5 ms |
| Product name substring | 67.1 ms | 81.4 ms |
| SKU-sorted catalogue page | 41.3 ms | 46.0 ms |

PostgreSQL, managed identity, full WCAG 2.2 AA assessment, employee administration and the platform Control Centre remain outside this verification. The browser's own warning can still appear when closing or reloading a tab with unsaved edits. In-app confirmations use the PartFleet dialog.

### 100,000-record SQLite service benchmark and restore

Re-ran `npm.cmd run benchmark` on the refined build using a fresh temporary SQLite database. Preview of 10,000 input rows took 368 ms. Committing 10,000 products and their opening stock movements took 10,567 ms. At 100,000 catalogue rows, local service p95 was 223.7 ms for identifier search, 234.5 ms for substring search and 71.4 ms for a SKU-sorted page. The restored snapshot preserved 10,000 movements and 20,000 on-hand units and passed integrity and foreign-key checks. These service timings are separate from the authenticated HTTP benchmark.
