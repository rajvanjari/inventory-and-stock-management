import Link from "next/link";
import Form from "next/form";
import { ArrowDownLeft, ArrowDownToLine, ArrowUpRight, Boxes, CircleAlert, Package, Plus, Search, Warehouse } from "lucide-react";
import type { ReactNode } from "react";
import type { Actor, Warehouse as Location } from "@/server/access";
import { can } from "@/server/access";
import type { CatalogueFilter, Product } from "@/server/catalogue";
import { stockStatus } from "@/server/catalogue";
import type { Row } from "@/server/db";
import { vehicleCategories } from "@/server/validation";

export const number = (value: number | string | null | undefined) => Number(value ?? 0).toLocaleString("en-IN");
export const currency = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(value / 100);
export function date(value: string, timezone: string) {
  return new Intl.DateTimeFormat("en-IN", { timeZone: timezone, dateStyle: "medium" }).format(new Date(value.replace(" ", "T") + "Z"));
}

export function Heading({ title, description, action, breadcrumb }: { title: string; description?: string; action?: ReactNode; breadcrumb?: ReactNode }) {
  return <div className="page-heading"><div>{breadcrumb && <nav className="breadcrumb" aria-label="Breadcrumb">{breadcrumb}</nav>}<h1>{title}</h1>{description && <p>{description}</p>}</div>{action && <div className="heading-actions">{action}</div>}</div>;
}

export function Empty({ title, detail }: { title: string; detail?: string }) {
  return <div className="empty"><Boxes size={23} aria-hidden /><strong>{title}</strong>{detail && <p>{detail}</p>}</div>;
}

export function Status({ available, min }: { available: number; min: number }) {
  const text = stockStatus(available, min);
  return <span className={`status ${available === 0 ? "bad" : available <= min ? "warning" : "good"}`}><span aria-hidden />{text}</span>;
}

export function DataTable({ columns, rows, label }: { columns: { name: string; numeric?: boolean }[]; rows: ReactNode[][]; label: string }) {
  return <div className="table-scroll" tabIndex={0} role="region" aria-label={label}><table><caption className="sr-only">{label}</caption>
    <thead><tr>{columns.map(column => <th className={column.numeric ? "numeric" : undefined} scope="col" key={column.name}>{column.name}</th>)}</tr></thead>
    <tbody>{rows.map((row, index) => <tr key={index}>{row.map((value, col) =>
      <td className={columns[col].numeric ? "numeric" : undefined} key={col}>{value}</td>)}</tr>)}</tbody>
  </table></div>;
}

export function MovementTable({ rows, base, timezone }: { rows: Row[]; base: string; timezone: string }) {
  return rows.length ? <DataTable label="Stock movement history" columns={[
    { name: "Product" }, { name: "Reference" }, { name: "Warehouse" }, { name: "Movement" },
    { name: "Quantity", numeric: true }, { name: "Balance after", numeric: true }, { name: "Date" },
  ]} rows={rows.map(row => [
    <Link className="table-product" href={`${base}/products/${row.product_id}`} key="part"><strong>{row.name}</strong><small>{row.sku}</small></Link>,
    row.reference, row.warehouse, <span className={row.kind === "receipt" ? "movement up" : "movement"} key="kind">{row.kind === "receipt" ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}{row.kind === "receipt" ? "Receipt" : "Dispatch"}</span>,
    `${Number(row.delta) > 0 ? "+" : ""}${number(row.delta)}`, number(row.after_qty), date(String(row.created_at), timezone),
  ])} /> : <Empty title="No stock movements" detail="Posted receipts and dispatches will appear here." />;
}

export function WarehouseSelect({ locations, value }: { locations: Location[]; value?: string }) {
  return <label className="field filter-field"><span>Warehouse</span><select name="warehouse" defaultValue={value ?? ""}><option value="">All warehouses</option>
    {locations.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>;
}

export function productQuery(filters: CatalogueFilter, withPage = true) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (key === "vehicle" || key === "page" && !withPage || value === undefined || value === "" || value === false) continue;
    params.set(key, value === true ? "1" : String(value));
  }
  return params;
}

export function ProductTable({ result, base, filters, showContext = true }: {
  result: { items: Product[]; page: number; pages: number; size: number; total: number }; base: string; filters: CatalogueFilter; showContext?: boolean;
}) {
  const query = productQuery(filters, false);
  const from = productQuery({ ...filters, page: result.page > 1 ? result.page : undefined }).toString();
  const pageLink = (page: number) => {
    const next = new URLSearchParams(query);
    next.set("page", String(page));
    return `?${next}`;
  };
  const vehicle = filters.vehicle;
  if (vehicle) {
    for (const [key, value] of Object.entries(vehicle)) {
      if (value) query.set(key === "category" ? "vehicle" : key, value === true ? "1" : String(value));
    }
  }
  return <><DataTable label="Products" columns={[
    { name: "Product / SKU" }, { name: "OEM reference" }, { name: "Category / brand" }, { name: filters.warehouse ? "Available" : "Total available", numeric: true },
    { name: "Selling price", numeric: true }, { name: vehicle ? "Compatibility" : "Stock status" },
  ]} rows={result.items.map(product => [
    <Link className="table-product" href={`${base}/products/${product.id}${showContext && from ? `?from=${encodeURIComponent(from)}` : ""}`} key="name"><strong>{product.name}</strong><small className="identifier">{product.sku}</small></Link>,
    <span className="identifier" key="oem">{product.oem || "—"}</span>,
    <span className="table-product" key="class">{product.category ?? "Uncategorised"}{product.brand && <small>{product.brand}</small>}</span>,
    number(product.available), currency(product.price_paise),
    vehicle ? product.compatibility === "universal" ? "Universal" : "Confirmed" : <span className="stock-cell" key="stock">
      {product.tracked ? <Status available={product.available} min={product.min_stock} /> : <span className="muted">Not stocked</span>}
      {!filters.warehouse && product.shortages > 0 && <small>{product.shortages} {product.shortages === 1 ? "warehouse" : "warehouses"} with shortages</small>}
    </span>,
  ])} />
  {!result.items.length && <Empty title="No products match" detail="Try a different search or clear a filter." />}
  <div className="pagination"><span>{result.total ? `${number((result.page - 1) * result.size + 1)}–${number(Math.min(result.page * result.size, result.total))} of ${number(result.total)} products` : "0 products"}</span>
    {(result.pages > 1) && <nav aria-label="Product pages">
      {result.page > 1 && <Link className="button secondary" href={pageLink(result.page - 1)}>Previous</Link>}
      <span>Page {result.page} of {result.pages}</span>
      {result.page < result.pages && <Link className="button secondary" href={pageLink(result.page + 1)}>Next</Link>}
    </nav>}</div></>;
}

export function ProductFilters({ base, filters, locations, classifications }: {
  base: string; filters: CatalogueFilter; locations: Location[]; classifications: { id: string; name: string; kind: string }[];
}) {
  return <Form className="filter-bar" action={`${base}/products`}>
    <label className="field filter-field grow"><span>Search products</span><div className="input-icon"><Search size={17} /><input name="q" maxLength={150} defaultValue={filters.q} placeholder="Name, SKU, OEM or barcode" /></div></label>
    <WarehouseSelect locations={locations} value={filters.warehouse} />
    <label className="field filter-field"><span>Stock status</span><select name="status" defaultValue={filters.status ?? ""}><option value="">All statuses</option><option value="in">In stock</option><option value="low">Low stock</option><option value="out">Out of stock</option><option value="warehouse-shortage">Warehouse shortage</option></select></label>
    <details className="more-filters" open={Boolean(filters.category || filters.brand || filters.sort || filters.archived || filters.size && filters.size !== 25) || undefined}><summary className="button secondary">More filters</summary><div className="filter-popover">
      {["category", "brand"].map(kind => <label className="field" key={kind}>{kind === "category" ? "Category" : "Brand"}<select name={kind} defaultValue={kind === "category" ? filters.category : filters.brand}><option value="">All</option>{classifications.filter(item => item.kind === kind).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>)}
      <label className="field">Sort by<select name="sort" defaultValue={filters.sort ?? ""}><option value="">Product name</option><option value="sku">SKU</option><option value="stock">Available stock</option></select></label>
      <label className="field">Page size<select name="size" defaultValue={String(filters.size || 25)}>{[10,25,50,100].map(size => <option key={size}>{size}</option>)}</select></label>
      <label className="check"><input type="checkbox" name="archived" value="1" defaultChecked={filters.archived} /> Archived products</label>
    </div></details>
    <button className="button">Apply filters</button>
    {productQuery(filters).size > 0 && <Link className="quiet" href={`${base}/products`}>Clear</Link>}
  </Form>;
}

export function ExportButton({ href }: { href: string }) {
  return <a className="button secondary" href={href}><ArrowDownToLine size={16} /> Export CSV</a>;
}

export function NewProductButton({ base }: { base: string }) {
  return <Link className="button" href={`${base}/products/new`}><Plus size={17} /> Add product</Link>;
}

export function Overview({ base, actor, metrics, locations, movements, alerts, filter, activity }: {
  base: string; actor: Actor; locations: Location[]; metrics: Record<string, number>; movements: Row[]; alerts: Row[];
  filter: { warehouse?: string; from?: string; to?: string }; activity: { day: string; received: number; dispatched: number }[];
}) {
  const cards = [
    { label: "Active products", amount: number(metrics.products), icon: Package, hint: "Catalogue items" },
    { label: "Available stock", amount: number(metrics.available), icon: Boxes, hint: `${number(metrics.onHand)} on hand · ${number(metrics.reserved)} reserved` },
    ...(can(actor, "cost") ? [{ label: "Stock value", amount: currency(metrics.carrying), icon: Warehouse, hint: "Moving weighted average" }] : []),
    { label: "Stock alerts", amount: number(metrics.low + metrics.out), icon: CircleAlert, hint: `${number(metrics.low)} low · ${number(metrics.out)} out of stock` },
  ];
  const maximum = Math.max(1, ...activity.flatMap(row => [row.received, row.dispatched]));
  return <>
    <Heading title="Inventory overview" description="Stock levels, replenishment and recent warehouse activity." action={<>
      {can(actor, "catalogue") && <NewProductButton base={base} />}
      {can(actor, "stock") && <Link className="button secondary" href={`${base}/receive`}><ArrowDownLeft size={17} /> Receive stock</Link>}
    </>} />
    <Form action={base} className="overview-filters"><WarehouseSelect locations={locations} value={filter.warehouse} />
      <label className="field filter-field">Movements from<input type="date" name="from" defaultValue={filter.from} /></label>
      <label className="field filter-field">Movements to<input type="date" name="to" defaultValue={filter.to} /></label>
      <button className="button secondary">Apply</button></Form>
    <div className="metrics">{cards.map(card => <div className="metric" key={card.label}><div><span>{card.label}</span><card.icon size={19} aria-hidden /></div><strong>{card.amount}</strong><small>{card.hint}</small></div>)}</div>
    <div className="overview-columns"><section className="surface"><div className="panel-heading"><div><h2>Stock activity</h2><p>Units moved by day · UTC</p></div><Link href={`${base}/movements`} className="text-link">View history <ArrowUpRight size={15} /></Link></div>
      {activity.length ? <div className="activity-chart"><div className="chart-legend"><span>Received</span><span>Dispatched</span></div>
        {activity.map(row => <div className="chart-row" key={row.day}><time dateTime={row.day}>{date(`${row.day} 00:00:00`, "UTC")}</time><div className="bars">
          <meter className="received" min={0} max={maximum} value={row.received} aria-label={`${row.day} received ${row.received} units`} />
          <meter className="dispatched" min={0} max={maximum} value={row.dispatched} aria-label={`${row.day} dispatched ${row.dispatched} units`} />
        </div><strong>{number(row.received)} / {number(row.dispatched)}</strong></div>)}</div> : <Empty title="No activity in this date range" detail="Change the dates or post a stock movement." />}</section>
      <section className="surface"><div className="panel-heading"><div><h2>Needs attention</h2><p>Warehouse stock alerts</p></div><Link className="text-link" href={`${base}/alerts`}>View alerts <ArrowUpRight size={15} /></Link></div>
        {alerts.length ? <ul className="alert-list">{alerts.map(row => <li key={`${row.id}-${row.warehouse_id}`}><Link href={`${base}/products/${row.id}`}><strong>{row.name}</strong><small>{row.warehouse} · {row.sku}</small></Link><Status available={Number(row.available)} min={Number(row.min_stock)} /></li>)}</ul> : <Empty title="No open stock alerts" detail="Stock alerts appear after a balance reaches its threshold." />}</section>
    </div>
    <section className="surface"><div className="panel-heading"><h2>Recent stock movements</h2><Link className="text-link" href={`${base}/movements`}>View all movements <ArrowUpRight size={15} /></Link></div>
      <MovementTable rows={movements} base={base} timezone={actor.timezone} /></section>
  </>;
}

export function VehicleFilters({ locations, vehicle, warehouse, status, brand, brands, categories, base }: {
  locations: Location[]; vehicle?: CatalogueFilter["vehicle"]; warehouse?: string; status?: string; brand?: string;
  brands: { id: string; name: string }[]; categories: string[]; base: string;
}) {
  return <Form action={`${base}/fitment`} className="surface form-surface stack"><div className="form-grid">
    <label className="field">Vehicle category<select name="vehicle" defaultValue={vehicle?.category ?? ""} required>
      <option value="">Choose vehicle category</option>{categories.map(option => <option key={option}>{option}</option>)}</select></label>
    <label className="field">Manufacturer<input name="manufacturer" defaultValue={vehicle?.manufacturer} maxLength={80} /></label>
    <label className="field">Model<input name="model" defaultValue={vehicle?.model} maxLength={80} /></label>
    <label className="field">Variant<input name="variant" defaultValue={vehicle?.variant} maxLength={80} /></label>
    <label className="field">Model year<input name="year" type="number" min={1900} max={2200} defaultValue={vehicle?.year || ""} /></label>
    <label className="field">Fuel type<input name="fuel" defaultValue={vehicle?.fuel} maxLength={50} /></label>
    <label className="field">Engine<input name="engine" defaultValue={vehicle?.engine} maxLength={80} /></label>
    <WarehouseSelect locations={locations} value={warehouse} />
    <label className="field">Brand<select name="brand" defaultValue={brand ?? ""}><option value="">All brands</option>{brands.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    <label className="field">Availability<select name="status" defaultValue={status ?? ""}><option value="">Any availability</option><option value="in">In stock</option><option value="low">Low stock</option><option value="out">Out of stock</option></select></label>
  </div><label className="check"><input type="checkbox" name="universal" value="1" defaultChecked={vehicle?.universal} /> Include universal products</label>
  <button className="button"><Search size={17} /> Find compatible parts</button></Form>;
}

