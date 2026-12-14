# API reference

All mutation commands use `POST /api/action/{command}` with JSON and an exact configured browser origin. Business commands require a session cookie and `orgId`. Successful responses carry a navigation `href`, a `message` or command-specific data. Failures carry `error` and may include `fields`. Statuses include 400 invalid data, 401 missing session, 403 denied, 404 unavailable, 409 business conflict, 413 oversize, 429 throttled and 500 unexpected failure.

| Command | Request fields |
| --- | --- |
| register | name, email, password, organization, warehouse |
| verify | token |
| login | email, password |
| logout | Empty object |
| forgot, reset | email for forgot. token and password for reset. |
| product | optional id and data containing sku, name and optional product metadata |
| archive | id, archived |
| classification | optional id and data containing kind, name and optional parentId |
| fitment, remove-fitment | productId and data for add, or productId and id for removal |
| warehouse | data with name and code |
| stock-search | data with warehouse, kind and q |
| stock | data with warehouseId, key, kind, purpose, reference, optional remarks and lines |
| import-preview | data with csv, strategy and optional warehouse, skuColumn, nameColumn and mapping |
| import-post | id |

Stock line data includes productId, quantity and an optional permitted receipt cost `unitCost` in paise. Product and operational request validators are defined in `src/server/validation.ts`.

`GET /api/download/{org}?type={products|movements|alerts|template|errors}` requires the matching export or import permission. Job error downloads accept `id`. Product export accepts the catalogue filters. Movement export accepts warehouse and inclusive UTC date labels `from` and `to`. Alert export accepts warehouse. Exports are private cache-disabled attachments.
`GET /api/product-image/{org}/{product}` serves an authorised image with private cache headers. A same-origin `POST` accepts the raw bytes of a JPEG, PNG or WebP image up to 5 MB and requires catalogue-write permission.
`vehicle-settings` takes `categories`, a nonempty array of enabled vehicle categories, and requires the workspace settings permission.

Optional CSV input mapping is keyed by template field and names the source header in the uploaded file. A source header can map to one field. Product export includes identifiers, classifications, metadata, compatibility status and balances, with purchase cost granted separately. A CSV export does not recreate source-backed fitment records. Existing opening stock is never overwritten by metadata imports.
