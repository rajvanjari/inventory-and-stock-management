"use client";

import { Plus, Search, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Warehouse } from "@/server/access";
import type { Product } from "@/server/catalogue";
import { csvOptionalColumns, stockPurposes, vehicleCategories } from "@/server/validation";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "./confirm-dialog";
import { ActionForm, Field, numberField, stringField } from "./forms";

function useUnsavedChanges(dirty: boolean) {
  const router = useRouter();
  const [destination, setDestination] = useState<string>();
  const skipUnload = useRef(false);
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { if (!skipUnload.current) event.preventDefault(); };
    const followLink = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.target || link.hasAttribute("download") || link.getAttribute("href")?.startsWith("#")) return;
      event.preventDefault();
      event.stopPropagation();
      setDestination(link.href);
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", followLink, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", followLink, true);
    };
  }, [dirty]);
  return destination && <ConfirmDialog title="Leave this page?" detail="Your unsaved changes will be lost." label="Discard changes"
    onCancel={() => setDestination(undefined)} onConfirm={() => {
      const url = new URL(destination);
      setDestination(undefined);
      if (url.origin === window.location.origin) router.push(url.pathname + url.search + url.hash);
      else { skipUnload.current = true; window.location.assign(destination); }
    }} />;
}

type Classification = { id: string; name: string; kind: "brand" | "category"; parent_id: string | null };

function Select({ label, name, children, defaultValue, value, disabled, required, onChange }: {
  label: string; name: string; children: ReactNode; defaultValue?: string; value?: string; disabled?: boolean; required?: boolean; onChange?: (value: string) => void;
}) {
  return <label className="field"><span>{label}</span><select name={name} defaultValue={defaultValue} value={value} disabled={disabled} required={required} onChange={event => onChange?.(event.target.value)}>{children}</select></label>;
}

function paise(form: FormData, field: string) {
  const [whole, fraction = ""] = stringField(form, field).split(".");
  return Number(whole || 0) * 100 + Number(fraction.padEnd(2, "0"));
}

export function ProductForm({ orgId, product, classifications, showCost }: { orgId: string; product?: Product; classifications: Classification[]; showCost: boolean }) {
  const [dirty, setDirty] = useState(false);
  const discard = useUnsavedChanges(dirty);
  const price = (value?: number) => typeof value === "number" ? (value / 100).toFixed(2) : "";
  return <div className="surface form-surface" onChange={() => setDirty(true)}>{discard}<ActionForm command="product" className="stack" label={product ? "Save changes" : "Add product"}
    onSuccess={() => setDirty(false)} collect={form => ({
      orgId, id: product?.id, data: {
        ...Object.fromEntries(form), category_id: stringField(form, "category_id") || null, brand_id: stringField(form, "brand_id") || null,
        cost_paise: showCost ? paise(form, "cost_paise") : undefined,
        price_paise: paise(form, "price_paise"), mrp_paise: paise(form, "mrp_paise"),
        gst_bps: paise(form, "gst_bps"), min_stock: numberField(form, "min_stock"), reorder_qty: numberField(form, "reorder_qty"),
        compatibility: product?.compatibility === "confirmed" ? "unknown" : stringField(form, "compatibility"),
      },
    })}>
    <section className="form-section"><h2>Identification</h2><div className="form-grid">
      <Field label="Product name" name="name" required defaultValue={product?.name} maxLength={150} />
      <Field label="SKU" name="sku" required defaultValue={product?.sku} maxLength={80} />
      <Field label="OEM part number" name="oem" defaultValue={product?.oem} maxLength={100} />
      <Field label="Manufacturer part number" name="manufacturer_part" defaultValue={product?.manufacturer_part} maxLength={100} />
      <Field label="Barcode" name="barcode" defaultValue={product?.barcode} maxLength={100} />
      <Select label="Category" name="category_id" defaultValue={product?.category_id ?? ""}><option value="">Uncategorised</option>
        {classifications.filter(item => item.kind === "category").map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select>
      <Select label="Brand" name="brand_id" defaultValue={product?.brand_id ?? ""}><option value="">No brand</option>
        {classifications.filter(item => item.kind === "brand").map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select>
      <Select label="Vehicle compatibility" name="compatibility" defaultValue={product?.compatibility ?? "unknown"}>
        {product?.compatibility === "confirmed" ? <option value="confirmed">Confirmed by vehicle records</option> : <><option value="unknown">Unknown</option><option value="universal">Universal</option></>}
      </Select>
      <label className="field wide">Description<textarea name="description" maxLength={4000} defaultValue={product?.description} rows={3} /></label>
    </div></section>
    <section className="form-section"><h2>Pricing and tax</h2><div className="form-grid">
      {showCost && <Field label="Purchase cost (₹)" name="cost_paise" type="number" min={0} step="0.01" defaultValue={price(product?.cost_paise)} />}
      <Field label="Selling price (₹)" name="price_paise" type="number" min={0} step="0.01" defaultValue={price(product?.price_paise)} />
      <Field label="MRP (₹)" name="mrp_paise" type="number" min={0} step="0.01" defaultValue={price(product?.mrp_paise)} />
      <Field label="HSN code" name="hsn" maxLength={12} defaultValue={product?.hsn} />
      <Field label="GST rate (%)" name="gst_bps" type="number" min={0} max={100} step="0.01" defaultValue={price(product?.gst_bps)} />
    </div></section>
    <section className="form-section"><h2>Stock preferences</h2><div className="form-grid">
      <Field label="Unit of measurement" name="unit" required maxLength={30} defaultValue={product?.unit ?? "piece"} />
      <Field label="Minimum stock" name="min_stock" type="number" min={0} defaultValue={product?.min_stock ?? 0} />
      <Field label="Reorder quantity" name="reorder_qty" type="number" min={0} defaultValue={product?.reorder_qty ?? 0} />
      <Field label="Product condition" name="condition" required maxLength={60} defaultValue={product?.condition ?? "New"} />
      <Field label="Warranty information" name="warranty" maxLength={400} defaultValue={product?.warranty} />
    </div></section>
  </ActionForm></div>;
}

type Item = { id: string; name: string; sku: string; available: number };
type Line = { key: string; product?: Item; quantity: number };

export function StockForm({ orgId, kind, warehouses }: { orgId: string; kind: "receipt" | "dispatch"; warehouses: Warehouse[] }) {
  const [warehouse, setWarehouse] = useState(warehouses[0]?.id ?? "");
  const [lines, setLines] = useState<Line[]>([{ key: "first", quantity: 1 }]);
  const [key, setKey] = useState("");
  const [dirty, setDirty] = useState(false);
  useEffect(() => { setKey(crypto.randomUUID()); }, []);
  const discard = useUnsavedChanges(dirty);

  function update(line: Line) {
    setLines(current => current.map(item => item.key === line.key ? line : item));
    setDirty(true);
  }

  return <div className="surface form-surface" onChange={() => setDirty(true)}>{discard}<ActionForm command="stock" className="stack"
    disabled={!key || !warehouse || lines.some(line => !line.product || line.quantity < 1 || kind === "dispatch" && line.quantity > line.product.available)}
    confirm={kind === "dispatch" ? "Confirm this dispatch and deduct the quantities from stock?" : undefined}
    onSuccess={() => setDirty(false)}
    label={kind === "receipt" ? "Post receipt" : "Post dispatch"} collect={form => ({ orgId, data: {
      kind, key, warehouseId: stringField(form, "warehouse"), reference: stringField(form, "reference"), purpose: stringField(form, "purpose"), remarks: stringField(form, "remarks"),
      lines: lines.map(line => ({ productId: line.product?.id, quantity: line.quantity })),
    } })}>
    <section className="form-section"><h2>Movement details</h2><div className="form-grid">
      <Select label="Warehouse" name="warehouse" value={warehouse} disabled={!key} required onChange={value => {
        setWarehouse(value); setLines([{ key: crypto.randomUUID(), quantity: 1 }]);
      }}>{warehouses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select>
      <Select label="Reason" name="purpose">{stockPurposes[kind].map(reason => <option key={reason}>{reason}</option>)}</Select>
      <Field label="Reference" name="reference" required maxLength={120} />
      <Field label="Remarks" name="remarks" maxLength={1000} />
    </div></section>
    <section className="form-section"><h2>Products and quantities</h2>
      <div className="stock-lines">{lines.map((line, index) => <div className="stock-line" key={line.key}>
        <PartSearch orgId={orgId} warehouse={warehouse} kind={kind} index={index} selected={line.product} excluded={lines.filter(item => item.key !== line.key).map(item => item.product?.id)}
          pick={product => update({ ...line, product })} />
        <label className="field"><span>Quantity <span className="sr-only">for line {index + 1}</span></span>
          <input type="number" min={1} max={100000000} step={1} required value={line.quantity || ""} onChange={event => update({ ...line, quantity: Number(event.target.value) })} /></label>
        <button type="button" className="icon-button" aria-label={`Remove line ${index + 1}`} disabled={lines.length === 1} onClick={() => setLines(current => current.filter(item => item.key !== line.key))}><Trash2 size={18} /></button>
        {line.product && <small className={kind === "dispatch" && line.quantity > line.product.available ? "danger-text" : "muted"}>
          {line.product.available.toLocaleString("en-IN")} available{kind === "dispatch" && line.quantity <= line.product.available ? ` · ${(line.product.available - line.quantity).toLocaleString("en-IN")} expected after dispatch` : kind === "dispatch" ? " · Enter a quantity within the warehouse balance." : ""}
        </small>}
      </div>)}</div>
      <button type="button" className="button secondary" disabled={lines.length >= 100} onClick={() => setLines(current => [...current, { key: crypto.randomUUID(), quantity: 1 }])}><Plus size={16} /> Add product line</button>
    </section>
  </ActionForm></div>;
}

function PartSearch({ orgId, warehouse, kind, selected, pick, excluded, index }: {
  orgId: string; warehouse: string; kind: "receipt" | "dispatch"; selected?: Item; pick: (item?: Item) => void; excluded: (string | undefined)[]; index: number;
}) {
  const [q, setQuery] = useState("");
  const [result, setResult] = useState<{ options?: Item[]; error?: string }>({});
  const [active, setActive] = useState(false);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (!active || !warehouse || !q.trim()) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setPending(true);
      try {
        const response = await fetch("/api/action/stock-search", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orgId, data: { warehouse, kind, q } }), signal: controller.signal });
        const payload = await response.json();
        if (!controller.signal.aborted) setResult(payload);
      } catch {
        if (!controller.signal.aborted) setResult({ error: "Search could not be completed." });
      } finally {
        if (!controller.signal.aborted) setPending(false);
      }
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [active, q, warehouse, orgId, kind]);
  const options = result.options?.filter(item => !excluded.includes(item.id));
  return <div className="part-search" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setActive(false); }} onKeyDown={event => { if (event.key === "Escape") setActive(false); }}>
    <label className="field"><span>Product <span className="sr-only">for line {index + 1}</span></span><div className="input-icon">
      <Search size={16} /><input placeholder="Search by name or SKU" value={selected ? `${selected.name} · ${selected.sku}` : q} maxLength={150}
        onFocus={() => setActive(true)} onChange={event => { pick(undefined); setQuery(event.target.value); setResult({}); setPending(false); setActive(true); }} />
    </div></label>
    {active && !selected && q.trim() && <div className="part-results" aria-label="Product search results">
      {pending && <p role="status">Searching…</p>}
      {!pending && result.error && <p role="alert">{result.error}</p>}
      {!pending && options?.length === 0 && <p role="status">No matching products.</p>}
      {!pending && options?.map(item => <button type="button" key={item.id} onClick={() => { pick(item); setActive(false); setQuery(""); }}>
        <strong>{item.name}</strong><small>{item.sku} · {item.available} available</small></button>)}
    </div>}
  </div>;
}

export function ClassificationForm({ orgId, data, parents }: { orgId: string; data?: Classification; parents: Classification[] }) {
  const [kind, setKind] = useState(data?.kind ?? "category");
  return <ActionForm command="classification" className={data ? "inline-edit" : "stack"} label={data ? "Save name" : "Add classification"}
    reset={!data} collect={form => ({ orgId, id: data?.id, data: { kind, name: stringField(form, "name"), parentId: !data && kind === "category" ? stringField(form, "parentId") || null : null } })}>
    {!data && <Select label="Type" name="kind" defaultValue={kind} onChange={value => setKind(value === "brand" ? "brand" : "category")}><option value="category">Category</option><option value="brand">Brand</option></Select>}
    <Field label="Name" name="name" defaultValue={data?.name} required maxLength={100} />
    {!data && kind === "category" && <Select label="Parent category" name="parentId"><option value="">Top-level category</option>{parents.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select>}
  </ActionForm>;
}

export function WarehouseForm({ orgId }: { orgId: string }) {
  return <ActionForm command="warehouse" className="stack" label="Create warehouse" reset collect={form => ({ orgId, data: Object.fromEntries(form) })}>
    <Field label="Warehouse name" name="name" required maxLength={120} /><Field label="Warehouse code" name="code" required maxLength={20} />
  </ActionForm>;
}

export function FitmentForm({ orgId, productId, categories }: { orgId: string; productId: string; categories: string[] }) {
  return <ActionForm command="fitment" className="stack" label="Save confirmed fitment" reset collect={form => ({ orgId, productId, data: {
    ...Object.fromEntries(form), year_from: numberField(form, "year_from"), year_to: numberField(form, "year_to"),
  } })}>
    <div className="form-grid">
      <Select label="Vehicle category" name="category">{categories.map(item => <option key={item}>{item}</option>)}</Select>
      <Field label="Manufacturer" name="manufacturer" required maxLength={80} /><Field label="Model" name="model" required maxLength={80} />
      <Field label="Variant" name="variant" maxLength={80} /><Field label="Fuel type" name="fuel" maxLength={50} /><Field label="Engine" name="engine" maxLength={80} />
      <Field label="First model year" name="year_from" type="number" required min={1900} max={2200} /><Field label="Last model year" name="year_to" type="number" required min={1900} max={2200} />
      <Field label="Verification source" name="source" required maxLength={400} />
    </div>
  </ActionForm>;
}

export function EntityAction({ command, label, payload, confirm }: { command: string; label: string; payload: Record<string, unknown>; confirm?: string }) {
  return <ActionForm command={command} label={label} collect={() => payload} confirm={confirm} className="entity-action" />;
}

export function ImportForm({ orgId, warehouses }: { orgId: string; warehouses: Warehouse[] }) {
  return <ActionForm command="import-preview" className="stack" label="Validate and preview" collect={async form => {
    const file = form.get("csv");
    if (!(file instanceof File) || !file.size || file.size > 4_000_000) throw new Error("Choose a CSV file up to 4 MB.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
    let csv: string;
    try { csv = new TextDecoder(encoding, { fatal: true }).decode(bytes); }
    catch { csv = new TextDecoder("windows-1252").decode(bytes); }
    const mapping = Object.fromEntries(csvOptionalColumns.flatMap(field => {
      const value = stringField(form, `map-${field}`).trim();
      return value ? [[field, value]] : [];
    }));
    return { orgId, data: { csv, mapping: Object.keys(mapping).length ? mapping : undefined,
      strategy: stringField(form, "strategy"), warehouse: stringField(form, "warehouse") || undefined,
      skuColumn: stringField(form, "skuColumn"), nameColumn: stringField(form, "nameColumn") } };
  }}>
    <label className="field file-field">Product CSV <input type="file" name="csv" accept=".csv,text/csv" required aria-describedby="csv-help" /><small id="csv-help">CSV up to 4 MB and 10,000 rows. Download the template to see supported columns.</small></label>
    <Select label="Existing products" name="strategy"><option value="create">Create only</option><option value="skip">Skip existing SKUs</option><option value="update">Update listed metadata</option></Select>
    <Select label="Warehouse for opening stock" name="warehouse"><option value="">No opening stock</option>
      {warehouses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select>
    <details><summary>Map CSV columns</summary><div className="form-grid map-fields"><Field label="CSV header for SKU" name="skuColumn" defaultValue="sku" /><Field label="CSV header for product name" name="nameColumn" defaultValue="name" /></div>
      <details className="map-fields"><summary>Map optional fields</summary><p className="muted map-fields">Enter the exact header from your file for any fields that use different names. The template headers are shown below.</p>
      <div className="form-grid map-fields">{csvOptionalColumns.map(field =>
        <Field key={field} label={`CSV header for ${field}`} name={`map-${field}`} maxLength={100} />
      )}</div></details></details>
  </ActionForm>;
}


export function VehicleSettingsForm({ orgId, enabled }: { orgId: string; enabled: readonly string[] }) {
  return <ActionForm command="vehicle-settings" className="stack" label="Save categories"
    collect={form => ({ orgId, categories: form.getAll("categories") })}>
    <div className="form-grid">{vehicleCategories.map(category => <label className="check" key={category}>
      <input name="categories" type="checkbox" value={category} defaultChecked={enabled.includes(category)} /> {category}
    </label>)}</div>
  </ActionForm>;
}

