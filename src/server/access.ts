import { randomUUID } from "node:crypto";
import type { Store } from "./db.ts";

export const roles = {
  owner: ["catalogue", "stock", "cost", "import", "export", "settings", "audit"],
  admin: ["catalogue", "stock", "cost", "import", "export", "settings", "audit"],
  inventory: ["catalogue", "stock", "cost", "import", "export", "audit"],
  warehouse: ["stock"],
  purchase: ["cost", "export"],
  sales: [],
  accountant: ["cost", "export", "audit"],
  viewer: [],
} as const;

export type Role = keyof typeof roles;
export type Permission = (typeof roles)[Role][number];
export type Actor = { orgId: string; userId: string; role: Role; orgName: string; demo: number; timezone: string };
export type Warehouse = { id: string; name: string; code: string };

export class DomainError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

export function membership(db: Store, userId: string, orgId: string): Actor {
  const actor = db.one<Actor>(`
    SELECT m.org_id AS orgId,m.user_id AS userId,m.role,o.name AS orgName,o.demo,o.timezone
    FROM memberships m JOIN organizations o ON o.id=m.org_id
    WHERE m.user_id=? AND m.org_id=? AND m.active=1`, userId, orgId);
  if (!actor) throw new DomainError("You do not have access to this workspace.", 403);
  return actor;
}

export function can(actor: Actor, permission: Permission) {
  return (roles[actor.role] as readonly Permission[]).includes(permission);
}

export function requirePermission(actor: Actor, permission: Permission) {
  if (!can(actor, permission)) throw new DomainError("Your role does not allow this action.", 403);
}

export function warehouses(db: Store, actor: Actor): Warehouse[] {
  if (actor.role !== "warehouse") {
    return db.rows<Warehouse>("SELECT id,name,code FROM warehouses WHERE org_id=? ORDER BY name", actor.orgId);
  }
  return db.rows<Warehouse>(`SELECT w.id,w.name,w.code FROM warehouses w JOIN warehouse_access a
    ON a.org_id=w.org_id AND a.warehouse_id=w.id WHERE w.org_id=? AND a.user_id=? ORDER BY w.name`,
    actor.orgId, actor.userId);
}

export function requireWarehouse(db: Store, actor: Actor, warehouseId: string) {
  const warehouse = warehouses(db, actor).find(candidate => candidate.id === warehouseId);
  if (!warehouse) throw new DomainError("This warehouse is unavailable in your workspace.", 403);
  return warehouse;
}

export function audit(db: Store, actor: Actor, event: string, entityId: string, values: {
  warehouseId?: string; before?: unknown; after?: unknown;
} = {}) {
  db.run(`INSERT INTO audit_log(org_id,id,actor_id,event,entity_id,warehouse_id,before_json,after_json)
    VALUES (?,?,?,?,?,?,?,?)`, actor.orgId, randomUUID(), actor.userId, event, entityId, values.warehouseId ?? null,
    values.before === undefined ? null : JSON.stringify(values.before),
    values.after === undefined ? null : JSON.stringify(values.after));
}

export function createWarehouse(db: Store, actor: Actor, name: string, code: string) {
  requirePermission(actor, "settings");
  return db.transaction(() => {
    requirePermission(membership(db, actor.userId, actor.orgId), "settings");
    if (db.one("SELECT id FROM warehouses WHERE org_id=? AND code=?", actor.orgId, code)) {
      throw new DomainError("This warehouse code is already in use.", 409);
    }
    const id = randomUUID();
    db.run("INSERT INTO warehouses(org_id,id,name,code) VALUES (?,?,?,?)", actor.orgId, id, name, code);
    audit(db, actor, "warehouse.created", id, { warehouseId: id, after: { name, code } });
    return id;
  });
}

