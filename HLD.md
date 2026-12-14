# PartFleet high-level design

Updated 14 December 2026

## Current architecture

PartFleet uses a modular monolith. Next.js App Router renders public pages and the business workspace. React client components manage interaction and submit actions. An authenticated organization layout keeps the sidebar and header mounted while route-level content loads. Strict TypeScript and Zod define input boundaries. Node.js services own authentication, authorization, catalogue, ledger, read models, CSV and settings. The local datastore is a persistent SQLite file. Tests use Node and Playwright.

```mermaid
flowchart LR
  Browser --> Public["Public and account routes"]
  Browser --> Workspace["Business workspace"]
  Browser --> API["Action, image and CSV routes"]
  Workspace --> Identity["Session and active membership"]
  API --> Identity
  Workspace --> Reads["Scoped read models"]
  API --> Domain["Catalogue, settings, inventory and CSV"]
  Worker["Import worker"] --> Domain
  Domain --> Ledger["Inventory posting service"]
  Ledger --> Store["Shared SQL store"]
  Reads --> Store
  Domain --> Store
  Identity --> Store
  Store --> DB[("SQLite file with WAL")]
```

The shop owner portal and staff operations share the business workspace. The subscribing business is the tenant. The future buyer records module belongs to that tenant. The future Control Centre has a separate platform authorization boundary.

## Component responsibilities and boundaries

| Layer | Responsibility |
| --- | --- |
| Presentation | Render authorized operations, forms and reports. Client-side visibility supports usability. Server-side authorization controls access. |
| Routes | Validate payload and origin where applicable, identify the actor, dispatch commands and return safe feedback or private downloads. |
| Identity | Create owners and primary warehouses, verify local accounts and issue or revoke sessions. Argon2id protects passwords and tokens are stored as digests. |
| Authorization | Resolve active membership for the selected tenant and check warehouse access, operation permission and purchase-cost visibility. |
| Domain | Manage products, sourced fitment, settings, inventory transactions and CSV jobs. All implemented physical stock changes use the shared ledger. |
| Read models | Apply tenant and warehouse scope, project permitted fields and aggregate inventory, alerts and movements. |
| Persistence | Store membership, inventory balances, immutable movement history, private images, jobs and audit records. Composite tenant keys restrict references between business records. |

The organization identifier supplied in a URL or request is checked against the authenticated user. Warehouse Staff are scoped to assigned warehouses. The other implemented business roles have organization-wide warehouse scope. Imports recheck the initiating membership and permissions when they run. The local database enforces relational constraints and history immutability. Application queries enforce row visibility.

## Operational flows

1. Account registration creates the owner, business and first warehouse in one transaction. A local single-use link enables email verification before sign-in.
2. A stock post starts a SQLite write transaction, resolves current permissions, checks the request key and updates stock, movement history, alerts and audit records atomically.
3. A CSV preview saves validated input in the database. Confirmation queues the import. Jobs of up to 1,000 rows may run inline. Larger jobs run in the worker in bounded batches. Each row has a savepoint. Each batch commits its changes and progress together so a worker restart resumes after the last committed row.
4. Product photos are validated, re-encoded and stored privately under tenant and product keys. Reads require authorized product access. CSV downloads apply authorized filters, neutralize formula-like values and use private cache headers.

## Target production architecture

Retain the modular monolith and replace the local datastore with PostgreSQL, versioned migrations, a least-privilege runtime role and tested tenant isolation policies. Stock posting should lock affected balance rows in deterministic order while keeping idempotency and ledger writes atomic. Durable workers should run independently of the web process. Managed identity, verified email delivery, privileged MFA, private object storage and monitoring remain planned.

Platform roles must operate independently of business roles. Approved support access must be scoped, expiring, revocable and audited. Billing should use an approved provider adapter with verified events and idempotent processing. Subscription changes must preserve stored business data and inventory integrity.

## Deployment and verification

The local app binds to loopback by default, requires `PARTFLEET_LOCAL=1`, and uses the on-disk path in `PARTFLEET_DB_PATH`. SQLite permits one writer and serves local evaluation. PostgreSQL rollout requires migration, concurrency, tenant-policy, restore and end-to-end HTTP performance checks. See [DEPLOYMENT.md](DEPLOYMENT.md) for setup and recovery, [SECURITY.md](SECURITY.md) for safeguards and [TEST_REPORT.md](TEST_REPORT.md) for measured results.

## Inventory search and warehouse signal

Catalogue pages use a scoped balance aggregation and a separate metadata-only count when the filter does not depend on warehouse balances. Additive SQLite indexes cover product-to-fitment joins and category and brand searches. The catalogue couples combined quantities with the count of warehouses in shortage. The product view resolves the count into named location statuses. Never-stocked locations are distinguished from balances that have reached zero.
