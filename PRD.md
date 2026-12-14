# PartFleet product requirements document

Updated 14 December 2026

## Product vision and market

PartFleet is a subscription-based automotive inventory product for retailers, wholesalers, distributors, service centres, garages, warehouses, online sellers and multi-branch businesses. The first market is India. Each business has an isolated workspace. Owners and staff should be able to identify a part, see where it is available, and record a receipt or dispatch with a traceable reference.

## Experiences and customer access

| Experience | User journey | Current scope |
| --- | --- | --- |
| Public site | A prospective business reviews capabilities, finds help and registers. | Local home, feature pages, solutions overview, proposed plans, about, help, FAQ and account pages. Dedicated solution pages, contact, demo booking, invitation acceptance and legal policies are pending. |
| Shop owner and staff portal | The owner verifies an account, sets up a business and first warehouse, enters or imports stock, and grants appropriate employee access. Staff work within their permissions. | The signed-in business workspace is the owner portal. Local registration, verification and core inventory work. Employee administration and guided onboarding remain pending. |
| PartFleet Control Centre | Platform staff manage businesses, plans, subscriptions, support, audit records and system health. | Planned. Platform permissions must be separate from customer workspace permissions. |
| Spare-parts buyers | The shop's sales team manages buyer records, orders and returns in its workspace. | Customer records and sales orders are planned. A separate buyer login, storefront or self-service order experience requires a separate product decision. |

A PartFleet customer is the subscribing business. A spare-parts buyer is a customer of that business.

## Functional modules

| # | Module | Required outcome | Current state |
| --- | --- | --- | --- |
| 1 | Dashboard | Show role-aware, database-derived balances, shortages, orders, approvals and activity with location and date filters. | Stock metrics and value, activity and warehouse alerts. Order and approval views pending. |
| 2 | Products | Manage tenant-unique SKUs, identifiers, images, metadata, pricing, tax fields, compatibility and histories. Preserve history on archive. | Catalogue, image upload, search, filters, archive and restore, warehouse balances and movement history. Order and return histories pending. |
| 3 | Categories and brands | Manage categories, subcategories and OEM or aftermarket brand classifications while protecting references. | Category hierarchy and brand creation and renaming. Dedicated brand types pending. |
| 4 | Vehicle compatibility | Search by category, make, model, variant, year, fuel and engine. Differentiate confirmed, universal and unknown fitment. Record the verification source. | Finder, source-backed fitment and tenant category settings. Structured vehicle master data pending. |
| 5 | Stock in | Post authorized multi-line receipts with warehouse and reference. Retain a movement for each line. | Direct supplier purchase, opening and other receipts. Order, return and transfer integration pending. |
| 6 | Stock out | Confirm available quantities at commit. Prevent negative stock and duplicate deductions. | Direct counter sale, workshop consumption, supplier return and other dispatch. Source-linked order and return controls pending. |
| 7 | Adjustments | Record before and after quantities, reason and actor. Require approval where configured. | Planned. |
| 8 | Transfers | Approve, dispatch, track in transit, receive partially or fully, and account for loss or damage. | Planned. |
| 9 | Low-stock alerts | Open one unresolved alert per warehouse and product, update severity and resolve after replenishment. | Implemented for posted warehouse balances. Catalogue and product details show warehouse shortages alongside combined availability. Read state and procurement links pending. |
| 10 | Suppliers | Manage contacts, terms, supplied parts, purchases and returns. | Planned. |
| 11 | Purchase orders | Approve and issue orders, accept partial receipts and prevent over-receipt. Increase stock only upon accepted receipt. | Planned. |
| 12 | Customers | Manage buyer contacts, addresses, optional GSTIN, account status and sales history. | Planned. |
| 13 | Sales orders | Price, reserve, pick, dispatch partially or fully, and release unused reservations on cancellation. | Planned. |
| 14 | Returns and damage | Validate eligible quantities and inspect returned goods. Exclude damaged and defective inventory from availability. | Planned. |
| 15 | Warehouses | Maintain separate warehouse balances, access assignments and optional zone, rack, shelf and bin hierarchy. | Location creation, balances and Warehouse Staff assignment checks. Assignment UI and storage hierarchy pending. |
| 16 | CSV | Validate, preview, confirm, process and report row errors. Make retries safe and export the full authorized filtered dataset. | Product import with mappings, classifications, opening stock, resumable background progress and error reports. Filtered product, movement and alert exports. Buyer, supplier and order exports pending. |
| 17 | Reports | Provide valuation, movements, aging, purchase and sales analytics, supplier performance, returns and gross profit using recorded COGS. | Stock valuation, activity and filtered inventory exports. Advanced and financial reports pending. |
| 18 | Users and permissions | Manage predefined and custom roles, invitations, warehouse assignments, suspension and safe delegation. | Eight predefined business roles, membership checks and warehouse scoping for Warehouse Staff. Administration, MFA and custom roles pending. |
| 19 | Audit | Record important actions with actor, entity, time and before/after values where applicable. Protect posted history. | Selected business events and an append-only activity log. Platform, identity and subscription event coverage pending. |
| 20 | Settings and subscription | Keep business preferences distinct from plans, billing, entitlements and account security. | Warehouse and vehicle category settings. Most business settings and subscription management pending. |

## Responsibilities by role

| Role | Intended responsibility |
| --- | --- |
| Platform Super Admin | Platform operations and security. Any access to a business for support requires an explicit, expiring, revocable and audited grant. |
| Business Owner | Business, employee and subscription control. Ownership transfer and business deletion requests are owner-only. |
| Business Admin | Day-to-day administration under owner-level restrictions. |
| Inventory Manager | Catalogue, stock workflows, import and replenishment. |
| Warehouse Staff | Receive and dispatch at assigned locations. Request restricted changes where permitted. |
| Purchase Manager | Suppliers, purchase orders and delivery tracking. |
| Sales Staff | Buyers, availability, sales and returns. Cost and margin visibility require separate permission. |
| Accountant | Financial records, valuation and reports. |
| Viewer | Read-only access to authorized information. |

The [LLD](LLD.md) records permissions available in the current build. Future delegated permissions must stay within the delegator's authority. Configured separation of duties must prevent self-approval.

## Acceptance and release phases

- Maintain nonnegative sellable on-hand and reserved quantities. Reserved cannot exceed on-hand. Available equals on-hand minus reserved. In-transit and non-sellable units stay outside available stock. Corrections require traceable adjustments or reversals.
- Enforce tenant, permission and warehouse scope on pages, actions, files, exports and jobs. Check stock concurrency, replay, suspension and purchase cost access in automated tests.
- Use INR, Indian formatting and Asia/Kolkata defaults. GST and HSN fields support data entry. Tax and legal review remain commercial release gates.
- Target WCAG 2.2 AA and test at 360, 390, 768, 1024 and 1440 pixels. Preserve the approved PartFleet logo, fonts and semantics across the experiences.
- Import at least 750 valid product rows, with 10,000 as the stretch test. Benchmark p95 at 100,000 indexed products. The API target is below 300 ms. See [TEST_REPORT.md](TEST_REPORT.md) for local measurements.

| Phase | Release exit criteria |
| --- | --- |
| 1. Core inventory | Production-ready identity and database, isolated catalogue and storage, validated stock workflows, CSV and alerts. Local workflow is available. PostgreSQL and production identity remain open. |
| 2. Business operations | Suppliers, buyers, orders, reservations, transfers, adjustments, returns, damage and approvals use the shared ledger. |
| 3. Enterprise management | Employee lifecycle, configurable access, reports, search, notifications, accessibility, security, performance and recovery verification. |
| 4. Commercial readiness | Full public site, Control Centre, support, entitlement and billing workflows, approved plans, legal review and authorized launch. Starter, Professional and Enterprise are proposed plan names. |

See [PROGRESS.md](PROGRESS.md) and [RELEASE_READINESS.md](RELEASE_READINESS.md) for open work.

## Inventory refinement acceptance

- The owner can demonstrate 100 received, 30 dispatched, 71 rejected with 70 remaining, and a shortage resolved by replenishment. The warehouse selected in the form is the warehouse sent to the ledger.
- The catalogue keeps search, sort, warehouse, filters and page when returning from a product detail screen. A combined positive balance can still display a shortage at a specific warehouse.
- The downloadable 750-part fixture covers multiple vehicle stocking segments and is exercised via the browser. CSV export includes authorized catalogue fields and all rows matching the filters.
- The application shell persists across workspace navigation. Stock, archive and import confirmations use keyboard-accessible PartFleet dialogs.
