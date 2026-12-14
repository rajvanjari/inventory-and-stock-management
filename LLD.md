# PartFleet low-level design

Updated 14 December 2026

## Source layout

| Path | Responsibility |
| --- | --- |
| `app/[publicPage]/page.tsx`, `app/enter/page.tsx` | Public and account views and routing to active business memberships. |
| `app/workspace/[org]/layout.tsx`, `app/workspace/[org]/[[...section]]/page.tsx` | Authenticated business routes for overview, catalogue, fitment, locations, receiving, dispatch, movements, alerts, settings, imports and audit. |
| `app/api/action/[command]/route.ts` | Same-origin JSON action boundary and command dispatch. |
| `app/api/download/[org]/route.ts` | Template and scoped CSV responses. |
| `app/api/product-image/[org]/[product]/route.ts` | Private image upload, re-encoding and retrieval. |
| `src/ui/`, `app/theme.css` | Branded shell, forms, data views and responsive styles. |
| `src/server/db.ts`, `src/server/schema.sql` | SQLite connection, SQL wrappers, schema initialization and write transactions. |
| `src/server/auth.ts`, `src/server/access.ts` | Account lifecycle, credentials, sessions, active membership, permission and warehouse checks, and audit writes. |
| `src/server/validation.ts`, `src/server/settings.ts` | Input validation and tenant vehicle-category preferences. |
| `src/server/catalogue.ts`, `src/server/read-models.ts` | Product, fitment, classification and scoped read queries. |
| `src/server/inventory.ts`, `src/server/csv.ts` | Stock posting, alert refresh, CSV validation, job execution and export formatting. |
| `scripts/worker.ts`, `scripts/seed.ts`, `scripts/benchmark.ts` | Job processing, fictional opt-in demo seed and load and restore checks. |

## Local relational model

Tenant-owned entities use tenant-qualified primary or foreign keys where applicable. Business identifiers are generally UUIDs. Import jobs use a request fingerprint. Prices and carrying values use integer paise, GST uses basis points, quantities are whole units and persisted timestamps are UTC.

| Table group | Important fields, keys and integrity rules |
| --- | --- |
| `users`, `organizations` | Independent IDs. Unique email, password hash and verification time. Business name, timezone, currency and demo flag. |
| `memberships`, `warehouse_access` | Organization and user identify an active membership and role. Warehouse assignment adds a warehouse key. Assignment references the tenant membership and tenant warehouse. |
| `sessions`, `account_tokens`, `login_limits` | Hashed token or limiter keys, expiry and user links where required. Account tokens distinguish verification and reset. |
| `warehouses`, `classifications` | Tenant-qualified IDs. Warehouse codes unique within a business. Category and brand names unique per kind within a business. Category parent references the same tenant. |
| `products` | Tenant-qualified ID and case-insensitive unique SKU. Includes name, identifiers, classification links, cost, prices, tax metadata, inventory preferences, compatibility and archive state. |
| `fitments`, `disabled_vehicle_categories` | Fitment links to a tenant product and records category, make, model, optional variant, fuel and engine, year bounds and verification source. Disabled categories are per business. |
| `product_images` | Tenant and product key, bounded re-encoded WebP bytes and update time. |
| `balances` | Tenant, warehouse and product key. On-hand and reserved quantities, with reserved between zero and on-hand. Nonnegative carrying value, zero when on-hand is zero. |
| `stock_transactions`, `movements` | Header contains warehouse, actor, reason, reference and tenant-unique idempotency key with request hash. Lines contain the product, signed delta, checked before and after quantities and movement cost. Triggers protect headers and lines from update and deletion. |
| `stock_alerts` | One unresolved low or out-of-stock alert per tenant, warehouse and product balance. |
| `import_jobs` | Tenant and fingerprint key, actor, optional warehouse, strategy, status, validated input and result JSON. |
| `audit_log` | Tenant and event key, actor, event type, entity, optional warehouse, timestamp and before/after JSON. Triggers protect existing records. |

Indexes cover catalogue identifiers, filtered category and brand listings, fitment-to-product joins, fitment vehicle attributes, balance lookup by product, movement and transaction history, session users, verification tokens, import state and audit time. [schema.sql](src/server/schema.sql) is authoritative for full column definitions, foreign keys, constraints and index definitions.

## Permission checks

All business requests resolve the signed-in user's active membership for the requested organization. The current permission matrix comes from `src/server/access.ts`. Authenticated members can access scoped read views. Warehouse Staff use warehouse assignments. Business Owner and Business Admin currently share the implemented operational grants.

| Role | Additional grants |
| --- | --- |
| Owner, Admin | Catalogue, stock, cost, import, export, settings and audit |
| Inventory Manager | Catalogue, stock, cost, import, export and audit |
| Warehouse Staff | Stock at assigned warehouses |
| Purchase Manager | Cost and export |
| Accountant | Cost, export and audit |
| Sales Staff, Viewer | Workspace read access with confidential costs omitted |

There is no platform role in the local role table. Invitation management, configurable grants, separation of duties and owner-only commercial administration require later implementation.

## HTTP contracts

JSON commands use `POST /api/action/{command}` with the configured origin. Business commands carry `orgId` and require a valid session. Failures return an `error` message and optionally field-level errors. Typical statuses include 400 for invalid input, 401 for missing authentication, 403 for permission or origin denial, 404 for an unavailable record, 409 for a conflict, 413 for an oversized upload and 429 for throttling. Unexpected errors return a generic 500 response.

| Operation | Request and result |
| --- | --- |
| Account | `register` accepts name, email, password, organization and warehouse. `verify` takes a token. `login` sets the session cookie. `forgot` and `reset` handle local reset links. `logout` revokes the session. |
| Catalogue | `product` accepts optional id and product data and returns the product path. `archive` sets the archived state. `classification`, `fitment` and `remove-fitment` manage related records. |
| Locations and settings | `warehouse` accepts a name and code. `vehicle-settings` accepts the enabled vehicle categories. |
| Stock | `stock-search` accepts warehouse, query and operation kind. `stock` accepts warehouseId, kind, reference, purpose, key, optional remarks and one to 100 unique product lines. Each line has a positive integer quantity and may carry a permitted receipt cost. A successful post returns a movement-history path. |
| Import | `import-preview` accepts CSV, strategy, optional warehouse, required-field header overrides and optional per-field column overrides. It returns the preview path. `import-post` confirms by job id. |
| Exports | `GET /api/download/{org}` serves a template, validation error file, or authorized filtered products, movements or alerts. |
| Product images | `GET /api/product-image/{org}/{product}` serves a private WebP image. A same-origin `POST` requires catalogue write permission and accepts JPEG, PNG or WebP bytes up to 5 MB. The server verifies input and re-encodes the image. |

See [API.md](API.md) and [validation.ts](src/server/validation.ts) for exact command fields.

## Stock posting and costing

```mermaid
sequenceDiagram
  participant Route
  participant Ledger
  participant DB as SQLite
  Route->>Ledger: Actor and validated stock command
  Ledger->>DB: BEGIN IMMEDIATE
  Ledger->>DB: Check membership, warehouse and request key
  Ledger->>DB: Read balances and validate all stock changes
  Ledger->>DB: Write header, balances, movements, alerts and audit
  Ledger->>DB: COMMIT
  Ledger-->>Route: Transaction ID and replay status
```

1. Recheck active membership and stock and warehouse grants in the transaction. Reject unauthorized explicit receipt costs. Normalize the command and compute a SHA-256 signature that includes the actor.
2. Look up the tenant-scoped key. A matching signature returns the original transaction identifier. A different signature returns a conflict.
3. Insert the header and process lines. Read the current balance, calculate availability and reject a dispatch that would lower on-hand below reserved. Patch the balance and append an immutable movement with before and after quantities.
4. Refresh each affected alert and append an audit event. Any failed line rolls back the entire transaction. The SQLite writer lock serializes concurrent writes. A database constraint enforces the allowed reserved range.

Weighted-average carrying value is tracked by product and warehouse. A receipt adds quantity multiplied by the authorized unit cost or the product purchase cost. A dispatch records a proportion of the prior carrying amount, rounded half up to the nearest paise using integer arithmetic. Dispatching the final unit consumes the remainder. The current schema carries a reserved balance field. Reservation creation and release are pending.

## Catalogue, fitment and read models

Products are selected by tenant, archive status, permitted warehouses and active filters. Exact identifier matches rank ahead of other text matches. Search can match name, SKU, OEM, manufacturer number, barcode, category, brand and stored vehicle model. The database paginates after filtering with a stable sort. Exact and substring query timings are recorded separately in [TEST_REPORT.md](TEST_REPORT.md). Broad substring matching can scan the tenant's rows.

Confirmed fitment requires a stored verification source and a valid year range. Universal matching is opt-in when searching by vehicle. Disabled categories are excluded from new fitment and finder workflows. Existing fitment records remain attached to their products.

## CSV job and export behavior

`preview → queued → complete` describes the persisted job states. Preview validates headers, quoted records, quantities, mappings and duplicate SKUs. The fingerprint uses the actor and input parameters, including the uploaded contents. Confirming the same job again does not add records. Supported strategies are create-only, skip existing and update listed metadata. Opening stock can only be posted for new products through the ledger.

Processing rechecks permissions and runs each row inside a savepoint. A business validation error produces a row-level error and processing continues. For worker imports, each write transaction persists the next row offset and cumulative result alongside the committed batch. An unexpected error rolls back that batch. Resume reads the prior offset. Completed results retain the final counts and downloadable errors. Export queries use the authorized filtered dataset and neutralize formula-like text for spreadsheets.

## Planned workflow state designs

These workflows require new schema, endpoints, permission rules and integration tests.

| Workflow | Proposed state rules |
| --- | --- |
| Purchasing | Draft, approved, issued, partially received, received and closed or cancelled. Only accepted receipt lines post stock. Track ordered and received totals to prevent over-receipt. |
| Sales and reservations | Draft, optionally reserved, picked, partially dispatched, completed or cancelled. Record reservations by order and line, atomically release unused quantities on cancellation, and deduct stock once per dispatch. |
| Transfers | Draft, requested, approved, in transit, partially received and received or reconciled. Track source dispatch separately from destination receipt. Handle shortages and damage as explicit outcomes. |
| Adjustments and returns | Request, inspect or approve where applicable, then post or reject. Constrain returns by original eligible quantity. Separate resellable, damaged and defective dispositions. |

The PostgreSQL migration, managed identity and commercial architecture are described in [HLD.md](HLD.md). The handoff and remaining verification are in [PROGRESS.md](PROGRESS.md) and [TEST_REPORT.md](TEST_REPORT.md).

## Navigation and warehouse stock status

The organization layout provides persistent navigation and a page-level loading boundary. Page reads independently recheck membership so navigation and refresh respect suspension. Product results carry a scoped available total, tracked warehouse count and shortage count. The warehouse detail uses a text status for each tracked location. Product links carry bounded filter and page state back to the catalogue. Stock forms use a controlled warehouse selector and collect the selected warehouse from the submission data. Confirmation uses a native modal dialog element styled with the PartFleet tokens and restores focus when closed.

## Additive schema updates

The local store applies the current idempotent schema inside a startup transaction. The refinement adds indexes using CREATE INDEX IF NOT EXISTS. Existing rows, IDs and ledger data require no rewrite. Background imports reuse the existing job result column to persist progress while queued. Previously completed jobs without a progress offset still render their results.
