import { createHash, randomUUID } from "node:crypto";
import type { Store } from "./db.ts";
import { audit, can, DomainError, membership, requirePermission, requireWarehouse, type Actor } from "./access.ts";
import { stockInput, type StockInput } from "./validation.ts";

const stockLimit = 1_000_000_000;

export function refreshAlert(db: Store, orgId: string, warehouseId: string, productId: string) {
  const item = db.one<{ available: number; min_stock: number; archived: number }>(`
    SELECT b.on_hand-b.reserved AS available,p.min_stock,p.archived
    FROM balances b JOIN products p ON p.org_id=b.org_id AND p.id=b.product_id
    WHERE b.org_id=? AND b.warehouse_id=? AND b.product_id=?`, orgId, warehouseId, productId);
  if (!item || item.archived || (item.available > 0 && item.available > item.min_stock)) {
    db.run("DELETE FROM stock_alerts WHERE org_id=? AND warehouse_id=? AND product_id=?", orgId, warehouseId, productId);
    return;
  }
  db.run(`INSERT INTO stock_alerts(org_id,warehouse_id,product_id,level) VALUES(?,?,?,?)
    ON CONFLICT(org_id,warehouse_id,product_id) DO UPDATE SET level=excluded.level
    WHERE level<>excluded.level`, orgId, warehouseId, productId, item.available === 0 ? "out" : "low");
}

export function postStock(db: Store, actor: Actor, input: StockInput) {
  return db.transaction(() => postStockInTransaction(db, actor, input));
}

/** Called only inside a write transaction opened by a workflow. */
export function postStockInTransaction(db: Store, actor: Actor, raw: StockInput) {
  actor = membership(db, actor.userId, actor.orgId);
  requirePermission(actor, "stock");
  const input = stockInput.parse(raw);
  requireWarehouse(db, actor, input.warehouseId);
  if (input.lines.some(line => line.unitCost !== undefined) && (input.kind !== "receipt" || !can(actor, "cost"))) {
    throw new DomainError("Your role cannot set the cost of these stock movements.", 403);
  }

  const signature = createHash("sha256").update(JSON.stringify({ userId: actor.userId, ...input })).digest("hex");
  const previous = db.one<{ id: string; request_hash: string }>(
    "SELECT id,request_hash FROM stock_transactions WHERE org_id=? AND idempotency_key=?", actor.orgId, input.key);
  if (previous) {
    if (previous.request_hash !== signature) throw new DomainError("This submission key was used for different stock details.", 409);
    return { id: previous.id, replayed: true };
  }

  const id = randomUUID();
  db.run(`INSERT INTO stock_transactions(org_id,id,warehouse_id,actor_id,kind,reference,purpose,remarks,idempotency_key,request_hash)
    VALUES(?,?,?,?,?,?,?,?,?,?)`, actor.orgId, id, input.warehouseId, actor.userId, input.kind,
    input.reference, input.purpose, input.remarks, input.key, signature);

  for (const line of input.lines) {
    const product = db.one<{ sku: string; cost_paise: number }>(
      "SELECT sku,cost_paise FROM products WHERE org_id=? AND id=? AND archived=0", actor.orgId, line.productId);
    if (!product) throw new DomainError("A product on this transaction is unavailable.", 404);
    const previousBalance = db.one<{ on_hand: number; reserved: number; carrying_paise: number }>(
      "SELECT on_hand,reserved,carrying_paise FROM balances WHERE org_id=? AND warehouse_id=? AND product_id=?",
      actor.orgId, input.warehouseId, line.productId) ?? { on_hand: 0, reserved: 0, carrying_paise: 0 };
    const before = previousBalance.on_hand;
    const delta = input.kind === "receipt" ? line.quantity : -line.quantity;
    const after = before + delta;
    if (after < previousBalance.reserved) {
      throw new DomainError(`${product.sku} has ${before - previousBalance.reserved} available. Enter a lower dispatch quantity.`, 409);
    }
    if (after > stockLimit) throw new DomainError(`${product.sku} exceeds the warehouse quantity limit.`);
    const quantity = BigInt(line.quantity);
    const openingValue = BigInt(previousBalance.carrying_paise);
    const movementCost = input.kind === "receipt"
      ? quantity * BigInt(line.unitCost ?? product.cost_paise)
      : (openingValue * quantity + BigInt(before) / 2n) / BigInt(before);
    const closingValue = input.kind === "receipt" ? openingValue + movementCost : openingValue - movementCost;
    if (closingValue > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new DomainError(`${product.sku} exceeds the warehouse stock value limit.`);
    }
    db.run(`INSERT INTO balances(org_id,warehouse_id,product_id,on_hand,carrying_paise) VALUES(?,?,?,?,?)
      ON CONFLICT(org_id,warehouse_id,product_id) DO UPDATE SET on_hand=excluded.on_hand,carrying_paise=excluded.carrying_paise`,
      actor.orgId, input.warehouseId, line.productId, after, Number(closingValue));
    db.run(`INSERT INTO movements(org_id,transaction_id,product_id,delta,before_qty,after_qty,cost_paise)
      VALUES(?,?,?,?,?,?,?)`, actor.orgId, id, line.productId, delta, before, after, Number(movementCost));
    refreshAlert(db, actor.orgId, input.warehouseId, line.productId);
  }
  audit(db, actor, `stock.${input.kind}`, id, { warehouseId: input.warehouseId, after: { reference: input.reference, purpose: input.purpose, lines: input.lines.length } });
  return { id, replayed: false };
}
