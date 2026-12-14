import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Store } from "../../src/server/db.ts";
import { parseCsv, processImport } from "../../src/server/csv.ts";

const port = process.env.PARTFLEET_TEST_PORT ?? "3060";
const origin = "http://127.0.0.1:" + port;
const originHeaders = { origin };
const credentials = () => ({ email: `inventory-${randomUUID()}@example.invalid`, password: `inventory-${randomUUID()}` });

async function newAccount(page: Page, organization: string) {
  const account = credentials();
  const registration = await page.request.post("/api/action/register", { headers: originHeaders,
    data: { ...account, name: organization + " operator", organization, warehouse: "Pune Main" } });
  expect(registration.status()).toBe(201);
  const link = new URL((await registration.json()).verification, origin);
  const verification = await page.request.post("/api/action/verify", { headers: originHeaders, data: { token: link.searchParams.get("token") } });
  expect(verification.ok()).toBeTruthy();
  return account;
}

async function signIn(page: Page, account: ReturnType<typeof credentials>) {
  await page.goto("/login");
  await page.getByLabel("Work email").fill(account.email);
  await page.getByLabel("Password").fill(account.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Inventory overview" })).toBeVisible();
  return new URL(page.url()).pathname.split("/").at(-1)!;
}

test("750-row demonstration through the workspace with warehouse shortages, rejected dispatch and export", async ({ page }) => {
  const db = new Store(`var/browser-tests-${port}.sqlite`);
  try {
    const org = await signIn(page, await newAccount(page, "Aster Inventory Demonstration"));
    const base = `/workspace/${org}`;
    const action = (command: string, data: Record<string, unknown>) => page.request.post(`/api/action/${command}`, { headers: originHeaders, data: { orgId: org, ...data } });
    await page.getByRole("link", { name: "Add product" }).click();
    await page.getByLabel("Product name").fill("Demo front wheel bearing");
    await page.getByLabel("SKU").fill("DEMO-BEARING");
    await page.getByLabel("Minimum stock").fill("75");
    await page.getByRole("button", { name: "Add product" }).click();
    await expect(page.getByRole("heading", { name: "Demo front wheel bearing" })).toBeVisible();
    const productId = page.url().split("/").at(-1)!;
    const shell = await page.getByRole("navigation", { name: "Workspace navigation" }).elementHandle();
    await page.getByRole("link", { name: "Warehouses", exact: true }).click();
    await page.getByLabel("Warehouse name").fill("Nashik Branch");
    await page.getByLabel("Warehouse code").fill("NSK");
    await page.getByRole("button", { name: "Create warehouse" }).click();
    await expect(page.getByText("Nashik Branch", { exact: true })).toBeVisible();
    expect(await shell!.evaluate(node => node.isConnected)).toBeTruthy();

    const locations = db.rows<{ id: string; name: string }>("SELECT id,name FROM warehouses WHERE org_id=?", org);
    const pune = locations.find(row => row.name === "Pune Main")!.id;
    const nashik = locations.find(row => row.name === "Nashik Branch")!.id;
    async function stock(kind: "receive" | "dispatch", warehouse: string, reference: string, quantity: number) {
      await page.getByRole("navigation", { name: "Workspace navigation" }).getByRole("link", { name: kind === "receive" ? "Receive stock" : "Dispatch stock" }).click();
      await expect(page.getByRole("heading", { name: "Movement details" })).toBeVisible();
      const selector = page.getByRole("combobox", { name: "Warehouse", exact: true });
      await selector.selectOption(warehouse);
      await expect(selector).toHaveValue(warehouse);
      await page.getByLabel("Reference").fill(reference);
      await page.getByLabel("Product for line 1").fill("DEMO-BEARING");
      await page.getByRole("button", { name: /Demo front wheel bearing/ }).click();
      await page.getByLabel("Quantity for line 1").fill(String(quantity));
      const label = kind === "receive" ? "Post receipt" : "Post dispatch";
      await page.getByRole("button", { name: label }).click();
      if (kind === "dispatch") await page.getByRole("dialog", { name: label }).getByRole("button", { name: label }).click();
      await expect(page.getByText("Stock movement posted.")).toBeVisible();
    }
    await stock("receive", pune, "DEMO-RECEIPT-100", 100);
    await stock("receive", nashik, "DEMO-BRANCH-100", 100);
    await stock("dispatch", pune, "DEMO-DISPATCH-30", 30);
    await page.getByRole("navigation", { name: "Workspace navigation" }).getByRole("link", { name: "Dispatch stock" }).click();
    await expect(page.getByRole("heading", { name: "Dispatch stock" })).toBeVisible();
    await page.getByRole("combobox", { name: "Warehouse", exact: true }).selectOption(pune);
    await page.getByLabel("Product for line 1").fill("DEMO-BEARING");
    await page.getByRole("button", { name: /Demo front wheel bearing/ }).click();
    await page.getByLabel("Quantity for line 1").fill("71");
    await expect(page.getByRole("button", { name: "Post dispatch" })).toBeDisabled();
    const rejection = await action("stock", { data: { kind: "dispatch", purpose: "Counter sale", reference: "DEMO-REJECT-71",
      warehouseId: pune, key: randomUUID(), lines: [{ productId, quantity: 71 }] } });
    expect(rejection.status()).toBe(409);
    expect((await rejection.json()).error).toContain("70 available");
    expect(db.one("SELECT id FROM stock_transactions WHERE org_id=? AND reference=?", org, "DEMO-REJECT-71")).toBeUndefined();

    await page.getByRole("navigation", { name: "Workspace navigation" }).getByRole("link", { name: "Products", exact: true }).click();
    await page.getByRole("dialog", { name: "Leave this page?" }).getByRole("button", { name: "Discard changes" }).click();
    await expect(page.getByRole("heading", { name: "Products", exact: true })).toBeVisible();
    await page.goto(`${base}/products?q=DEMO-BEARING`);
    const catalogueRow = page.getByRole("row", { name: /Demo front wheel bearing/ });
    await expect(catalogueRow).toContainText("170");
    await expect(catalogueRow).toContainText("1 warehouse with shortages");
    await catalogueRow.getByRole("link").click();
    await expect(page.getByRole("table", { name: "Warehouse balances" }).getByRole("row", { name: /Pune Main/ })).toContainText("Low stock");
    await expect(page.getByRole("table", { name: "Warehouse balances" }).getByRole("row", { name: /Nashik Branch/ })).toContainText("In stock");
    await page.goto(`${base}/alerts?warehouse=${pune}`);
    await expect(page.getByRole("row", { name: /Demo front wheel bearing/ })).toContainText("Low stock");
    await stock("receive", pune, "DEMO-REPLENISH-10", 10);
    await page.goto(`${base}/alerts?warehouse=${pune}`);
    await expect(page.getByText("No open stock alerts")).toBeVisible();

    await page.goto(`${base}/import`);
    const template = await page.request.get(`/api/download/${org}?type=template`);
    expect(await template.text()).toContain("manufacturer_part");
    const csv = readFileSync("demo/automotive-parts-750.csv", "utf8").replace(/^"sku","name"/, '"Part Code","Part Name"')
      .replace(/^([^\r\n]+)"brand"/, '$1"Part Brand"');
    await page.getByLabel("Product CSV").setInputFiles({ name: "parts.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await page.getByLabel("Warehouse for opening stock").selectOption(pune);
    await page.getByText("Map CSV columns", { exact: true }).click();
    await page.getByLabel("CSV header for SKU").fill("Part Code");
    await page.getByLabel("CSV header for product name").fill("Part Name");
    await page.getByText("Map optional fields", { exact: true }).click();
    await page.getByLabel("CSV header for brand").fill("Part Brand");
    await page.getByRole("button", { name: "Validate and preview" }).click();
    await expect(page.getByRole("heading", { name: "Preview product import" })).toBeVisible();
    await expect(page.getByText("750 data rows")).toBeVisible();
    await expect(page.getByText(/0 rows with errors/)).toBeVisible();
    if (process.env.PARTFLEET_CAPTURE_CHECKS === "1") await page.screenshot({ path: "var/visual-review/import-preview.png" });
    await page.getByRole("button", { name: "Confirm import" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Confirm import" }).click();
    await expect(page.getByRole("heading", { name: "Import results" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("750 created · 0 updated · 0 skipped · 0 failed")).toBeVisible();
    expect(db.one("SELECT COUNT(*) AS total FROM products WHERE org_id=? AND sku LIKE 'DEM-%'", org)?.total).toBe(750);
    expect(db.one("SELECT SUM(on_hand) AS total FROM balances WHERE org_id=? AND warehouse_id=? AND product_id<>?", org, pune, productId)?.total).toBe(1000);
    const second = new Store(`var/browser-tests-${port}.sqlite`);
    expect(second.one("SELECT COUNT(*) AS total FROM products WHERE org_id=?", org)?.total).toBe(751);
    second.db.close();

    await page.getByRole("link", { name: "CSV imports", exact: true }).first().click();
    await expect(page.getByRole("table", { name: "Import history" })).toContainText("complete");
    await page.goto(`${base}/products?q=DEM-&sort=sku&size=10`);
    await expect(page.getByText("Page 1 of 75")).toBeVisible();
    await page.getByRole("link", { name: "Next" }).click();
    await expect(page.getByText("Page 2 of 75")).toBeVisible();
    await page.getByRole("table", { name: "Products" }).getByRole("link").first().click();
    await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Products" }).click();
    await expect(page.getByText("Page 2 of 75")).toBeVisible();
    const filtered = await page.request.get((await page.getByRole("link", { name: "Export CSV" }).getAttribute("href"))!);
    const [columns, ...records] = parseCsv(await filtered.text());
    expect(records).toHaveLength(750);
    expect(records[0][columns.indexOf("manufacturer_part")]).toBe("SAMPLE-MPN-0001");
    expect(records[0][columns.indexOf("description")]).toContain('series "1"\nVerify');
    expect(records[0][columns.indexOf("brand")]).toBe("Horizon Components");
    await page.goto(`${base}/movements`);
    await expect(page.getByRole("heading", { name: "Stock movements" })).toBeVisible();
    await page.goto(`${base}/audit`);
    await expect(page.getByText("import · completed")).toBeVisible();
  } finally {
    db.db.close();
  }
});

test("warehouse staff can access their own location while privileged and cross-business routes deny access", async ({ page }) => {
  const db = new Store(`var/browser-tests-${port}.sqlite`);
  try {
    const owner = await newAccount(page, "Permission Test Business");
    const employee = await newAccount(page, "Permission Test Employee");
    const ownerOrg = db.one<{ id: string }>("SELECT m.org_id AS id FROM memberships m JOIN users u ON u.id=m.user_id WHERE u.email=?", owner.email)!.id;
    const employeeId = db.one<{ id: string }>("SELECT id FROM users WHERE email=?", employee.email)!.id;
    const assigned = db.one<{ id: string }>("SELECT id FROM warehouses WHERE org_id=?", ownerOrg)!.id;
    const restricted = randomUUID();
    const product = randomUUID();
    db.run("INSERT INTO warehouses(org_id,id,name,code) VALUES(?,?,?,?)", ownerOrg, restricted, "Restricted Depot", "RST");
    db.run("INSERT INTO memberships(org_id,user_id,role) VALUES(?,?,'warehouse')", ownerOrg, employeeId);
    db.run("INSERT INTO warehouse_access VALUES(?,?,?)", ownerOrg, employeeId, assigned);
    db.run("INSERT INTO products(org_id,id,sku,name,cost_paise) VALUES(?,?,?,?,?)", ownerOrg, product, "ROLE-TEST", "Staff test part", 60000);
    db.run("INSERT INTO balances(org_id,warehouse_id,product_id,on_hand) VALUES(?,?,?,?)", ownerOrg, assigned, product, 5);
    await page.goto("/login");
    await page.getByLabel("Work email").fill(employee.email);
    await page.getByLabel("Password").fill(employee.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByRole("link", { name: "Permission Test Business" }).click();
    const base = `/workspace/${ownerOrg}`;
    await page.goto(`${base}/products/${product}`);
    await expect(page.getByRole("heading", { name: "Staff test part" })).toBeVisible();
    await expect(page.getByText("Purchase cost", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Restricted Depot", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Edit product" })).toHaveCount(0);
    await page.goto(`${base}/audit`);
    await expect(page.getByRole("heading", { name: "You don’t have access" })).toBeVisible();
    const stockSearch = (warehouse: string) => page.request.post("/api/action/stock-search", {
      headers: originHeaders, data: { orgId: ownerOrg, data: { warehouse, q: "ROLE-TEST", kind: "dispatch" } },
    });
    expect((await stockSearch(assigned)).status()).toBe(200);
    expect((await stockSearch(restricted)).status()).toBe(403);
    expect((await page.request.get(`/api/download/${ownerOrg}?type=products`)).status()).toBe(403);
    const foreignId = randomUUID();
    db.run("INSERT INTO organizations(id,name) VALUES(?,?)", foreignId, "Separate Test Business");
    expect((await page.request.post("/api/action/product", { headers: originHeaders, data: { orgId: foreignId, data: { name: "Denied product", sku: "DENIED" } } })).status()).toBe(403);
    await page.goto(`/workspace/${foreignId}/products`);
    await expect(page.getByRole("heading", { name: "Workspace access denied" })).toBeVisible();
    db.run("UPDATE memberships SET active=0 WHERE org_id=? AND user_id=?", ownerOrg, employeeId);
    expect((await stockSearch(assigned)).status()).toBe(403);
  } finally {
    db.db.close();
  }
});

test("catalogue HTTP search benchmark with 10,000 automotive catalogue records", async ({ page }) => {
  const org = await signIn(page, await newAccount(page, "Catalogue Benchmark"));
  const db = new Store(`var/browser-tests-${port}.sqlite`);
  const [headers, ...parts] = parseCsv(readFileSync("demo/automotive-parts-750.csv", "utf8"));
  const size = 10_000;
  try {
    db.transaction(() => {
      const groups = new Map<string, string>();
      for (let i = 0; i < size; i++) {
        const part = parts[i % parts.length];
        const column = (key: string) => part[headers.indexOf(key)];
        const classification = (kind: "category" | "brand") => {
          const name = column(kind);
          const cacheKey = kind + name;
          let id = groups.get(cacheKey);
          if (!id) {
            id = randomUUID();
            db.run("INSERT INTO classifications(org_id,id,kind,name) VALUES(?,?,?,?)", org, id, kind, name);
            groups.set(cacheKey, id);
          }
          return id;
        };
        db.run(`INSERT INTO products(org_id,id,sku,name,oem,manufacturer_part,category_id,brand_id)
          VALUES(?,?,?,?,?,?,?,?)`, org, randomUUID(), `LOAD-SKU-${i}`, column("name"),
          `LOAD-OEM-${i}`, `LOAD-MPN-${i}`, classification("category"), classification("brand"));
      }
    });
    expect(db.one("SELECT COUNT(*) AS total FROM products WHERE org_id=?", org)?.total).toBe(size);
  } finally { db.db.close(); }

  const samples: Record<string, number[]> = { identifier: [], name: [], sortedPage: [] };
  for (let i = -3; i < 20; i++) {
    const position = Math.abs(i * 157) % size;
    for (const [label, query, expected] of [
      ["identifier", `q=LOAD-OEM-${position}&size=10`, `LOAD-OEM-${position}`],
      ["name", "q=filter&size=25", "filter"],
      ["sortedPage", `sort=sku&page=${Math.abs(i) + 2}&size=25`, "LOAD-SKU"],
    ]) {
      const start = performance.now();
      const response = await page.request.get(`/workspace/${org}/products?${query}`);
      const body = await response.text();
      const duration = performance.now() - start;
      expect(response.status()).toBe(200);
      expect(body.toLowerCase()).toContain(expected.toLowerCase());
      if (i >= 0) samples[label].push(duration);
    }
  }
  const summary = Object.fromEntries(Object.entries(samples).map(([label, times]) => {
    times.sort((first, second) => first - second);
    return [label, { p50: +times[9].toFixed(1), p95: +times[18].toFixed(1) }];
  }));
  console.log("CATALOGUE_HTTP_BENCHMARK", JSON.stringify({ dataset: size, warmups: 3, samplesPerClass: 20,
    platform: process.platform, node: process.version, mode: process.env.PARTFLEET_TEST_BUILD === "1" ? "production build" : "development", milliseconds: summary }));
});




test("queued import reports committed batch progress and validation errors", async ({ page }) => {
  const org = await signIn(page, await newAccount(page, "Queued Import Test"));
  const base = `/workspace/${org}`;
  const csv = "sku,name,opening_quantity\n" + Array.from({ length: 1000 }, (_, index) => `QUE-${index},Queued fixture ${index},0`).join("\n")
    + "\nQUE-BAD,Negative quantity,-1\n";
  await page.goto(`${base}/import`);
  await page.getByLabel("Product CSV").setInputFiles({ name: "queued.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.getByRole("button", { name: "Validate and preview" }).click();
  await expect(page.getByText(/1 row with errors/)).toBeVisible();
  await expect(page.getByRole("row", { name: /QUE-BAD/ })).toContainText("nonnegative whole number");
  const validation = await page.request.get((await page.getByRole("link", { name: "Download errors" }).getAttribute("href"))!);
  expect(await validation.text()).toContain("QUE-BAD");
  await page.getByRole("button", { name: "Confirm import" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirm import" }).click();
  await expect(page.getByRole("heading", { name: "Import in progress" })).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "0");

  const id = new URL(page.url()).pathname.split("/").at(-1)!;
  const db = new Store(`var/browser-tests-${port}.sqlite`);
  try {
    expect(processImport(db, { orgId: org, id }, 250)?.processed).toBe(250);
    await expect(page.getByRole("progressbar")).toHaveAttribute("value", "250");
    expect(processImport(db, { orgId: org, id })?.created).toBe(1000);
    await expect(page.getByRole("heading", { name: "Import results" })).toBeVisible();
    await expect(page.getByText(/1,000 created.*1 failed/)).toBeVisible();
    const download = await page.request.get((await page.getByRole("link", { name: "Download errors" }).getAttribute("href"))!);
    expect(parseCsv(await download.text())).toHaveLength(2);
    expect(processImport(db, { orgId: org, id })).toBeUndefined();
  } finally { db.db.close(); }
});
