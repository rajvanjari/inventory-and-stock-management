# PartFleet local inventory demonstration

Use a fresh database file for each run. The seed command adds fictional products, warehouses and sample stock. It prints generated credentials for the owner, Warehouse Staff and Viewer when demo roles are enabled.

## Start a separate demo

From the project folder in PowerShell:

```powershell
npm.cmd ci
$env:PARTFLEET_LOCAL = '1'
$env:PARTFLEET_ORIGIN = 'http://127.0.0.1:3090'
$env:PARTFLEET_DB_PATH = 'var/demo-' + [guid]::NewGuid().ToString('N') + '.sqlite'
$env:PARTFLEET_SEED_ROLES = '1'
npm.cmd run seed
npm.cmd run build
npm.cmd start -- --port 3090
```

Open [the demo sign-in page](http://127.0.0.1:3090/login). Use the credentials printed by the seed command. Keep the same environment variables if starting a separate import worker. The 750-row demo imports inline, so this walkthrough can run with the web process alone.

## Owner walkthrough

1. Sign in as the owner and inspect **Overview**. Select a warehouse to compare stock and alert totals.
2. Open **Products** and add **Demo front wheel bearing**, SKU **DEMO-BEARING**, minimum stock **75**. Search for the SKU to confirm it appears.
3. In **Receive stock**, select **Pune Main Warehouse**, choose **Opening stock**, enter reference **DEMO-REC-100**, and post **100** units. Post a second receipt of **100** into **Nashik Branch** with reference **DEMO-NSK-100**.
4. In **Dispatch stock**, select **Pune Main Warehouse** and post **30** units with reference **DEMO-DSP-30**. Confirm the branded dialog.
5. Start a new dispatch for **71** from Pune. The form shows the warehouse has **70** available and blocks posting. The automated demonstration also submits the quantity to the authenticated stock endpoint and verifies a 409 response with no new transaction. Leave the form by confirming **Discard changes**.
6. Open the product record. It shows **170** total available, **Low stock** in Pune and **In stock** in Nashik. Verify Pune's entry in **Stock alerts** and keep the seeded alerts for other items separate.
7. Receive **10** more units in Pune as **DEMO-REPLENISH-10**. Verify the test item's Pune balance is **80** and its alert clears.
8. Open **CSV imports** and download the template. Upload [automotive-parts-750.csv](automotive-parts-750.csv) with **Create only** and select **Pune Main Warehouse** for opening stock. Review the preview and confirm. The expected summary is **750 created**, with **1,000 opening units across 250 products**.
9. Check **Your import history**, then search **DEM-** in **Products**. In **More filters**, choose SKU sort and a page size of 10. Open page two, open a product and return via **Products** to verify that the query is preserved.
10. Use **Export CSV** on the filtered listing. The download includes all **750** matching product rows. Check product classifications and the quoted, multiline description fields.
11. Review **Stock movements** for the receipt, dispatch, replenishment or imported movements. Filter by warehouse or use the product's movement history. Review **Activity log** for the import and export events.

The fixture uses fictional manufacturer and OEM references across two-wheelers, three-wheelers, cars, SUVs, commercial vehicles, vans, tractors and EVs. Vehicle segments in descriptions explain the intended stock assortment. Confirmed fitment requires separate verified data. Regenerate the fixture with `node scripts/generate-demo-csv.ts`.

## Staff and viewer walkthrough

Sign out and use the Warehouse Staff account. Only Pune appears in warehouse selectors. Stock actions are available within that location. Catalogue editing, purchase costs, CSV export and audit access remain owner-level or separately granted functions. Sign in as Viewer to see the read-only catalogue and confirm stock actions and confidential costs are unavailable.

## Automated reproduction

With a current production build and an unused test port, run the browser suite using the instructions in [README.md](../README.md). The browser demo creates new test businesses in the port-specific test database, so it can be repeated without changing the demo database above or the default application database. It also exercises authorized and denied requests for different roles.
