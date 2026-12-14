import { cookies } from "next/headers";
import { store } from "@/server/db";
import { audit, can, DomainError, membership, requirePermission } from "@/server/access";
import { sessionCookie, sessionUser } from "@/server/auth";
import { listProducts, movementList } from "@/server/catalogue";
import { catalogueCsv, findJob, importPreview, template, writeCsv } from "@/server/csv";
import { catalogueFilter, stockAlerts, timeFilter } from "@/server/read-models";

export async function GET(request: Request, context: { params: Promise<{ org: string }> }) {
  try {
    if (request.headers.get("sec-fetch-site") === "cross-site") throw new DomainError("Open the download from your workspace.", 403);
    const db = store();
    const user = sessionUser(db, (await cookies()).get(sessionCookie)?.value);
    if (!user) throw new DomainError("Sign in to download files.", 401);
    const { org } = await context.params;
    const actor = membership(db, user.id, org);
    const params = Object.fromEntries(new URL(request.url).searchParams);
    const type = params.type;
    let csv: string;
    if (type === "template" || type === "errors") {
      requirePermission(actor, "import");
      if (type === "template") csv = template;
      else {
        const job = findJob(db, actor, params.id ?? "");
        if (!job) throw new DomainError("Import not found.", 404);
        const preview = job.state === "preview" ? importPreview(db, actor, job, true) : undefined;
        const entries = job.state !== "preview" && job.result_json ? (JSON.parse(job.result_json) as { errors: { row: number; sku: string; message: string }[] }).errors :
          (preview?.rows ?? []).filter(row => row.error).map(row => ({ row: row.row, sku: row.sku, message: row.error }));
        csv = writeCsv([["row", "sku", "error"], ...entries.map(row => [row.row, row.sku, row.message])]);
      }
    } else {
      requirePermission(actor, "export");
      if (type === "products") {
        const result = listProducts(db, actor, catalogueFilter(params), true);
        csv = catalogueCsv(result.items, can(actor, "cost"));
      } else if (type === "alerts") {
        const rows = stockAlerts(db, actor, params.warehouse || undefined);
        csv = writeCsv([["sku", "product", "warehouse", "available", "minimum"],
          ...rows.map(row => [row.sku, row.name, row.warehouse, row.available, row.min_stock])]);
      } else if (type === "movements") {
        const rows = movementList(db, actor, timeFilter(params), null);
        csv = writeCsv([["reference", "type", "warehouse", "sku", "quantity_delta", "balance_after", "posted_at_utc"],
          ...rows.map(row => [row.reference, row.kind, row.warehouse, row.sku, row.delta, row.after_qty, row.created_at])]);
      } else throw new DomainError("This export type is unavailable.", 404);
    }

    audit(db, actor, `export.${type}`, type);
    return new Response(csv, { headers: {
      "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="partfleet-${type}.csv"`,
      "Cache-Control": "private, no-store",
    } });
  } catch (error) {
    if (error instanceof DomainError) return Response.json({ error: error.message }, { status: error.status });
    return Response.json({ error: "PartFleet could not prepare the export." }, { status: 500 });
  }
}
