import type { Actor } from "./access.ts";
import { requireWarehouse, warehouses } from "./access.ts";
import type { CatalogueFilter } from "./catalogue.ts";
import type { Store } from "./db.ts";

export type Query = Record<string, string | string[] | undefined>;
export const field = (params: Query, key: string) => typeof params[key] === "string" ? params[key].slice(0, 200) : undefined;
export function catalogueFilter(params: Query): CatalogueFilter {
  return {
    q: field(params, "q"), warehouse: field(params, "warehouse") || undefined,
    category: field(params, "category"), brand: field(params, "brand"), status: field(params, "status"),
    sort: field(params, "sort"), size: Number(field(params, "size")) || undefined, page: Number(field(params, "page")) || undefined,
    archived: field(params, "archived") === "1",
  };
}

export function timeFilter(params: Query) {
  const valid = (value?: string) => value && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) ? value : undefined;
  const from = valid(field(params, "from")), to = valid(field(params, "to"));
  const end = to ? new Date(Date.parse(to) + 86_400_000).toISOString().slice(0, 10) : undefined;
  return { warehouse: field(params, "warehouse") || undefined, from, to: end, inputTo: to };
}

function scopedLocation(db: Store, actor: Actor, warehouse?: string) {
  const locations = warehouse ? [requireWarehouse(db, actor, warehouse)] : warehouses(db, actor);
  return { locations, placeholders: locations.map(() => "?").join(",") || "NULL", args: [actor.orgId, ...locations.map(item => item.id)] };
}

export function stockAlerts(db: Store, actor: Actor, warehouse?: string, limit?: number) {
  const scoped = scopedLocation(db, actor, warehouse);
  return db.rows(`SELECT p.id,p.name,p.sku,p.min_stock,w.name AS warehouse,b.warehouse_id,a.opened_at,
    b.on_hand-b.reserved AS available FROM stock_alerts a JOIN products p ON p.org_id=a.org_id AND p.id=a.product_id
    JOIN warehouses w ON w.org_id=a.org_id AND w.id=a.warehouse_id
    JOIN balances b ON b.org_id=a.org_id AND b.product_id=a.product_id AND b.warehouse_id=a.warehouse_id
    WHERE a.org_id=? AND a.warehouse_id IN (${scoped.placeholders})
    ORDER BY (a.level='out') DESC,a.opened_at DESC,p.name ${limit ? "LIMIT ?" : ""}`, ...scoped.args, ...(limit ? [limit] : []));
}

export function overviewData(db: Store, actor: Actor, filter: ReturnType<typeof timeFilter>) {
  const scoped = scopedLocation(db, actor, filter.warehouse);
  const balances = db.one<{ onHand: number; reserved: number; available: number; carrying: number; products: number }>(`
    SELECT COALESCE(SUM(b.on_hand),0) AS onHand,COALESCE(SUM(b.reserved),0) AS reserved,
    COALESCE(SUM(b.on_hand-b.reserved),0) AS available,COALESCE(SUM(b.carrying_paise),0) AS carrying,
    COUNT(DISTINCT CASE WHEN p.archived=0 THEN b.product_id END) AS products
    FROM balances b JOIN products p ON p.org_id=b.org_id AND p.id=b.product_id
    WHERE b.org_id=? AND b.warehouse_id IN (${scoped.placeholders})`, ...scoped.args)!;
  const products = actor.role === "warehouse" || filter.warehouse ? balances.products :
    db.one<{ total: number }>("SELECT COUNT(*) AS total FROM products WHERE org_id=? AND archived=0", actor.orgId)!.total;
  const counts = db.one<{ low: number; out: number }>(`SELECT COUNT(CASE WHEN level='low' THEN 1 END) AS low,
    COUNT(CASE WHEN level='out' THEN 1 END) AS out FROM stock_alerts WHERE org_id=? AND warehouse_id IN (${scoped.placeholders})`, ...scoped.args)!;
  const activity = db.rows<{ day: string; received: number; dispatched: number }>(`SELECT substr(t.created_at,1,10) AS day,
    SUM(CASE WHEN m.delta>0 THEN m.delta ELSE 0 END) AS received,SUM(CASE WHEN m.delta<0 THEN -m.delta ELSE 0 END) AS dispatched
    FROM movements m JOIN stock_transactions t ON t.org_id=m.org_id AND t.id=m.transaction_id
    WHERE m.org_id=? AND t.warehouse_id IN (${scoped.placeholders}) AND t.created_at>=? AND t.created_at<?
    GROUP BY day ORDER BY day DESC LIMIT 14`, ...scoped.args, filter.from ?? "0000-01-01", filter.to ?? "9999-12-31").reverse();
  return { metrics: { ...balances, products, ...counts }, activity };
}
