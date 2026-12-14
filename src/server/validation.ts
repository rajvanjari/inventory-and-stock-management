import { z } from "zod";

const text = (max: number) => z.string().trim().max(max);
const optional = (max: number) => text(max).default("");
const id = z.uuid();
const quantity = z.number().int().min(0).max(100_000_000);
const money = z.number().int().min(0).max(100_000_000_000);

export const productInput = z.object({
  sku: text(80).min(1).transform(value => value.toUpperCase()),
  name: text(150).min(1), description: optional(4000), oem: optional(100), manufacturer_part: optional(100),
  barcode: optional(100), category_id: id.nullable().default(null), brand_id: id.nullable().default(null),
  cost_paise: money.optional(), price_paise: money.default(0), mrp_paise: money.default(0),
  hsn: optional(12), gst_bps: z.number().int().min(0).max(10000).default(0),
  unit: text(30).min(1).default("piece"), min_stock: quantity.default(0), reorder_qty: quantity.default(0),
  condition: text(60).min(1).default("New"), warranty: optional(400),
  compatibility: z.enum(["universal", "unknown"]).default("unknown"),
});
export type ProductInput = z.input<typeof productInput>;

export const csvTextColumns = ["description", "oem", "manufacturer_part", "barcode", "hsn", "unit", "condition", "warranty"] as const;
export const csvNumberColumns = ["min_stock", "reorder_qty", "price_paise", "mrp_paise", "gst_bps", "cost_paise"] as const;
export const csvOptionalColumns = [...csvTextColumns, ...csvNumberColumns, "category", "brand", "opening_quantity"] as const;

export const vehicleCategories = [
  "Two-wheelers", "Three-wheelers", "Passenger cars", "SUVs", "Commercial vehicles", "Vans", "Trucks",
  "Buses", "Electric vehicles", "Agricultural vehicles", "Tractors", "Special-purpose vehicles", "Universal spare parts",
] as const;

export const fitmentInput = z.object({
  category: z.enum(vehicleCategories), manufacturer: text(80).min(1), model: text(80).min(1),
  variant: optional(80), fuel: optional(50), engine: optional(80), year_from: z.number().int().min(1900).max(2200),
  year_to: z.number().int().min(1900).max(2200), source: text(400).min(3),
}).refine(value => value.year_to >= value.year_from, { message: "End year must be on or after start year.", path: ["year_to"] });

export const stockPurposes = {
  receipt: ["Supplier purchase", "Opening stock", "Other receipt"],
  dispatch: ["Counter sale", "Workshop consumption", "Supplier return", "Other dispatch"],
} as const;

export const stockInput = z.object({
  warehouseId: id, kind: z.enum(["receipt", "dispatch"]), reference: text(120).min(1),
  purpose: text(60).min(1), remarks: optional(1000), key: id,
  lines: z.array(z.object({ productId: id, quantity: quantity.min(1), unitCost: money.optional() })).min(1).max(100),
}).superRefine((value, ctx) => {
  if (!(stockPurposes[value.kind] as readonly string[]).includes(value.purpose)) {
    ctx.addIssue({ code: "custom", path: ["purpose"], message: "Choose a reason for this stock movement." });
  }
  if (new Set(value.lines.map(line => line.productId)).size !== value.lines.length) {
    ctx.addIssue({ code: "custom", path: ["lines"], message: "Use one line per product." });
  }
});

export type StockInput = z.input<typeof stockInput>;

export const credentials = z.object({
  email: z.email().max(254).transform(value => value.toLowerCase()),
  password: z.string().min(12, "Enter at least 12 characters.").max(128),
});

export const registration = credentials.extend({
  name: text(100).min(2), organization: text(120).min(2), warehouse: text(120).min(2),
});

export const warehouseInput = z.object({ name: text(120).min(2), code: text(20).regex(/^[A-Za-z0-9_-]+$/).transform(value => value.toUpperCase()) });
export const classificationInput = z.object({ kind: z.enum(["category", "brand"]), name: text(100).min(2), parentId: id.nullable().default(null) });
