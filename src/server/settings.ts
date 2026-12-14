import { z } from "zod";
import { audit, DomainError, membership, requirePermission, type Actor } from "./access.ts";
import type { Store } from "./db.ts";
import { vehicleCategories } from "./validation.ts";

export function enabledVehicleCategories(db: Store, actor: Actor) {
  const disabled = new Set(db.rows<{ category: string }>(
    "SELECT category FROM disabled_vehicle_categories WHERE org_id=?", actor.orgId).map(row => row.category));
  return vehicleCategories.filter(category => !disabled.has(category));
}

export function saveVehicleCategories(db: Store, actor: Actor, value: unknown) {
  const selection = new Set(z.array(z.enum(vehicleCategories)).min(1).max(vehicleCategories.length).parse(value));
  db.transaction(() => {
    actor = membership(db, actor.userId, actor.orgId);
    requirePermission(actor, "settings");
    const previous = enabledVehicleCategories(db, actor);
    db.run("DELETE FROM disabled_vehicle_categories WHERE org_id=?", actor.orgId);
    for (const category of vehicleCategories) {
      if (!selection.has(category)) db.run("INSERT INTO disabled_vehicle_categories(org_id,category) VALUES(?,?)", actor.orgId, category);
    }
    audit(db, actor, "settings.vehicle_categories", actor.orgId, { before: previous, after: [...selection] });
  });
}

export function requireVehicleCategory(db: Store, actor: Actor, category: string) {
  if (db.one("SELECT category FROM disabled_vehicle_categories WHERE org_id=? AND category=?", actor.orgId, category)) {
    throw new DomainError("This vehicle category is disabled in your workspace.");
  }
}
