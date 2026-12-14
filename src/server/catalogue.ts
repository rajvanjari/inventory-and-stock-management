import { randomUUID } from "node:crypto";
import type { SQLInputValue } from "node:sqlite";
import type { Store } from "./db.ts";
import { audit, can, DomainError, membership, requirePermission, requireWarehouse, warehouses, type Actor } from "./access.ts";
import { refreshAlert } from "./inventory.ts";
import { requireVehicleCategory } from "./settings.ts";
import { classificationInput, fitmentInput, productInput, type ProductInput } from "./validation.ts";

export type Product = Omit<ReturnType<typeof productInput.parse>, "compatibility"> & {
  id: string; compatibility: "confirmed" | "universal" | "unknown"; archived: number;
  category: string | null; brand: string | null; created_at: string; updated_at: string;
  on_hand: number; reserved: number; available: number; tracked: number; shortages: number;
};

export const stockStatus = (available: number, minimum: number) =>
  available === 0 ? "Out of stock" : available <= minimum ? "Low stock" : "In stock";

function productRecord(db: Store, actor: Actor, id: string) {
  return db.one<Product>(`SELECT p.*,c.name AS category,b.name AS brand FROM products p
    LEFT JOIN classifications c ON c.org_id=p.org_id AND c.id=p.category_id
    LEFT JOIN classifications b ON b.org_id=p.org_id AND b.id=p.brand_id
    WHERE p.org_id=? AND p.id=?`, actor.orgId, id);
}

export function saveProduct(db: Store, actor: Actor, raw: ProductInput, id?: string) {
  return db.transaction(() => saveProductInTransaction(db, actor, raw, id));
}

/** Called only inside a write transaction opened by a workflow. */
export function saveProductInTransaction(db: Store, actor: Actor, raw: ProductInput, id?: string) {
  actor = membership(db, actor.userId, actor.orgId);
  requirePermission(actor, "catalogue");
  const input = productInput.parse(raw);
  if (input.cost_paise !== undefined) requirePermission(actor, "cost");
  const previous = id ? productRecord(db, actor, id) : undefined;
  if (id && !previous) throw new DomainError("This product was not found.", 404);
  if (previous?.archived) throw new DomainError("Restore this product before editing it.", 409);
  const duplicate = db.one<{ id: string }>("SELECT id FROM products WHERE org_id=? AND sku=?", actor.orgId, input.sku);
  if (duplicate && duplicate.id !== id) throw new DomainError("This SKU is already used in your workspace.", 409);
  for (const [kind, related] of [["category", input.category_id], ["brand", input.brand_id]] as const) {
    if (related && !db.one("SELECT id FROM classifications WHERE org_id=? AND id=? AND kind=?", actor.orgId, related, kind)) {
      throw new DomainError(`Choose a valid ${kind}.`);
    }
  }

  const productId = id ?? randomUUID();
  const hasFitment = db.one("SELECT id FROM fitments WHERE org_id=? AND product_id=? LIMIT 1", actor.orgId, productId);
  if (hasFitment && input.compatibility === "universal") {
    throw new DomainError("Remove confirmed vehicle records before marking this product universal.", 409);
  }
  const record = { ...input, cost_paise: input.cost_paise ?? previous?.cost_paise ?? 0, compatibility: hasFitment ? "confirmed" : input.compatibility };
  const fields = Object.keys(record);
  const args = Object.values(record);
  if (previous) {
    db.run(`UPDATE products SET ${fields.map(key => `${key}=?`).join(",")},updated_at=CURRENT_TIMESTAMP WHERE org_id=? AND id=?`,
      ...args, actor.orgId, productId);
    if (previous.min_stock !== input.min_stock) {
      for (const balance of db.rows<{ warehouse_id: string }>("SELECT warehouse_id FROM balances WHERE org_id=? AND product_id=?", actor.orgId, productId)) {
        refreshAlert(db, actor.orgId, balance.warehouse_id, productId);
      }
    }
  } else {
    db.run(`INSERT INTO products(org_id,id,${fields.join(",")}) VALUES(${["?", "?", ...fields.map(() => "?")].join(",")})`, actor.orgId, productId, ...args);
  }
  audit(db, actor, previous ? "product.updated" : "product.created", productId, { before: previous, after: record });
  return productId;
}

export function setArchived(db: Store, actor: Actor, id: string, archived: boolean) {
  db.transaction(() => {
    actor = membership(db, actor.userId, actor.orgId);
    requirePermission(actor, "catalogue");
    const previous = productRecord(db, actor, id);
    if (!previous) throw new DomainError("This product was not found.", 404);
    if (archived && db.one("SELECT product_id FROM balances WHERE org_id=? AND product_id=? AND on_hand>0", actor.orgId, id)) {
      throw new DomainError("Move or dispatch remaining stock before archiving this product.", 409);
    }
    if (Boolean(previous.archived) === archived) return;
    db.run("UPDATE products SET archived=?,updated_at=CURRENT_TIMESTAMP WHERE org_id=? AND id=?", Number(archived), actor.orgId, id);
    for (const balance of db.rows<{ warehouse_id: string }>("SELECT warehouse_id FROM balances WHERE org_id=? AND product_id=?", actor.orgId, id)) {
      refreshAlert(db, actor.orgId, balance.warehouse_id, id);
    }
    audit(db, actor, archived ? "product.archived" : "product.restored", id);
  });
}

export function classifications(db: Store, actor: Actor) {
  return db.rows<{ id: string; name: string; kind: "brand" | "category"; parent_id: string | null }>(
    "SELECT id,name,kind,parent_id FROM classifications WHERE org_id=? ORDER BY kind,name", actor.orgId);
}

export function saveClassification(db: Store, actor: Actor, raw: unknown, id?: string) {
  return db.transaction(() => saveClassificationInTransaction(db, actor, raw, id));
}

export function saveClassificationInTransaction(db: Store, actor: Actor, raw: unknown, id?: string) {
  const input = classificationInput.parse(raw);
  actor = membership(db, actor.userId, actor.orgId);
  requirePermission(actor, "catalogue");
  const previous = id ? db.one<{ kind: string; parent_id: string | null }>("SELECT * FROM classifications WHERE org_id=? AND id=?", actor.orgId, id) : undefined;
  if (id && (!previous || previous.kind !== input.kind)) throw new DomainError("This classification was not found.", 404);
  const parentId = previous ? previous.parent_id : input.parentId;
  if (parentId && (input.kind !== "category" || !db.one(
    "SELECT id FROM classifications WHERE org_id=? AND id=? AND kind='category' AND parent_id IS NULL", actor.orgId, parentId))) {
    throw new DomainError("Choose a top-level category.");
  }
  const duplicate = db.one<{ id: string }>("SELECT id FROM classifications WHERE org_id=? AND kind=? AND name=?", actor.orgId, input.kind, input.name);
  if (duplicate && duplicate.id !== id) throw new DomainError("That name is already in use.", 409);
  const key = id ?? randomUUID();
  if (previous) db.run("UPDATE classifications SET name=? WHERE org_id=? AND id=?", input.name, actor.orgId, key);
  else db.run("INSERT INTO classifications(org_id,id,kind,name,parent_id) VALUES(?,?,?,?,?)", actor.orgId, key, input.kind, input.name, parentId);
  audit(db, actor, previous ? "classification.updated" : "classification.created", key, { before: previous, after: input });
  return key;
}

export function addFitment(db: Store, actor: Actor, productId: string, raw: unknown) {
  const fitment = fitmentInput.parse(raw);
  return db.transaction(() => {
    actor = membership(db, actor.userId, actor.orgId);
    requirePermission(actor, "catalogue");
    const product = productRecord(db, actor, productId);
    if (!product || product.archived) throw new DomainError("This product is unavailable.", 404);
    requireVehicleCategory(db, actor, fitment.category);
    if (product.compatibility === "universal") throw new DomainError("Set this product to unknown before adding confirmed records.");
    const id = randomUUID();
    db.run(`INSERT INTO fitments(org_id,id,product_id,category,manufacturer,model,variant,fuel,engine,year_from,year_to,source)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`, actor.orgId, id, productId, fitment.category, fitment.manufacturer, fitment.model,
      fitment.variant, fitment.fuel, fitment.engine, fitment.year_from, fitment.year_to, fitment.source);
    db.run("UPDATE products SET compatibility='confirmed',updated_at=CURRENT_TIMESTAMP WHERE org_id=? AND id=?", actor.orgId, productId);
    audit(db, actor, "fitment.created", productId, { after: fitment });
    return id;
  });
}

export function deleteFitment(db: Store, actor: Actor, productId: string, id: string) {
  db.transaction(() => {
    actor = membership(db, actor.userId, actor.orgId);
    requirePermission(actor, "catalogue");
    const previous = db.one("SELECT * FROM fitments WHERE org_id=? AND product_id=? AND id=?", actor.orgId, productId, id);
    if (!previous) throw new DomainError("This compatibility record was not found.", 404);
    db.run("DELETE FROM fitments WHERE org_id=? AND product_id=? AND id=?", actor.orgId, productId, id);
    db.run(`UPDATE products SET compatibility='unknown',updated_at=CURRENT_TIMESTAMP WHERE org_id=? AND id=?
      AND NOT EXISTS(SELECT 1 FROM fitments WHERE org_id=? AND product_id=?)`, actor.orgId, productId, actor.orgId, productId);
    audit(db, actor, "fitment.removed", productId, { before: previous });
  });
}

export type CatalogueFilter = {
  q?: string; status?: string; category?: string; brand?: string; warehouse?: string; sort?: string;
  page?: number; size?: number; archived?: boolean;
  vehicle?: { category: string; manufacturer?: string; model?: string; variant?: string; year?: number; fuel?: string; engine?: string; universal?: boolean };
};

export function listProducts(db: Store, actor: Actor, filter: CatalogueFilter = {}, all = false) {
  const ids = filter.warehouse ? [requireWarehouse(db, actor, filter.warehouse).id] : warehouses(db, actor).map(item => item.id);
  const available = "(COALESCE(s.on_hand,0)-COALESCE(s.reserved,0))";
  const catalogueSource = `FROM products p
    LEFT JOIN classifications c ON c.org_id=p.org_id AND c.id=p.category_id
    LEFT JOIN classifications b ON b.org_id=p.org_id AND b.id=p.brand_id`;
  const source = `${catalogueSource}
    LEFT JOIN (SELECT b.product_id,SUM(b.on_hand) AS on_hand,SUM(b.reserved) AS reserved,COUNT(*) AS tracked,COUNT(a.level) AS shortages FROM balances b
      LEFT JOIN stock_alerts a ON a.org_id=b.org_id AND a.warehouse_id=b.warehouse_id AND a.product_id=b.product_id
      WHERE b.org_id=? AND b.warehouse_id IN (${ids.map(() => "?").join(",") || "NULL"}) GROUP BY b.product_id) s ON s.product_id=p.id`;
  const conditions = ["p.org_id=?", "p.archived=?"];
  const args: SQLInputValue[] = [actor.orgId, ...ids, actor.orgId, Number(Boolean(filter.archived))];
  if (actor.role === "warehouse") conditions.push("s.product_id IS NOT NULL");
  if (filter.category) { conditions.push("p.category_id=?"); args.push(filter.category); }
  if (filter.brand) { conditions.push("p.brand_id=?"); args.push(filter.brand); }
  if (filter.status === "warehouse-shortage") conditions.push("s.shortages>0");
  if (filter.status === "out") conditions.push(`${available}=0`);
  if (filter.status === "low") conditions.push(`${available}>0 AND ${available}<=p.min_stock`);
  if (filter.status === "in") conditions.push(`${available}>p.min_stock`);
  const search = filter.q?.trim().slice(0, 150);
  if (search) {
    const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
    conditions.push(`(p.sku=? OR p.oem=? OR p.manufacturer_part=? OR p.barcode=? OR
      p.name LIKE ? ESCAPE '\\' OR p.sku LIKE ? ESCAPE '\\' OR p.oem LIKE ? ESCAPE '\\' OR
      p.manufacturer_part LIKE ? ESCAPE '\\' OR p.barcode LIKE ? ESCAPE '\\' OR
      c.name LIKE ? ESCAPE '\\' OR b.name LIKE ? ESCAPE '\\' OR EXISTS(
        SELECT 1 FROM fitments f WHERE f.org_id=p.org_id AND f.product_id=p.id AND f.model LIKE ? ESCAPE '\\'))`);
    args.push(search, search, search, search, ...Array<SQLInputValue>(8).fill(pattern));
  }
  const vehicle = filter.vehicle;
  if (vehicle) {
    requireVehicleCategory(db, actor, vehicle.category);
    const match = ["f.org_id=p.org_id", "f.product_id=p.id", "f.category=?"];
    args.push(vehicle.category);
    for (const field of ["manufacturer", "model", "variant", "fuel", "engine"] as const) {
      if (vehicle[field]) { match.push(`f.${field} COLLATE NOCASE=?`); args.push(vehicle[field]!); }
    }
    if (vehicle.year) { match.push("? BETWEEN f.year_from AND f.year_to"); args.push(vehicle.year); }
    conditions.push(`(EXISTS(SELECT 1 FROM fitments f WHERE ${match.join(" AND ")})${vehicle.universal ? " OR p.compatibility='universal'" : ""})`);
  }
  const where = `WHERE ${conditions.join(" AND ")}`;
  const sort = filter.sort === "stock" ? "available DESC,p.name" : filter.sort === "sku" ? "p.sku" : "p.name";
  const rank = search ? "CASE WHEN ? COLLATE NOCASE IN (p.sku,p.oem,p.manufacturer_part,p.barcode) THEN 0 ELSE 1 END," : "";
  // Skip warehouse aggregation for counts that only depend on product metadata.
  const scopedCount = actor.role === "warehouse" || ["out", "low", "in", "warehouse-shortage"].includes(filter.status ?? "");
  const countSource = scopedCount ? source : catalogueSource;
  const total = db.one<{ count: number }>(`SELECT COUNT(*) AS count ${countSource} ${where}`, ...(scopedCount ? args : args.slice(ids.length + 1)))!.count;
  const size = [10, 25, 50, 100].includes(filter.size ?? 0) ? filter.size! : 25;
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(Math.max(1, Math.trunc(filter.page || 1)), pages);
  const fields = `p.id,p.sku,p.name,p.description,p.oem,p.manufacturer_part,p.barcode,p.category_id,p.brand_id,
    p.price_paise,p.mrp_paise,p.hsn,p.gst_bps,p.unit,p.min_stock,p.reorder_qty,p.condition,p.warranty,p.compatibility,
    p.archived,p.created_at,p.updated_at,c.name AS category,b.name AS brand,
    COALESCE(s.on_hand,0) AS on_hand,COALESCE(s.reserved,0) AS reserved,${available} AS available,COALESCE(s.tracked,0) AS tracked,COALESCE(s.shortages,0) AS shortages`;
  const items = db.rows<Product>(`SELECT ${fields}${can(actor, "cost") ? ",p.cost_paise" : ""} ${source} ${where}
    ORDER BY ${rank}${sort},p.id ${all ? "" : "LIMIT ? OFFSET ?"}`, ...args, ...(search ? [search] : []), ...(all ? [] : [size, (page - 1) * size]));
  return { items, total, pages, size, page };
}

export function productDetails(db: Store, actor: Actor, id: string) {
  const product = productRecord(db, actor, id);
  if (!product) return;
  const allowed = warehouses(db, actor);
  const ids = allowed.map(item => item.id);
  if (actor.role === "warehouse" && !db.one(`SELECT product_id FROM balances WHERE org_id=? AND product_id=?
    AND warehouse_id IN (${ids.map(() => "?").join(",") || "NULL"})`, actor.orgId, id, ...ids)) return;
  if (!can(actor, "cost")) delete product.cost_paise;
  const balances = db.rows(`SELECT w.id,w.name,COALESCE(b.on_hand,0) AS on_hand,COALESCE(b.reserved,0) AS reserved,
    COALESCE(b.on_hand-b.reserved,0) AS available,(b.product_id IS NOT NULL) AS tracked FROM warehouses w
    LEFT JOIN balances b ON b.org_id=w.org_id AND b.warehouse_id=w.id AND b.product_id=?
    WHERE w.org_id=? AND w.id IN (${ids.map(() => "?").join(",") || "NULL"}) ORDER BY w.name`, id, actor.orgId, ...ids);
  const fitments = db.rows("SELECT * FROM fitments WHERE org_id=? AND product_id=? ORDER BY manufacturer,model,year_from", actor.orgId, id);
  return { product, balances, fitments };
}

export function movementList(db: Store, actor: Actor, filter: { warehouse?: string; product?: string; from?: string; to?: string } = {}, limit: number | null = 100) {
  const ids = filter.warehouse ? [requireWarehouse(db, actor, filter.warehouse).id] : warehouses(db, actor).map(item => item.id);
  const conditions = [`m.org_id=? AND t.warehouse_id IN (${ids.map(() => "?").join(",") || "NULL"})`];
  const args = [actor.orgId, ...ids];
  if (filter.product) { conditions.push("m.product_id=?"); args.push(filter.product); }
  if (filter.from) { conditions.push("t.created_at>=?"); args.push(filter.from); }
  if (filter.to) { conditions.push("t.created_at<?"); args.push(filter.to); }
  return db.rows(`SELECT t.id,t.reference,t.kind,t.purpose,t.created_at,w.name AS warehouse,p.name,p.sku,p.id AS product_id,
    m.delta,m.before_qty,m.after_qty${can(actor, "cost") ? ",m.cost_paise" : ""} FROM movements m
    JOIN stock_transactions t ON t.org_id=m.org_id AND t.id=m.transaction_id
    JOIN warehouses w ON w.org_id=t.org_id AND w.id=t.warehouse_id
    JOIN products p ON p.org_id=m.org_id AND p.id=m.product_id WHERE ${conditions.join(" AND ")}
    ORDER BY t.created_at DESC,t.rowid DESC,t.id,m.product_id ${limit === null ? "" : "LIMIT ?"}`,
    ...args, ...(limit === null ? [] : [limit]));
}


