import { createHash } from "node:crypto";
import type { Store } from "./db.ts";
import { audit, can, DomainError, membership, requirePermission, requireWarehouse, type Actor } from "./access.ts";
import { saveClassificationInTransaction, saveProductInTransaction } from "./catalogue.ts";
import { postStockInTransaction } from "./inventory.ts";
import { csvNumberColumns as numericColumns, csvOptionalColumns, csvTextColumns as textColumns, productInput, type ProductInput } from "./validation.ts";
import type { Product } from "./catalogue.ts";

const metadataColumns = [...textColumns, ...numericColumns] as const;
const productColumns = ["sku", "name", ...metadataColumns, "category", "brand"] as const;
export const template = [...productColumns, "opening_quantity"].join(",") + "\r\n";

export function catalogueCsv(products: Product[], showCost: boolean) {
  const columns = productColumns.filter(column => column !== "cost_paise" || showCost);
  return writeCsv([[...columns, "compatibility", "archived", "on_hand", "reserved", "available", "created_at", "updated_at"],
    ...products.map(product => [...columns.map(column => product[column]), product.compatibility, product.archived,
      product.on_hand, product.reserved, product.available, product.created_at, product.updated_at])]);
}

const rowLimit = 10_000;

export function parseCsv(input: string) {
  const source = input.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false, closed = false;
  const endField = () => { row.push(field); field = ""; closed = false; };
  const endRow = () => {
    endField();
    if (row.some(value => value.trim())) rows.push(row);
    row = [];
    if (rows.length > rowLimit + 1) throw new DomainError("Upload at most 10,000 data rows per file.");
  };

  for (let index = 0; index < source.length; index++) {
    const character = source[index];
    if (quoted) {
      if (character === '"' && source[index + 1] === '"') { field += '"'; index++; }
      else if (character === '"') { quoted = false; closed = true; }
      else field += character;
      continue;
    }
    if (character === ",") endField();
    else if (character === "\n" || character === "\r") {
      if (character === "\r" && source[index + 1] === "\n") index++;
      endRow();
    } else if (character === '"' && !field && !closed) quoted = true;
    else if (character === '"' || closed) throw new DomainError(`Invalid quoting near data record ${rows.length}.`);
    else field += character;
  }
  if (quoted) throw new DomainError("The CSV ends inside a quoted value.");
  if (field || row.length || closed) endRow();
  return rows;
}

export function writeCsv(rows: readonly (readonly unknown[])[]) {
  return rows.map(row => row.map(value => {
    const text = String(value ?? "");
    const safe = typeof value === "string" && /^(?:[\s\u0000-\u001f\u007f]*[=+\-@????]|[\t\r\n])/.test(text) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
  }).join(",")).join("\r\n") + "\r\n";
}

const strategies = ["create", "skip", "update"] as const;
type Strategy = typeof strategies[number];
type ImportItem = { row: number; sku: string; product?: ProductInput; opening?: number; error?: string; note?: string; mapped?: string[]; category?: string; brand?: string };
export type ImportResult = { processed?: number; total?: number; created: number; updated: number; skipped: number; failed: number; errors: { row: number; sku: string; message: string }[] };
type Job = { id: string; org_id: string; actor_id: string; warehouse_id: string | null; state: "preview" | "queued" | "complete"; input_json: string; strategy: Strategy; result_json: string | null; created_at: string };

export function previewImport(db: Store, actor: Actor, raw: { csv: string; warehouse?: string; strategy: string; skuColumn?: string; nameColumn?: string; mapping?: Record<string, string> }) {
  requirePermission(actor, "import");
  if (!(strategies as readonly string[]).includes(raw.strategy)) throw new DomainError("Choose an import strategy.");
  if (raw.warehouse) requireWarehouse(db, actor, raw.warehouse);
  if (Buffer.byteLength(raw.csv) > 4_000_000) throw new DomainError("CSV uploads are limited to 4 MB.");
  const [header, ...rows] = parseCsv(raw.csv);
  if (!header || !rows.length) throw new DomainError("Include a header and at least one product.");
  const names = header.map(value => value.trim().toLowerCase());
  if (new Set(names).size !== names.length) throw new DomainError("CSV column names must be unique.");
  const skuColumn = raw.skuColumn?.trim().toLowerCase() || "sku";
  const nameColumn = raw.nameColumn?.trim().toLowerCase() || "name";
  if (skuColumn === nameColumn || !names.includes(skuColumn) || !names.includes(nameColumn)) {
    throw new DomainError("Map separate CSV columns to SKU and Product name.");
  }
  const columns = new Map<string, number>([["sku", names.indexOf(skuColumn)], ["name", names.indexOf(nameColumn)]]);
  for (const field of csvOptionalColumns) {
    const override = raw.mapping?.[field]?.trim().toLowerCase();
    const position = names.indexOf(override || field);
    if (override && position < 0) throw new DomainError(`The mapped column for ${field} was not found.`);
    if (position >= 0) columns.set(field, position);
  }
  if (new Set(columns.values()).size !== columns.size) throw new DomainError("Map each CSV column to just one product field.");
  const identifier = createHash("sha256").update(JSON.stringify([actor.userId, raw.strategy, raw.warehouse, skuColumn, nameColumn, raw.csv, raw.mapping ? [...columns] : undefined])).digest("hex");
  return db.transaction(() => {
    actor = membership(db, actor.userId, actor.orgId);
    requirePermission(actor, "import");
    if (raw.warehouse) requireWarehouse(db, actor, raw.warehouse);
    const previous = findJob(db, actor, identifier);
    if (previous) return previous;
    const seen = new Set<string>();
    const prepared: ImportItem[] = rows.map((row, index) => {
      const field = (name: string) => row[columns.get(name) ?? -1]?.trim() ?? "";
      const line = index + 2;
      const sku = field("sku").toUpperCase();
      const invalid = (error: string) => ({ row: line, sku, error });
      if (row.length !== names.length) return invalid("Column count does not match the header.");
      if (seen.has(sku)) return invalid("Duplicate SKU in this file.");
      if (sku) seen.add(sku);
      const integers: Record<string, number> = {};
      for (const key of [...numericColumns, "opening_quantity"]) {
        const value = field(key);
        if (!value) continue;
        if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
          return invalid(`${key} must be a nonnegative whole number.`);
        }
        integers[key] = Number(value);
      }
      const opening = integers.opening_quantity ?? 0;
      if (opening > 100_000_000) return invalid("Opening stock cannot exceed 100,000,000 units.");
      if (opening && !raw.warehouse) return invalid("Choose a warehouse for opening stock.");
      if (integers.cost_paise !== undefined && !can(actor, "cost")) return invalid("Your role cannot import purchase costs.");
      const category = field("category");
      const brand = field("brand");
      if ([category, brand].some(value => value && (value.length < 2 || value.length > 100))) {
        return invalid("Category and brand names must be 2 to 100 characters.");
      }
      const optionalText = Object.fromEntries(textColumns.flatMap(key => columns.has(key) && (field(key) || !["unit", "condition"].includes(key)) ? [[key, field(key)]] : []));
      const parsed = productInput.safeParse({ sku, name: field("name"), ...optionalText, ...integers });
      if (!parsed.success) return invalid(parsed.error.issues.map(issue => `${issue.path.join(".")} ${issue.message}`).join(". "));
      const mapped = [...columns.keys()].filter(key => ![...numericColumns, "unit", "condition"].some(optional => optional === key) || Boolean(field(key)));
      return { row: line, sku, product: parsed.data, opening, mapped, category, brand };
    });
    db.run(`INSERT INTO import_jobs(org_id,id,actor_id,strategy,warehouse_id,state,input_json)
      VALUES(?,?,?,?,?,'preview',?)`, actor.orgId, identifier, actor.userId, raw.strategy, raw.warehouse ?? null, JSON.stringify(prepared));
    return findJob(db, actor, identifier)!;
  });
}

export function findJob(db: Store, actor: Actor, id: string) {
  requirePermission(actor, "import");
  const job = db.one<Job>("SELECT * FROM import_jobs WHERE org_id=? AND id=? AND actor_id=?", actor.orgId, id, actor.userId);
  if (job?.warehouse_id) requireWarehouse(db, actor, job.warehouse_id);
  return job;
}

export function importPreview(db: Store, actor: Actor, job: Job, all = false) {
  const prepared = JSON.parse(job.input_json) as ImportItem[];
  const rows = prepared.map(item => {
    if (!item.error && item.sku) {
      const existing = db.one<{ archived: number }>("SELECT archived FROM products WHERE org_id=? AND sku=?", actor.orgId, item.sku);
      if (existing) {
        if (job.strategy === "skip") return { ...item, note: "Existing SKU will be skipped." };
        if (job.strategy === "create" || item.opening || existing.archived) {
          return { ...item, error: "Existing SKU cannot be imported with these settings." };
        }
        return { ...item, note: "Existing product metadata will be updated." };
      }
    }
    return item;
  });
  return { rows: all ? rows : [...rows.filter(item => item.error), ...rows.filter(item => !item.error)].slice(0, 25), total: rows.length, errors: rows.filter(item => item.error).length };
}

export function queueImport(db: Store, actor: Actor, id: string) {
  db.transaction(() => {
    actor = membership(db, actor.userId, actor.orgId);
    const job = findJob(db, actor, id);
    if (!job) throw new DomainError("This import was not found.", 404);
    if (job.state === "preview") db.run("UPDATE import_jobs SET state='queued' WHERE org_id=? AND id=?", actor.orgId, id);
  });
}

function deterministicUuid(job: string, row: number) {
  const hex = createHash("sha256").update(`${job}/${row}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function processImport(db: Store, scope?: { orgId: string; id: string }, batchSize = Number.POSITIVE_INFINITY) {
  return db.transaction(() => {
    const job = scope
      ? db.one<Job>("SELECT * FROM import_jobs WHERE org_id=? AND id=? AND state='queued'", scope.orgId, scope.id)
      : db.one<Job>("SELECT * FROM import_jobs WHERE state='queued' ORDER BY created_at,id LIMIT 1");
    if (!job) return;
    const rows = JSON.parse(job.input_json) as ImportItem[];
    const result: ImportResult = job.result_json ? JSON.parse(job.result_json) : { created: 0, updated: 0, skipped: 0, failed: 0, errors: [] };
    const start = result.processed ?? 0;
    result.total = rows.length;
    let actor: Actor;
    try {
      actor = membership(db, job.actor_id, job.org_id);
      requirePermission(actor, "import");
      if (job.warehouse_id) requireWarehouse(db, actor, job.warehouse_id);
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      result.failed += rows.length - start;
      result.processed = rows.length;
      result.errors.push({ row: 0, sku: "", message: error.message });
      db.run("UPDATE import_jobs SET state='complete',result_json=? WHERE org_id=? AND id=?", JSON.stringify(result), job.org_id, job.id);
      return result;
    }
    const end = Math.min(start + batchSize, rows.length);
    for (const item of rows.slice(start, end)) {
      db.db.exec("SAVEPOINT csv_row");
      try {
        if (item.error || !item.product) throw new DomainError(item.error ?? "Invalid product.");
        const existing = db.one<Product>("SELECT * FROM products WHERE org_id=? AND sku=?", job.org_id, item.sku);
        if (existing && job.strategy === "skip") result.skipped++;
        else if (existing && (job.strategy === "create" || item.opening || existing.archived)) {
          throw new DomainError("Existing SKU. Opening stock can only be posted for new products.");
        } else {
          const changes = Object.fromEntries(metadataColumns.filter(field => item.mapped?.includes(field)).map(field => [field, item.product![field]]));
          const product: ProductInput = existing ? {
            ...existing, ...changes, name: item.product.name,
            compatibility: existing.compatibility === "universal" ? "universal" : "unknown",
          } : { ...item.product };
          if (!can(actor, "cost")) delete product.cost_paise;
          for (const kind of ["category", "brand"] as const) {
            const name = item[kind];
            if (name === undefined || !item.mapped?.includes(kind)) continue;
            const matched = name && db.one<{ id: string }>("SELECT id FROM classifications WHERE org_id=? AND kind=? AND name=?", actor.orgId, kind, name);
            product[`${kind}_id`] = name ? (matched ? matched.id : saveClassificationInTransaction(db, actor, { kind, name })) : null;
          }
          const id = saveProductInTransaction(db, actor, product, existing?.id);
          if (item.opening) postStockInTransaction(db, actor, {
            warehouseId: job.warehouse_id!, key: deterministicUuid(job.id, item.row), kind: "receipt",
            purpose: "Opening stock", reference: `CSV ${job.id.slice(0, 8)} / ${item.row}`, lines: [{ productId: id, quantity: item.opening }],
          });
          if (existing) result.updated++;
          else result.created++;
        }
        db.db.exec("RELEASE csv_row");
      } catch (error) {
        db.db.exec("ROLLBACK TO csv_row; RELEASE csv_row");
        if (!(error instanceof DomainError)) throw error;
        result.failed++;
        result.errors.push({ row: item.row, sku: item.sku, message: error.message });
      }
    }
    result.processed = end;
    const complete = end === rows.length;
    db.run("UPDATE import_jobs SET state=?,result_json=? WHERE org_id=? AND id=?", complete ? "complete" : "queued", JSON.stringify(result), job.org_id, job.id);
    if (complete) audit(db, actor, "import.completed", job.id, { warehouseId: job.warehouse_id ?? undefined, after: { created: result.created, updated: result.updated, skipped: result.skipped, failed: result.failed } });
    return result;
  });
}





