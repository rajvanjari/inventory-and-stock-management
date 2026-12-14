import Link from "next/link";
import Form from "next/form";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { ArrowDownToLine, ArrowUpRight, Warehouse } from "lucide-react";
import type { ReactNode } from "react";
import { can, DomainError, membership, warehouses, type Actor, type Permission } from "@/server/access";
import { sessionCookie, sessionUser } from "@/server/auth";
import { classifications, listProducts, movementList, productDetails } from "@/server/catalogue";
import { findJob, importPreview, type ImportResult } from "@/server/csv";
import { store } from "@/server/db";
import { catalogueFilter, field, overviewData, stockAlerts, timeFilter, type Query } from "@/server/read-models";
import { enabledVehicleCategories } from "@/server/settings";
import { ImportProgress } from "@/ui/import-progress";
import { ProductImageForm } from "@/ui/product-image";
import { ClassificationForm, EntityAction, FitmentForm, ImportForm, ProductForm, StockForm, VehicleSettingsForm, WarehouseForm } from "@/ui/workspace-forms";
import { currency, DataTable, date, Empty, ExportButton, Heading, MovementTable, NewProductButton, number, Overview, productQuery, ProductFilters, ProductTable, Status, VehicleFilters, WarehouseSelect } from "@/ui/workspace";

export default async function Workspace({ params, searchParams }: {
  params: Promise<{ org: string; section?: string[] }>; searchParams: Promise<Query>;
}) {
  const { org, section = [] } = await params;
  const search = await searchParams;
  const db = store();
  const user = sessionUser(db, (await cookies()).get(sessionCookie)?.value);
  if (!user) redirect("/login");
  let actor: Actor;
  try { actor = membership(db, user.id, org); }
  catch (error) {
    if (!(error instanceof DomainError)) throw error;
    return <section className="surface inner-pad stack"><h1>Workspace access denied</h1><p>{error.message}</p><Link href="/enter">Open your workspaces</Link></section>;
  }

  const [active = "", id, action] = section;
  const base = `/workspace/${org}`;
  const download = `/api/download/${org}`;
  const vehicleCategories = enabledVehicleCategories(db, actor);
  const locations = warehouses(db, actor).map(location => ({ ...location }));
  const allowed = (permission: Permission) => can(actor, permission);
  const denied = <><Heading title="You don’t have access" /><div className="surface"><Empty title="Ask your workspace administrator for access." /></div></>;
  const catalogueGroups = () => classifications(db, actor).map(item => ({ ...item }));
  const breadcrumb = <Link href={`${base}/products`}>Products</Link>;
  let content: ReactNode;
  try {
    if (section.length > 3 || action && active !== "products" || id && !["products", "import"].includes(active)) notFound();
    switch (active) {
      case "": {
        const filter = timeFilter(search);
        const { metrics, activity } = overviewData(db, actor, filter);
        content = <Overview {...{ base, actor, metrics, locations, activity }} filter={{ ...filter, to: filter.inputTo }}
          movements={movementList(db, actor, filter, 6)} alerts={stockAlerts(db, actor, filter.warehouse, 5)} />;
        break;
      }
      case "products": {
        if (id === "new") {
          if (action) notFound();
          content = allowed("catalogue") ? <><Heading title="Add product" breadcrumb={breadcrumb} /><ProductForm orgId={org} classifications={catalogueGroups()} showCost={allowed("cost")} /></> : denied;
          break;
        }
        if (!id) {
          const filters = catalogueFilter(search);
          const query = productQuery(filters);
          const result = listProducts(db, actor, filters);
          content = <><Heading title="Products" description="Search and manage your spare parts catalogue." action={<>
            {allowed("export") && <ExportButton href={`${download}?type=products&${query}`} />}
            {allowed("catalogue") && <NewProductButton base={base} />}
          </>} />
            <section className="surface"><ProductFilters base={base} filters={filters} locations={locations} classifications={catalogueGroups()} />
              {!result.total && !query.size ? <Empty title="Your catalogue is empty" detail="Add a product or import your existing catalogue." /> :
                <ProductTable result={result} base={base} filters={filters} />}</section>
          </>;
          break;
        }
        const detail = productDetails(db, actor, id);
        if (!detail) notFound();
        const { product, balances, fitments } = detail;
        if (action) {
          if (action !== "edit") notFound();
          content = allowed("catalogue") && !product.archived ? <><Heading title="Edit product" description={product.name} breadcrumb={<Link href={`${base}/products/${id}`}>{product.sku}</Link>} />
            <ProductForm orgId={org} product={{ ...product }} classifications={catalogueGroups()} showCost={allowed("cost")} /></> : denied;
          break;
        }
        const listQuery = typeof search.from === "string" ? search.from.slice(0, 1200) : "";
        const from = new URLSearchParams(listQuery);
        const total = balances.reduce((sum, row) => sum + Number(row.available), 0);
        const imagePath = "/api/product-image/" + org + "/" + id;
        const image = db.one<{ updated_at: string }>("SELECT updated_at FROM product_images WHERE org_id=? AND product_id=?", org, id);
        content = <><Heading title={product.name} description={`${product.sku}${product.archived ? " · Archived" : ""}`}
          breadcrumb={<Link href={`${base}/products${from.size ? `?${from}` : ""}`}>Products</Link>}
          action={allowed("catalogue") && <>{!product.archived && <Link className="button" href={`${base}/products/${id}/edit`}>Edit product</Link>}
            <EntityAction command="archive" label={product.archived ? "Restore product" : "Archive product"} payload={{ orgId: org, id, archived: !product.archived }}
              confirm={product.archived ? undefined : "Archive this product and remove it from the active catalogue?"} /></>} />
          <div className="detail-grid"><section className="surface"><div className="panel-heading"><h2>Product details</h2></div><dl className="detail-list">
            <div><dt>OEM part number</dt><dd>{product.oem || "—"}</dd></div><div><dt>Brand</dt><dd>{product.brand || "—"}</dd></div>
            <div><dt>Category</dt><dd>{product.category || "—"}</dd></div><div><dt>Barcode</dt><dd>{product.barcode || "—"}</dd></div>
            <div><dt>Manufacturer number</dt><dd>{product.manufacturer_part || "—"}</dd></div><div><dt>Selling price</dt><dd>{currency(product.price_paise)}</dd></div>
            {product.cost_paise !== undefined && <div><dt>Purchase cost</dt><dd>{currency(product.cost_paise)}</dd></div>}
            <div><dt>MRP</dt><dd>{currency(product.mrp_paise)}</dd></div><div><dt>HSN and GST</dt><dd>{product.hsn || "—"} · {product.gst_bps / 100}%</dd></div>
            <div><dt>Unit and condition</dt><dd>{product.unit} · {product.condition}</dd></div><div><dt>Minimum / reorder</dt><dd>{product.min_stock} / {product.reorder_qty}</dd></div>
            <div><dt>Updated</dt><dd>{date(product.updated_at, actor.timezone)}</dd></div>
            {product.warranty && <div><dt>Warranty</dt><dd>{product.warranty}</dd></div>}{product.description && <div><dt>Description</dt><dd>{product.description}</dd></div>}
          </dl></section>
          <section className="surface"><div className="panel-heading"><div><h2>Warehouse balances</h2><p>{number(total)} available across your warehouses</p></div></div>{balances.length ? <DataTable label="Warehouse balances" columns={[
            { name: "Warehouse" }, { name: "On hand", numeric: true }, { name: "Reserved", numeric: true }, { name: "Available", numeric: true }, { name: "Status" },
          ]} rows={balances.map(row => [String(row.name), number(row.on_hand), number(row.reserved), number(row.available), row.tracked ? <Status key="status" available={Number(row.available)} min={product.min_stock} /> : <span key="status" className="muted">Not stocked</span>])} /> : <Empty title="No assigned warehouses" />}</section></div>
          {(image || allowed("catalogue") && !product.archived) && <section className="surface"><div className="panel-heading"><h2>Product image</h2></div>
            <div className="inner-pad product-image">
              {image && <img src={imagePath + "?updated=" + encodeURIComponent(image.updated_at)} alt={product.name} width="180" height="180" />}
              {allowed("catalogue") && !product.archived && <ProductImageForm path={imagePath} hasImage={Boolean(image)} />}
            </div></section>}
          <section className="surface"><div className="panel-heading"><div><h2>Vehicle compatibility</h2><p>{product.compatibility === "confirmed" ? "Confirmed fitment records" : product.compatibility === "universal" ? "Universal" : "Unknown"}</p></div></div>
            {fitments.length > 0 && <DataTable label="Compatible vehicles" columns={[{ name: "Vehicle" }, { name: "Years" }, { name: "Verification source" }, ...(allowed("catalogue") ? [{ name: "Action" }] : [])]}
              rows={fitments.map(row => [[row.category, row.manufacturer, row.model, row.variant, row.fuel, row.engine].filter(Boolean).join(" · "), `${row.year_from}–${row.year_to}`, String(row.source),
                ...(allowed("catalogue") ? [<EntityAction key="remove" command="remove-fitment" label="Remove record" confirm="Remove this compatibility record?" payload={{ orgId: org, productId: id, id: row.id }} />] : [])])} />}
            {allowed("catalogue") && !product.archived && product.compatibility !== "universal" && <details className="inner-pad"><summary>Add confirmed fitment</summary><div className="map-fields"><FitmentForm orgId={org} productId={id} categories={vehicleCategories}/></div></details>}
          </section>
          <section className="surface"><div className="panel-heading"><h2>Movement history</h2></div><MovementTable rows={movementList(db, actor, { product: id }, 30)} base={base} timezone={actor.timezone} /></section></>;
        break;
      }
      case "classifications": {
        const items = catalogueGroups();
        const parents = items.filter(item => item.kind === "category" && item.parent_id === null);
        content = <><Heading title="Categories & brands" description="Organise the catalogue using your business classifications." /><div className="detail-grid">
          <section className="surface"><div className="panel-heading"><h2>Classifications</h2></div>
            {items.length ? <ul className="classification-list">{items.map(item => <li key={item.id}><span><strong>{item.name}</strong><small>{item.kind === "brand" ? "Brand" : item.parent_id ? `Subcategory of ${parents.find(parent => parent.id === item.parent_id)?.name ?? "category"}` : "Category"}</small></span>
              {allowed("catalogue") && <details><summary>Edit name</summary><ClassificationForm orgId={org} data={item} parents={parents} /></details>}</li>)}</ul> : <Empty title="No categories or brands yet" />}
          </section>
          {allowed("catalogue") && <section className="surface inner-pad stack"><h2>Add a classification</h2><ClassificationForm orgId={org} parents={parents} /></section>}</div></>;
        break;
      }
      case "fitment": {
        const filters = catalogueFilter(search);
        const category = field(search, "vehicle");
        const vehicle = category && (vehicleCategories as readonly string[]).includes(category) ? {
          category, manufacturer: field(search, "manufacturer"), model: field(search, "model"),
          variant: field(search, "variant"), fuel: field(search, "fuel"), engine: field(search, "engine"),
          year: Number(field(search, "year")) || undefined, universal: field(search, "universal") === "1",
        } : undefined;
        filters.vehicle = vehicle;
        content = <><Heading title="Vehicle finder" description="Search the compatibility records your team has verified." />
          <VehicleFilters base={base} categories={vehicleCategories} locations={locations} vehicle={vehicle} warehouse={filters.warehouse} status={filters.status} brand={filters.brand}
            brands={classifications(db, actor).filter(item => item.kind === "brand")} />
          {vehicle && <section className="surface"><ProductTable result={listProducts(db, actor, filters)} base={base} filters={filters} showContext={false} /></section>}</>;
        break;
      }
      case "settings":
        content = allowed("settings") ? <><Heading title="Vehicle categories" description="Choose the categories your business uses for fitment and vehicle search." />
          <section className="surface form-surface"><VehicleSettingsForm orgId={org} enabled={vehicleCategories} /></section></> : denied;
        break;
      case "warehouses":
        content = <><Heading title="Warehouses" description="Locations available in this workspace." /><div className="detail-grid">
          <section className="surface"><div className="panel-heading"><h2>Locations</h2><Warehouse size={19} /></div>
            {locations.length ? <DataTable label="Warehouses" columns={[{ name: "Warehouse" }, { name: "Code" }, { name: "Inventory" }]}
              rows={locations.map(location => [location.name, location.code, <Link key="inventory" className="text-link" href={`${base}/products?warehouse=${location.id}`}>View stock <ArrowUpRight size={14} /></Link>])} /> : <Empty title="No warehouses assigned" />}</section>
          {allowed("settings") && <section className="surface inner-pad stack"><h2>Add a warehouse</h2><WarehouseForm orgId={org} /></section>}
        </div></>;
        break;
      case "receive":
      case "dispatch":
        content = allowed("stock") ? <><Heading title={active === "receive" ? "Receive stock" : "Dispatch stock"}
          description={active === "receive" ? "Record products arriving at a warehouse." : "Record products leaving a warehouse."} />
          {locations.length ? <StockForm orgId={org} kind={active === "receive" ? "receipt" : "dispatch"} warehouses={locations} />
            : <section className="surface"><Empty title="No warehouses assigned" detail="Ask your administrator for warehouse access." /></section>}</> : denied;
        break;
      case "movements": {
        const filter = timeFilter(search);
        const posted = field(search, "posted");
        const query = new URLSearchParams({ type: "movements" });
        if (filter.warehouse) query.set("warehouse", filter.warehouse);
        if (filter.from) query.set("from", filter.from);
        if (filter.inputTo) query.set("to", filter.inputTo);
        content = <><Heading title="Stock movements" description="Review the latest 100 movement lines for the selected filters."
          action={allowed("export") && <ExportButton href={`${download}?${query}`} />} />
          {posted && db.one("SELECT id FROM stock_transactions WHERE org_id=? AND id=? AND actor_id=?", org, posted, user.id) && <p className="notice success" role="status">Stock movement posted.</p>}
          <section className="surface"><Form className="filter-bar" action={`${base}/movements`}><WarehouseSelect locations={locations} value={filter.warehouse} />
            <label className="field filter-field">From<input type="date" name="from" defaultValue={filter.from} /></label>
            <label className="field filter-field">To<input type="date" name="to" defaultValue={filter.inputTo} /></label><button className="button">Apply filters</button></Form>
            <MovementTable rows={movementList(db, actor, filter)} base={base} timezone={actor.timezone} /></section></>;
        break;
      }
      case "alerts": {
        const warehouse = field(search, "warehouse");
        const rows = stockAlerts(db, actor, warehouse);
        content = <><Heading title="Stock alerts" description="Low and out-of-stock balances after a product has been posted to a warehouse."
          action={allowed("export") && <ExportButton href={`${download}?type=alerts&warehouse=${encodeURIComponent(warehouse ?? "")}`} />} />
          <section className="surface"><Form className="filter-bar" action={`${base}/alerts`}><WarehouseSelect locations={locations} value={warehouse} /><button className="button">Apply filter</button></Form>
            {rows.length ? <DataTable label="Stock alerts" columns={[{ name: "Product" }, { name: "Warehouse" }, { name: "Available", numeric: true }, { name: "Minimum", numeric: true }, { name: "Status" }]}
              rows={rows.map(row => [<Link key="product" className="table-product" href={`${base}/products/${row.id}`}><strong>{row.name}</strong><small>{row.sku}</small></Link>,
                row.warehouse, number(row.available), number(row.min_stock), <Status key="status" available={Number(row.available)} min={Number(row.min_stock)} />])} />
              : <Empty title="No open stock alerts" />}</section></>;
        break;
      }
      case "import": {
        if (!allowed("import")) { content = denied; break; }
        const job = id ? findJob(db, actor, id) : undefined;
        if (id && !job) notFound();
        if (!job) {
          const jobs = db.rows("SELECT id,state,strategy,created_at FROM import_jobs WHERE org_id=? AND actor_id=? ORDER BY created_at DESC LIMIT 50", org, user.id);
          content = <><Heading title="CSV imports" description="Validate and import catalogue data and opening stock."
            action={<a className="button secondary" href={`${download}?type=template`}><ArrowDownToLine size={16} /> Download template</a>} />
            <div className="detail-grid"><section className="surface inner-pad stack"><h2>Upload products</h2><ImportForm orgId={org} warehouses={locations} /></section>
              <section className="surface"><div className="panel-heading"><h2>Your import history</h2></div>{jobs.length ? <DataTable label="Import history"
                columns={[{ name: "Import" }, { name: "Status" }, { name: "Date" }]} rows={jobs.map(row => [
                  <Link key="job" href={`${base}/import/${row.id}`}>{String(row.id).slice(0, 8)}</Link>, row.state, date(String(row.created_at), actor.timezone),
                ])} /> : <Empty title="No imports yet" />}</section></div></>;
          break;
        }
        const preview = job.state === "preview" ? importPreview(db, actor, job) : undefined;
        const progress = job.result_json ? JSON.parse(job.result_json) as ImportResult : undefined;
        const outcome = job.state === "complete" ? progress : undefined;
        const total = preview?.total ?? progress?.total ?? (JSON.parse(job.input_json) as unknown[]).length;
        const location = locations.find(item => item.id === job.warehouse_id);
        content = <><Heading title={outcome ? "Import results" : job.state === "queued" ? "Import in progress" : "Preview product import"}
          breadcrumb={<Link href={`${base}/import`}>CSV imports</Link>} />
          <section className="surface"><div className="panel-heading"><div><h2>{number(total)} data rows</h2>
            {location && <p>Opening-stock warehouse · {location.name}</p>}
            {outcome && <p role="status">{number(outcome.created)} created · {number(outcome.updated)} updated · {number(outcome.skipped)} skipped · {number(outcome.failed)} failed</p>}
            {preview && <p>{number(preview.errors)} {preview.errors === 1 ? "row with errors" : "rows with errors"}. Showing up to {preview.rows.length} rows, with errors first.</p>}</div>
            <div className="heading-actions">
              {(outcome?.failed || preview?.errors) ? <a className="button secondary" href={`${download}?type=errors&id=${job.id}`}>Download errors</a> : null}
              {preview && <EntityAction command="import-post" label="Confirm import" payload={{ orgId: org, id: job.id }} confirm="Import valid rows and post their opening stock? Rows with errors will be skipped." />}
            </div></div>
            {job.state === "queued" && <ImportProgress processed={progress?.processed ?? 0} total={total} />}
            {preview && <div className="import-preview"><DataTable label="CSV validation preview" columns={[{ name: "Row" }, { name: "SKU" }, { name: "Product" }, { name: "Opening stock", numeric: true }, { name: "Result" }]}
              rows={preview.rows.map(row => [row.row, row.sku, row.product?.name, number(row.opening), row.error ?? row.note ?? "Ready"])} /></div>}

          </section></>;
        break;
      }
      case "audit": {
        if (!allowed("audit")) { content = denied; break; }
        const rows = db.rows(`SELECT a.event,a.entity_id,a.at,u.name,w.name AS warehouse FROM audit_log a
          JOIN users u ON u.id=a.actor_id LEFT JOIN warehouses w ON w.org_id=a.org_id AND w.id=a.warehouse_id
          WHERE a.org_id=? ORDER BY a.at DESC,a.rowid DESC LIMIT 100`, org);
        content = <><Heading title="Activity log" description="The latest 100 recorded workspace actions." />
          <section className="surface">{rows.length ? <DataTable label="Audit events" columns={[{ name: "Event" }, { name: "Employee" }, { name: "Warehouse" }, { name: "Record" }, { name: "Date" }]}
            rows={rows.map(row => [String(row.event).replace(".", " · "), row.name, row.warehouse || "—", String(row.entity_id).slice(0, 12), date(String(row.at), actor.timezone)])} />
            : <Empty title="No activity recorded yet" />}</section></>;
        break;
      }
      default: notFound();
    }
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    content = <><Heading title="Could not open this view" /><div className="surface inner-pad"><p>{error.message}</p><Link href={base}>Return to overview</Link></div></>;
  }
  return content;
}




