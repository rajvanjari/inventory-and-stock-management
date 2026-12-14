import { randomBytes, randomUUID } from "node:crypto";
import { store } from "../src/server/db.ts";
import { hashPassword, register, verifyEmail } from "../src/server/auth.ts";
import { createWarehouse, membership } from "../src/server/access.ts";
import { saveClassification, saveProduct } from "../src/server/catalogue.ts";
import { postStock } from "../src/server/inventory.ts";

const db = store();
const email = process.env.PARTFLEET_DEMO_EMAIL ?? "owner@demo.partfleet.invalid";
if (!email.endsWith(".invalid")) throw new Error("Use a reserved .invalid email address for demo accounts.");
if (db.one("SELECT id FROM users WHERE email=?", email)) {
  console.log("The demo account already exists. Use the password recorded when it was seeded.");
  process.exit(0);
}
const password = process.env.PARTFLEET_DEMO_PASSWORD ?? randomBytes(21).toString("base64url");
const created = await register(db, { name: "Aditi Rao", email, password, organization: "Aster Motor Parts", warehouse: "Pune Main Warehouse" });
verifyEmail(db, created.token);
const owner = db.one<{ user_id: string; org_id: string }>(
  "SELECT m.user_id,m.org_id FROM memberships m JOIN users u ON m.user_id=u.id WHERE u.email=?", email)!;
const actor = membership(db, owner.user_id, owner.org_id);
db.run("UPDATE organizations SET demo=1 WHERE id=?", actor.orgId);
const primary = db.one<{ id: string }>("SELECT id FROM warehouses WHERE org_id=?", actor.orgId)!.id;
const branch = createWarehouse(db, actor, "Nashik Branch", "NSK");
const brakes = saveClassification(db, actor, { name: "Braking", kind: "category" });
const filters = saveClassification(db, actor, { name: "Filtration", kind: "category" });
const electrical = saveClassification(db, actor, { name: "Electrical", kind: "category" });
const workshop = saveClassification(db, actor, { name: "Workshop", kind: "category" });
const aster = saveClassification(db, actor, { name: "Horizon Components", kind: "brand" });
const apex = saveClassification(db, actor, { name: "Fieldline Parts", kind: "brand" });

const examples = [
  { sku: "BRK-0146", name: "Front brake pad set", category_id: brakes, brand_id: aster, cost_paise: 89500, price_paise: 129000, min_stock: 15, quantity: 120, scattered: 36 },
  { sku: "FLT-0208", name: "Spin-on oil filter", category_id: filters, brand_id: apex, cost_paise: 18900, price_paise: 32000, min_stock: 20, quantity: 42, scattered: 28 },
  { sku: "ELC-1104", name: "Ignition coil assembly", category_id: electrical, brand_id: aster, cost_paise: 69000, price_paise: 112000, min_stock: 8, quantity: 4, scattered: 6 },
  { sku: "BRK-0302", name: "Brake wear sensor", category_id: brakes, brand_id: apex, cost_paise: 16500, price_paise: 28500, min_stock: 6, quantity: 12, scattered: 12 },
  { sku: "FLT-0312", name: "Diesel fuel filter element", category_id: filters, brand_id: apex, cost_paise: 37000, price_paise: 62500, min_stock: 10, quantity: 34, scattered: 18 },
  { sku: "ELC-0850", name: "Blade fuse assortment", category_id: electrical, brand_id: aster, cost_paise: 9500, price_paise: 17500, min_stock: 25, quantity: 18, scattered: 40 },
  { sku: "WSH-0110", name: "Magnetic parts tray", category_id: workshop, brand_id: apex, cost_paise: 8200, price_paise: 14500, min_stock: 8, quantity: 35, scattered: 9, compatibility: "universal" as const },
  { sku: "WSH-0112", name: "Hose clamp assortment", category_id: workshop, brand_id: aster, cost_paise: 23700, price_paise: 44500, min_stock: 8, quantity: 21, scattered: 8 },
];
const items = examples.map(item => ({ ...item, id: saveProduct(db, actor, item) }));
postStock(db, actor, { warehouseId: primary, kind: "receipt", purpose: "Opening stock", reference: "DEMO-REC-1042", key: randomUUID(),
  lines: items.map(item => ({ productId: item.id, quantity: item.quantity })) });
postStock(db, actor, { warehouseId: branch, kind: "receipt", purpose: "Opening stock", reference: "DEMO-REC-1043", key: randomUUID(),
  lines: items.map(item => ({ productId: item.id, quantity: item.scattered })) });
postStock(db, actor, { warehouseId: primary, kind: "dispatch", purpose: "Counter sale", reference: "DEMO-DSP-2072", key: randomUUID(),
  lines: [{ productId: items[0].id, quantity: 14 }, { productId: items[3].id, quantity: 12 }, { productId: items[4].id, quantity: 5 }] });
postStock(db, actor, { warehouseId: branch, kind: "dispatch", purpose: "Workshop consumption", reference: "DEMO-DSP-2073", key: randomUUID(),
  lines: [{ productId: items[1].id, quantity: 13 }, { productId: items[5].id, quantity: 8 }] });
console.log(`Demo workspace created. Sign in with ${email}\nPassword: ${password}`);

if (process.env.PARTFLEET_SEED_ROLES === "1") {
  for (const [role, name] of [["warehouse", "Ravi Shah"], ["viewer", "Meera Patel"]] as const) {
    const userId = randomUUID();
    const roleEmail = `${role}+${email}`;
    const rolePassword = randomBytes(21).toString("base64url");
    const passwordHash = await hashPassword(rolePassword);
    db.transaction(() => {
      db.run("INSERT INTO users(id,email,name,password_hash,verified_at) VALUES(?,?,?,?,CURRENT_TIMESTAMP)",
        userId, roleEmail, name, passwordHash);
      db.run("INSERT INTO memberships(org_id,user_id,role) VALUES(?,?,?)", actor.orgId, userId, role);
      if (role === "warehouse") db.run("INSERT INTO warehouse_access VALUES(?,?,?)", actor.orgId, userId, primary);
    });
    console.log(`Demo ${role} account. Sign in with ${roleEmail}\nPassword: ${rolePassword}`);
  }
}
