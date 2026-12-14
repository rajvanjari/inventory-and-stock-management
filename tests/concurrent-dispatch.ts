import { randomUUID } from "node:crypto";
import { Store } from "../src/server/db.ts";
import { membership } from "../src/server/access.ts";
import { postStock } from "../src/server/inventory.ts";

const [, , database, user, org, warehouse, product] = process.argv;
const db = new Store(database);
const actor = membership(db, user, org);
try {
  postStock(db, actor, {
    key: randomUUID(), kind: "dispatch", reference: "Concurrent dispatch", purpose: "Counter sale",
    warehouseId: warehouse, lines: [{ productId: product, quantity: 1 }],
  });
  console.log("committed");
} catch (error) {
  console.log(error instanceof Error ? error.message : String(error));
  process.exitCode = 2;
} finally {
  db.db.close();
}
