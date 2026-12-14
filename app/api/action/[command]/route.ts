import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { store } from "@/server/db";
import { createWarehouse, DomainError, membership, requirePermission, requireWarehouse } from "@/server/access";
import { limitAttempt, login, register, requestReset, resetPassword, revokeSession, sessionCookie, sessionSeconds, sessionUser, verifyEmail } from "@/server/auth";
import { addFitment, deleteFitment, listProducts, saveClassification, saveProduct, setArchived } from "@/server/catalogue";
import { findJob, previewImport, processImport, queueImport } from "@/server/csv";
import { postStock } from "@/server/inventory";
import { saveVehicleCategories } from "@/server/settings";
import { productInput, stockInput, warehouseInput } from "@/server/validation";

export const runtime = "nodejs";
const uuid = z.uuid();
const tokenValue = z.string().regex(/^[\w-]{43}$/);
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request, context: { params: Promise<{ command: string }> }) {
  try {
    const origin = process.env.PARTFLEET_ORIGIN ?? "http://127.0.0.1:3000";
    if (request.headers.get("origin") !== origin || !request.headers.get("content-type")?.startsWith("application/json")) {
      throw new DomainError("This request must come from the PartFleet workspace.", 403);
    }
    const { command } = await context.params;
    const reader = request.body?.getReader();
    if (!reader) throw new DomainError("Request data is required.");
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      size += part.value.length;
      if (size > (command === "import-preview" ? 9_000_000 : 100_000)) {
        await reader.cancel();
        throw new DomainError("This submission is too large.", 413);
      }
      chunks.push(part.value);
    }
    let input: Record<string, unknown>;
    try { input = z.record(z.string(), z.unknown()).parse(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
    catch { throw new DomainError("This request contains invalid data."); }

    const db = store();
    const jar = await cookies();
    const current = jar.get(sessionCookie)?.value;
    if (command === "register") {
      limitAttempt(db, "registration", "local", 20, 600);
      const { token } = await register(db, input);
      return json({ verification: `/verify-email?token=${token}` }, 201);
    }
    if (command === "verify") {
      verifyEmail(db, tokenValue.parse(input.token));
      return json({ href: "/login" });
    }
    if (command === "forgot") {
      limitAttempt(db, "reset-request", "local", 30, 600);
      const token = requestReset(db, z.email().max(254).parse(input.email).toLowerCase());
      return json({ reset: token ? `/reset-password?token=${token}` : null });
    }
    if (command === "reset") {
      limitAttempt(db, "reset", "local", 30, 600);
      await resetPassword(db, tokenValue.parse(input.token), z.string().min(12).max(128).parse(input.password));
      return json({ href: "/login" });
    }
    if (command === "login") {
      limitAttempt(db, "login", "local", 50, 600);
      const token = await login(db, input);
      revokeSession(db, current);
      const response = json({ href: "/enter" });
      response.cookies.set(sessionCookie, token, {
        httpOnly: true, sameSite: "lax", secure: origin.startsWith("https:"), path: "/", maxAge: sessionSeconds,
      });
      return response;
    }
    if (command === "logout") {
      revokeSession(db, current);
      const response = json({ href: "/login" });
      response.cookies.delete(sessionCookie);
      return response;
    }

    const user = sessionUser(db, current);
    if (!user) throw new DomainError("Sign in to continue.", 401);
    const actor = membership(db, user.id, uuid.parse(input.orgId));
    const base = `/workspace/${actor.orgId}`;
    switch (command) {
      case "product": {
        const id = saveProduct(db, actor, productInput.parse(input.data), uuid.optional().parse(input.id));
        return json({ href: `${base}/products/${id}` });
      }
      case "archive":
        setArchived(db, actor, uuid.parse(input.id), z.boolean().parse(input.archived));
        return json({ message: input.archived ? "Product archived." : "Product restored." });
      case "classification":
        saveClassification(db, actor, input.data, uuid.optional().parse(input.id));
        return json({ message: "Classification saved." });
      case "fitment":
        addFitment(db, actor, uuid.parse(input.productId), input.data);
        return json({ message: "Compatibility record saved." });
      case "remove-fitment":
        deleteFitment(db, actor, uuid.parse(input.productId), uuid.parse(input.id));
        return json({ message: "Compatibility record removed." });
      case "stock-search": {
        requirePermission(actor, "stock");
        const data = z.object({ warehouse: uuid, q: z.string().trim().min(1).max(150), kind: z.enum(["receipt", "dispatch"]) }).parse(input.data);
        requireWarehouse(db, actor, data.warehouse);
        const options = data.kind === "receipt" && actor.role === "warehouse"
          ? db.rows<{ id: string; sku: string; name: string; available: number }>(`SELECT p.id,p.sku,p.name,COALESCE(b.on_hand-b.reserved,0) AS available FROM products p
              LEFT JOIN balances b ON b.org_id=p.org_id AND b.product_id=p.id AND b.warehouse_id=?
              WHERE p.org_id=? AND p.archived=0 AND (instr(upper(p.sku),upper(?))>0 OR instr(lower(p.name),lower(?))>0)
              ORDER BY p.name LIMIT 10`, data.warehouse, actor.orgId, data.q, data.q)
          : listProducts(db, actor, { warehouse: data.warehouse, q: data.q, size: 10 }).items;
        return json({ options: options.map(({ id, sku, name, available }) => ({ id, sku, name, available })) });
      }
      case "stock": {
        const result = postStock(db, actor, stockInput.parse(input.data));
        return json({ href: `${base}/movements?posted=${result.id}` });
      }
      case "vehicle-settings":
        saveVehicleCategories(db, actor, input.categories);
        return json({ message: "Vehicle categories saved." });
      case "warehouse": {
        const data = warehouseInput.parse(input.data);
        createWarehouse(db, actor, data.name, data.code);
        return json({ message: "Warehouse created." });
      }
      case "import-preview": {
        const job = previewImport(db, actor, z.object({
          csv: z.string().max(4_000_000), strategy: z.string(), warehouse: uuid.optional(),
          skuColumn: z.string().max(100).optional(), nameColumn: z.string().max(100).optional(),
          mapping: z.record(z.string().max(30), z.string().max(100)).optional(),
        }).parse(input.data));
        return json({ href: `${base}/import/${job.id}` });
      }
      case "import-post": {
        const id = z.string().regex(/^[a-f0-9]{64}$/).parse(input.id);
        queueImport(db, actor, id);
        const job = findJob(db, actor, id)!;
        if ((JSON.parse(job.input_json) as unknown[]).length <= 1000) processImport(db, { id, orgId: actor.orgId });
        return json({ message: "Import confirmed." });
      }
      default:
        requirePermission(actor, "catalogue");
        throw new DomainError("This action was not found.", 404);
    }
  } catch (error) {
    if (error instanceof DomainError) return json({ error: error.message }, error.status);
    if (error instanceof ZodError) {
      return json({ error: "Check the submitted fields.", fields: error.issues.map(issue => ({
        name: issue.path.at(-1), message: issue.message,
      })) }, 400);
    }
    console.error("PartFleet action failed", error instanceof Error ? error.name : "Unknown error");
    return json({ error: "PartFleet could not complete the request. Try again." }, 500);
  }
}


