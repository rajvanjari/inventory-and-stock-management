# Data model

The authoritative local schema is [src/server/schema.sql](src/server/schema.sql). All identifiers are opaque UUIDs where applicable, with import jobs keyed by a request fingerprint. Money is stored in integer paise and quantities are whole units. Timestamps are stored in UTC.

| Tables | Key and business constraints |
| --- | --- |
| users, organizations | Independent primary keys. Email uniqueness. Organization demo flag, timezone and currency. |
| memberships, warehouse_access | Business/user and business/user/warehouse compound keys. Membership active flag. |
| sessions, account_tokens, login_limits | Hashed secret or limiter identifier. Expiry and token purpose. |
| warehouses, classifications | Business/entity compound keys. Unique warehouse codes and classification names per tenant. Same-tenant parent linkage. |
| products, fitments | Tenant-unique SKU. Identifiers, cataloguing and archived state. Tenant/product fitment linkage with sourced category and year range. |
| balances, stock_alerts | Business/warehouse/product identifier. Reserved range, nonnegative carrying amount and one unresolved alert per balance. |
| stock_transactions, movements | Tenant-scoped transaction key, actor and warehouse references. Signed delta, checked before and after amounts and recorded movement cost. Immutable after posting. |
| import_jobs | Actor and optional warehouse scoped to a tenant. Preview, queued and complete states. |
| audit_log | Tenant/actor/entity references and before/after JSON. Append-only trigger protections. |

Supplier, customer, procurement, sales, reservations as individual records, transfers, returns, billing, support and platform administration tables remain planned.
`product_images` stores one re-encoded WebP image per business and product. A composite foreign key keeps each image tied to its tenant catalogue.
`disabled_vehicle_categories` stores disabled categories per organization. A category with no preference record is enabled.
