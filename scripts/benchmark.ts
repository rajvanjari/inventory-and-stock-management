import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { Store } from "../src/server/db.ts";
import { membership } from "../src/server/access.ts";
import { listProducts } from "../src/server/catalogue.ts";
import { previewImport, processImport, queueImport } from "../src/server/csv.ts";

const root = mkdtempSync(join(tmpdir(), "partfleet-benchmark-"));
const db = new Store(join(root, "benchmark.sqlite"));
try {
  const user = randomUUID(), org = randomUUID(), warehouse = randomUUID();
  db.run("INSERT INTO users(id,email,name,password_hash) VALUES(?,?,?,?)", user, "benchmark@example.invalid", "Benchmark", "fixture");
  db.run("INSERT INTO organizations(id,name) VALUES(?,?)", org, "Synthetic performance data");
  db.run("INSERT INTO memberships(org_id,user_id,role) VALUES(?,?,'owner')", org, user);
  db.run("INSERT INTO warehouses(org_id,id,name,code) VALUES(?,?,?,?)", org, warehouse, "Benchmark", "MAIN");
  const actor = membership(db, user, org);
  const csv = "sku,name,opening_quantity\n" + Array.from({ length: 10_000 }, (_, i) => `BENCH-${i},Fictional filter ${i},2`).join("\n");
  let time = performance.now();
  const job = previewImport(db, actor, { csv, strategy: "create", warehouse });
  const previewMs = performance.now() - time;
  queueImport(db, actor, job.id);
  time = performance.now();
  const completion = processImport(db);
  const importMs = performance.now() - time;
  if (completion?.created !== 10_000 || db.one("SELECT COUNT(*) AS count FROM movements")?.count !== 10_000) throw new Error("Benchmark import did not fully commit.");

  db.run(`WITH RECURSIVE series(n) AS (VALUES(0) UNION ALL SELECT n+1 FROM series WHERE n<89999)
    INSERT INTO products(org_id,id,sku,name,oem,barcode) SELECT ?, 'BENCH-DB-'||n, 'DB-'||n,'Fictional service component '||n,'OEM-'||n,'BAR-'||n FROM series`, org);
  const size = db.one("SELECT COUNT(*) AS total FROM products")?.total;
  const samples = { exact: [] as number[], text: [] as number[], listing: [] as number[] };
  for (let i = -5; i < 50; i++) {
    const index = Math.abs(i * 1753) % 90_000;
    for (const [name, filter] of [
      ["exact", { q: `DB-${index}`, size: 25 }],
      ["text", { q: `service component ${index % 50}`, size: 25 }],
      ["listing", { size: 25, page: Math.abs(i) + 1, sort: "sku" }],
    ] as const) {
      time = performance.now();
      const result = listProducts(db, actor, filter);
      const elapsed = performance.now() - time;
      if (!result.total) throw new Error("Benchmark query returned no records.");
      if (i >= 0) samples[name].push(elapsed);
    }
  }
  const p95 = (values: number[]) => Math.round(values.sort((a, b) => a - b)[Math.ceil(values.length * .95) - 1] * 10) / 10;
  const out = { rows: size, importRows: completion.created, previewMs: Math.round(previewMs), importMs: Math.round(importMs),
    queryP95Ms: { exact: p95(samples.exact), text: p95(samples.text), listing: p95(samples.listing) } };

  const backup = join(root, "backup.sqlite");
  db.run("VACUUM INTO ?", backup);
  const restored = new Store(backup);
  try {
    if (restored.one("SELECT COUNT(*) AS count FROM movements")?.count !== 10_000 ||
        restored.one("SELECT SUM(on_hand) AS total FROM balances")?.total !== 20_000 ||
        restored.one("PRAGMA integrity_check")?.integrity_check !== "ok" ||
        restored.rows("PRAGMA foreign_key_check").length !== 0) throw new Error("Backup validation failed.");
  } finally { restored.db.close(); }
  console.log(JSON.stringify({ ...out, backupVerified: true }, null, 2));
} finally {
  db.db.close();
  rmSync(root, { recursive: true, force: true });
}
