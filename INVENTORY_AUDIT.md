# PartFleet inventory foundation audit

This audit covers the current Next.js business workspace, SQLite schema and ledger, local identity, permission checks, CSV and image routes, public pages, test suite, and supplied brand assets.

| Area | Existing finding | Refinement and remaining scope |
| --- | --- | --- |
| Stock ledger | Transactional receipts and dispatches, nonnegative balance constraints, immutable history and duplicate submission keys already existed. | Retained the single ledger. Expanded invalid-quantity, rollback and warehouse workflow checks. Adjustments, reservations, transfers and returns remain separate planned workflows. |
| CSV | Preview, SKU/name mapping, basic metadata, opening stock and filtered exports worked. Export omitted multiple catalogue fields and the worker gave limited progress feedback. | Expanded the template, optional field mapping, classifications, metadata and export. Added batch progress and restart checks. Recorded fitment remains outside the import contract. |
| Search | Server filters and pagination existed. Returning from detail dropped the current page. Stock aggregation ran for ordinary metadata counts. | Preserved catalogue state and added scoped count optimization and indexes. Retained exact identifier priority and case-insensitive search. |
| Warehouse alerts | Alerts were warehouse-scoped in the database while the catalogue displayed the combined status alone. | Shows combined quantities, count of warehouses in shortage, and per-warehouse status on product detail. A location that has never held the item is shown as not stocked. |
| Interface | Existing brand assets and operational layout were sound. Native confirmation prompts and full-content loading disrupted navigation. | Retained the brand and existing views. Added keyboard-accessible confirmations, persistent shell, content-only loading and file feedback. |
| Permissions | Local accounts, eight business roles, active membership, cost projection and Warehouse Staff assignments were implemented. | Verified the implemented boundaries through the browser and authenticated endpoints. Role provisioning for the demo is seed-only. Production identity, employee administration and configurable roles remain pending. |
| Portals | Public site and owner/staff workspace are implemented locally. | The platform Control Centre and buyer management are planned. Buyer self-service remains outside the current inventory scope. |
| Data and release | SQLite file storage is used locally. The commercial architecture proposes PostgreSQL and production identity. | Additive index changes use the existing startup transaction. No production migration, infrastructure or launch certification is represented by this increment. |

See [TEST_REPORT.md](TEST_REPORT.md) for actual verification and [demo/README.md](demo/README.md) for the repeatable demonstration.
