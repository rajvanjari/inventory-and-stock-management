import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { test } from "node:test";
import { Store } from "../src/server/db.ts";
import { audit, membership, type Actor } from "../src/server/access.ts";
import { login, register, resetPassword, requestReset, sessionUser, verifyEmail } from "../src/server/auth.ts";
import { addFitment, listProducts, productDetails, saveProduct } from "../src/server/catalogue.ts";
import { importPreview, parseCsv, previewImport, processImport, queueImport, writeCsv } from "../src/server/csv.ts";
import { postStock } from "../src/server/inventory.ts";
import { enabledVehicleCategories, saveVehicleCategories } from "../src/server/settings.ts";

function fixture(cleanup: (operation: () => void) => void) {
  const dir = mkdtempSync(join(tmpdir(), "partfleet-"));
  const path = join(dir, "test.sqlite");
  const db = new Store(path);
  cleanup(() => { db.db.close(); rmSync(dir, { recursive: true, force: true }); });
  return { db, path };
}

function business(db: Store, role: Actor["role"] = "owner", orgId: string = randomUUID()) {
  const userId = randomUUID();
  const warehouseId = randomUUID();
  db.run("INSERT OR IGNORE INTO organizations(id,name) VALUES(?,?)", orgId, "Test Parts");
  db.run("INSERT INTO users(id,email,name,password_hash) VALUES(?,?,?,?)", userId, `${userId}@example.invalid`, "Test employee", "fixture");
  db.run("INSERT INTO memberships(org_id,user_id,role) VALUES(?,?,?)", orgId, userId, role);
  db.run("INSERT INTO warehouses(org_id,id,name,code) VALUES(?,?,?,?)", orgId, warehouseId, "Test storage", warehouseId);
  return { actor: membership(db, userId, orgId), warehouseId };
}

function movement(db: Store, actor: Actor, warehouseId: string, productId: string, quantity: number, kind: "receipt" | "dispatch" = "receipt", key = randomUUID()) {
  return postStock(db, actor, {
    key, warehouseId, kind, reference: "TEST-001", purpose: kind === "receipt" ? "Opening stock" : "Counter sale",
    lines: [{ productId, quantity }],
  });
}

test("catalogue uniqueness, cross-tenant isolation, filtering, exact SKU priority and cost permissions", t => {
  const { db } = fixture(fn => t.after(fn));
  const { actor, warehouseId } = business(db);
  const rival = business(db).actor;
  const seller = business(db, "sales", actor.orgId).actor;
  const id = saveProduct(db, actor, { sku: "PAD-100", name: "Zebra pads", cost_paise: 1200, min_stock: 3 });
  saveProduct(db, actor, { sku: "PAD-1000", name: "Alpha pads" });
  assert.throws(() => saveProduct(db, actor, { sku: "pad-100", name: "Dup" }), /already used/);
  assert.ok(saveProduct(db, rival, { sku: "PAD-100", name: "Independent product" }));
  assert.equal(productDetails(db, rival, id), undefined);
  assert.throws(() => membership(db, seller.userId, rival.orgId), /access/);
  assert.equal(productDetails(db, seller, id)?.product.cost_paise, undefined);
  assert.equal(listProducts(db, seller, { q: "pad-100" }).items[0]?.id, id);
  assert.equal(listProducts(db, seller, { q: "%" }).total, 0);
  assert.equal(listProducts(db, rival, { q: "PAD" }).total, 1);
  movement(db, actor, warehouseId, id, 1);
  assert.equal(listProducts(db, actor, { status: "low", warehouse: warehouseId }).total, 1);
  assert.throws(() => saveProduct(db, seller, { sku: "OTHER", name: "Reject" }), /role/);
});

test("receipt 100, dispatch 30, reject 71, replay safely, audit immutability and restart persistence", t => {
  const { db, path } = fixture(fn => t.after(fn));
  const { actor, warehouseId } = business(db);
  const id = saveProduct(db, actor, { sku: "T-1", name: "Brake test", cost_paise: 300 });
  movement(db, actor, warehouseId, id, 100);
  const key = randomUUID();
  const dispatch = movement(db, actor, warehouseId, id, 30, "dispatch", key);
  assert.equal(movement(db, actor, warehouseId, id, 30, "dispatch", key).id, dispatch.id);
  assert.throws(() => movement(db, actor, warehouseId, id, 29, "dispatch", key), /different stock details/);
  assert.throws(() => movement(db, actor, warehouseId, id, 71, "dispatch"), /70 available/);
  assert.throws(() => postStock(db, actor, { key: randomUUID(), warehouseId, kind: "dispatch", reference: "TEST-FAIL", purpose: "Counter sale",
    lines: [{ productId: id, quantity: 1 }, { productId: randomUUID(), quantity: 1 }] }), /unavailable/);
  assert.equal(db.one("SELECT on_hand FROM balances")?.on_hand, 70);
  assert.equal(db.one("SELECT COUNT(*) AS count FROM movements")?.count, 2);
  assert.equal(db.one("SELECT cost_paise FROM movements WHERE delta=-30")?.cost_paise, 9000);
  assert.throws(() => db.run("DELETE FROM movements"), /immutable/);
  assert.throws(() => db.run("UPDATE stock_transactions SET reference='changed'"), /immutable/);
  assert.throws(() => db.run("DELETE FROM audit_log"), /immutable/);
  const reopened = new Store(path);
  assert.equal(reopened.one("SELECT on_hand FROM balances")?.on_hand, 70);
  reopened.db.close();
});

test("independent processes competing for the last unit allow one dispatch", async t => {
  const { db, path } = fixture(fn => t.after(fn));
  const { actor, warehouseId } = business(db);
  const id = saveProduct(db, actor, { sku: "LAST-1", name: "Last one" });
  movement(db, actor, warehouseId, id, 1);
  const race = () => new Promise<number>((resolve, reject) => {
    execFile(process.execPath, ["tests/concurrent-dispatch.ts", path, actor.userId, actor.orgId, warehouseId, id], (error, stdout) => {
      if (!error && stdout.includes("committed")) resolve(0);
      else if (error?.code === 2 && stdout.includes("0 available")) resolve(2);
      else reject(error ?? new Error(stdout));
    });
  });
  assert.deepEqual((await Promise.all([race(), race()])).sort(), [0, 2]);
  assert.equal(db.one("SELECT on_hand FROM balances")?.on_hand, 0);
  assert.equal(db.one("SELECT COUNT(*) AS count FROM stock_alerts")?.count, 1);
  movement(db, actor, warehouseId, id, 2);
  assert.equal(db.one("SELECT COUNT(*) AS count FROM stock_alerts")?.count, 0);
});

test("warehouse assignments and suspension are enforced in the transaction", t => {
  const { db } = fixture(fn => t.after(fn));
  const owner = business(db);
  const staff = business(db, "warehouse", owner.actor.orgId);
  const item = saveProduct(db, owner.actor, { sku: "LOCKED", name: "Part" });
  assert.throws(() => movement(db, staff.actor, owner.warehouseId, item, 1), /unavailable/);
  db.run("INSERT INTO warehouse_access VALUES(?,?,?)", owner.actor.orgId, staff.actor.userId, owner.warehouseId);
  movement(db, staff.actor, owner.warehouseId, item, 1);
  assert.equal(listProducts(db, staff.actor).items.length, 1);
  db.run("UPDATE memberships SET active=0 WHERE org_id=? AND user_id=?", owner.actor.orgId, staff.actor.userId);
  assert.throws(() => movement(db, staff.actor, owner.warehouseId, item, 1), /access/);
});

test("fitment finder uses source-backed records and explicit universal inclusion", t => {
  const { db } = fixture(fn => t.after(fn));
  const { actor } = business(db);
  const confirmed = saveProduct(db, actor, { sku: "FIT", name: "Fixture confirmed" });
  saveProduct(db, actor, { sku: "UNI", name: "Fixture universal", compatibility: "universal" });
  saveProduct(db, actor, { sku: "UNK", name: "Fixture unknown" });
  const vehicle = { category: "Passenger cars", manufacturer: "Fixture maker", model: "Fixture model" } as const;
  addFitment(db, actor, confirmed, { ...vehicle, year_from: 2020, year_to: 2023, source: "Fictional test fixture" });
  assert.deepEqual(listProducts(db, actor, { vehicle: { ...vehicle, year: 2022 } }).items.map(p => p.id), [confirmed]);
  assert.equal(listProducts(db, actor, { vehicle: { ...vehicle, year: 2024 } }).total, 0);
  assert.equal(listProducts(db, actor, { vehicle: { ...vehicle, year: 2022, universal: true } }).total, 2);
});

test("CSV imports 750 rows with recorded opening stock, rejects invalid rows and reruns once", t => {
  const { db } = fixture(fn => t.after(fn));
  const { actor, warehouseId } = business(db);
  const csv = "sku,name,opening_quantity\r\n" + Array.from({ length: 750 }, (_, i) => `CSV-${i},"Part, ${i}",2`).join("\r\n") + "\r\nCSV-0,Duplicate,1\r\nNEG,Negative,-1\r\nMAL,Malformed\r\n";
  const input = { csv, warehouse: warehouseId, strategy: "create" };
  const job = previewImport(db, actor, input);
  assert.equal(importPreview(db, actor, job).errors, 3);
  queueImport(db, actor, job.id);
  const result = processImport(db);
  assert.equal(result?.created, 750);
  assert.equal(result?.failed, 3);
  assert.equal(previewImport(db, actor, input).id, job.id);
  queueImport(db, actor, job.id);
  assert.equal(processImport(db), undefined);
  assert.equal(db.one("SELECT SUM(on_hand) AS total FROM balances")?.total, 1500);
  assert.equal(db.one("SELECT COUNT(*) AS total FROM movements")?.total, 750);
  assert.equal(listProducts(db, actor, { size: 50, page: 3, sort: "sku" }).page, 3);
  assert.equal(listProducts(db, actor, {}, true).items.length, 750);
});

test("CSV quoting and export injection protection", () => {
  assert.deepEqual(parseCsv('\uFEFFsku,name\r\nX,"part ""quoted""\nline"\r\n'), [["sku", "name"], ["X", 'part "quoted"\nline']]);
  assert.throws(() => parseCsv('a,b\n4,"incomplete'), /quoted value/);
  assert.equal(writeCsv([["  =1+1", -2, "part"]]), '"\'  =1+1","-2","part"\r\n');
});

test("local account verification and reset links are single-use, reset revokes sessions", async t => {
  const { db } = fixture(fn => t.after(fn));
  const email = "owner@example.invalid";
  const password = "test password 1234";
  const { token } = await register(db, { name: "Owner", organization: "Test business", warehouse: "Main warehouse", email, password });
  await assert.rejects(login(db, { email, password }), /Verify/);
  verifyEmail(db, token);
  assert.throws(() => verifyEmail(db, token), /already been used/);
  const session = await login(db, { email, password });
  assert.equal(sessionUser(db, session)?.email, email);
  const next = requestReset(db, email)!;
  await resetPassword(db, next, "replacement password 1234");
  assert.equal(sessionUser(db, session), undefined);
  await assert.rejects(resetPassword(db, next, "replacement password 5678"), /already been used/);
  const actor = db.one<{ org_id: string; user_id: string }>("SELECT org_id,user_id FROM memberships")!;
  audit(db, membership(db, actor.user_id, actor.org_id), "test.event", "test");
  assert.equal(db.one("SELECT event FROM audit_log")?.event, "test.event");
});



test("CSV metadata edits retain unlisted fields and never add stock to an existing SKU", t => {
  const { db } = fixture(fn => t.after(fn));
  const { actor, warehouseId } = business(db);
  const id = saveProduct(db, actor, { name: "Existing", sku: "EX", oem: "AS-12", min_stock: 8, cost_paise: 1200 });
  movement(db, actor, warehouseId, id, 100);
  const file = previewImport(db, actor, { csv: "sku,name\nEX,Updated\n", strategy: "update" });
  queueImport(db, actor, file.id);
  assert.equal(processImport(db)?.updated, 1);
  const row = productDetails(db, actor, id)?.product;
  assert.equal(row?.name, "Updated");
  assert.equal(row?.oem, "AS-12");
  assert.equal(row?.min_stock, 8);
  assert.equal(row?.cost_paise, 1200);
  const withStock = previewImport(db, actor, { csv: "sku,name,opening_quantity\nEX,Updated,10\n", strategy: "update", warehouse: warehouseId });
  queueImport(db, actor, withStock.id);
  assert.equal(processImport(db)?.failed, 1);
  assert.equal(db.one("SELECT on_hand FROM balances")?.on_hand, 100);
});

test("vehicle category preferences apply per tenant without removing confirmed records", t => {
  const { db } = fixture(fn => t.after(fn));
  const { actor } = business(db);
  const rival = business(db).actor;
  const id = saveProduct(db, actor, { name: "Fixture bearing", sku: "VC-1" });
  const vehicle = { category: "Passenger cars", manufacturer: "Fixture", model: "Demo" } as const;
  addFitment(db, actor, id, { ...vehicle, year_from: 2015, year_to: 2020, source: "Synthetic test fixture" });
  saveVehicleCategories(db, actor, ["Trucks"]);
  assert.deepEqual(enabledVehicleCategories(db, actor), ["Trucks"]);
  assert.ok(enabledVehicleCategories(db, rival).includes("Passenger cars"));
  assert.throws(() => listProducts(db, actor, { vehicle }), /disabled/);
  assert.equal(productDetails(db, actor, id)?.fitments.length, 1);
});

test("invalid and zero quantities leave the balance, ledger and successful audit untouched", t => {
  const { db } = fixture(fn => t.after(fn));
  const { actor, warehouseId } = business(db);
  const productId = saveProduct(db, actor, { sku: "QTY-TEST", name: "Quantity test" });
  movement(db, actor, warehouseId, productId, 100);
  for (const quantity of [0, -1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, "12", null, undefined]) {
    for (const kind of ["receipt", "dispatch"] as const) {
      assert.throws(() => movement(db, actor, warehouseId, productId, quantity as number, kind));
    }
  }
  assert.throws(() => db.run("UPDATE balances SET on_hand=-1 WHERE org_id=?", actor.orgId), /CHECK constraint/);
  assert.throws(() => db.run("UPDATE balances SET reserved=101 WHERE org_id=?", actor.orgId), /CHECK constraint/);
  assert.equal(db.one("SELECT on_hand FROM balances")?.on_hand, 100);
  assert.equal(db.one("SELECT COUNT(*) AS count FROM stock_transactions")?.count, 1);
  assert.equal(db.one("SELECT COUNT(*) AS count FROM movements")?.count, 1);
  assert.equal(db.one("SELECT COUNT(*) AS count FROM audit_log WHERE event LIKE 'stock.%'")?.count, 1);
});

test("warehouse shortages survive aggregation and refresh on threshold and balance changes", t => {
  const { db } = fixture(fn => t.after(fn));
  const { actor, warehouseId } = business(db);
  const secondary = business(db, "owner", actor.orgId).warehouseId;
  const item = { sku: "THRESHOLD", name: "Test bearing", min_stock: 20 };
  const product = saveProduct(db, actor, item);
  movement(db, actor, warehouseId, product, 100);
  movement(db, actor, secondary, product, 25);
  saveProduct(db, actor, { ...item, min_stock: 26 }, product);
  const combined = listProducts(db, actor, { status: "warehouse-shortage" }).items[0];
  assert.equal(combined?.available, 125);
  assert.equal(combined?.shortages, 1);
  assert.equal(listProducts(db, actor, { warehouse: warehouseId, status: "warehouse-shortage" }).total, 0);
  movement(db, actor, secondary, product, 25, "dispatch");
  assert.equal(db.one("SELECT level FROM stock_alerts")?.level, "out");
  movement(db, actor, secondary, product, 26);
  assert.equal(db.one("SELECT level FROM stock_alerts")?.level, "low");
  saveProduct(db, actor, { ...item, min_stock: 25 }, product);
  assert.equal(listProducts(db, actor, { status: "warehouse-shortage" }).total, 0);
});

test("CSV batches resume from committed progress without duplicate receipts", t => {
  const { db, path } = fixture(fn => t.after(fn));
  const { actor, warehouseId } = business(db);
  const input = { csv: "sku,name,category,brand,opening_quantity\nSKU1,Part one,Filters,Example,1\nSKU2,Part two,Filters,Example,2\nSKU3,Part three,Filters,Example,3", warehouse: warehouseId, strategy: "create" };
  const job = previewImport(db, actor, input);
  queueImport(db, actor, job.id);
  assert.equal(processImport(db, undefined, 1)?.processed, 1);
  assert.equal(db.one("SELECT state FROM import_jobs")?.state, "queued");
  const restarted = new Store(path);
  try {
    assert.equal(processImport(restarted, undefined, 1)?.processed, 2);
    assert.equal(processImport(restarted, undefined, 1)?.created, 3);
    assert.equal(processImport(restarted), undefined);
    assert.equal(restarted.one("SELECT COUNT(*) AS count FROM classifications")?.count, 2);
    assert.equal(restarted.one("SELECT COUNT(*) AS count FROM movements")?.count, 3);
    assert.equal(restarted.one("SELECT SUM(on_hand) AS total FROM balances")?.total, 6);
  } finally { restarted.db.close(); }
});

test("additive schema updates preserve a pre-existing workspace and its ledger", t => {
  const { db, path } = fixture(fn => t.after(fn));
  const { actor, warehouseId } = business(db);
  const product = saveProduct(db, actor, { sku: "PREEXISTING", name: "Existing catalogue part" });
  const posted = movement(db, actor, warehouseId, product, 12);
  db.db.exec("DROP INDEX fitment_product; DROP INDEX product_category_lookup; DROP INDEX product_brand_lookup;");
  const upgraded = new Store(path);
  try {
    assert.ok(upgraded.one("SELECT name FROM sqlite_master WHERE type='index' AND name='fitment_product'"));
    assert.equal(upgraded.one("SELECT on_hand FROM balances WHERE org_id=? AND product_id=?", actor.orgId, product)?.on_hand, 12);
    assert.equal(upgraded.one("SELECT delta FROM movements WHERE org_id=? AND transaction_id=?", actor.orgId, posted.id)?.delta, 12);
  } finally { upgraded.db.close(); }
});
