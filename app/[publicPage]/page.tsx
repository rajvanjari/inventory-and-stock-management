import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthForm } from "@/ui/auth-form";
import { Logo, PublicFooter, PublicHeader } from "@/ui/public";

const auth = ["login", "signup", "forgot-password", "reset-password", "verify-email"];
const content: Record<string, [string, string, [string, string][]]> = {
  features: ["Tools for daily parts operations", "Manage catalogue information and stock from the same workspace.", [
    ["Inventory management", "Search identifiers, receive and dispatch stock, and review the movement ledger."],
    ["Vehicle compatibility", "Record fitment with a source, then search by vehicle."],
    ["Warehouse management", "Keep separate inventory balances at each location."],
    ["Reports and analytics", "Review stock levels, valuation and movements using workspace data."],
  ]],
  "inventory-management": ["Inventory management", "Know what is on hand before confirming a sale or receiving a delivery.", [
    ["Find a product", "Search by SKU, OEM reference, barcode or description name. Filter by brand, category and stock status."],
    ["Post a movement", "Receive or dispatch multiple products with a single warehouse and reference."],
    ["Review shortages", "See when posted stock falls below its reorder threshold."],
  ]],
  "vehicle-compatibility": ["Vehicle compatibility", "Find spare parts from fitment records your team has verified.", [
    ["Confirmed", "Your business records the vehicle details and source used to verify that part."],
    ["Universal", "Your business identifies the part as universal. These records appear when you include universal parts."],
    ["Unknown", "The business has yet to record confirmed fitment for the product."],
  ]],
  "warehouse-management": ["Warehouse management", "Keep stock balances separate for stores, warehouses and depots.", [
    ["Warehouse balances", "Choose a location to see its product availability and recent activity."],
    ["Opening stock", "Post a receipt against each location to establish its opening quantities."],
  ]],
  "reports-and-analytics": ["Reports and analytics", "Review inventory availability, valuation and movement activity.", [
    ["Stock overview", "Filter by warehouse and select a movement date range."],
    ["Movement exports", "Download authorised inventory and movement data as CSV."],
  ]],
  solutions: ["Manage stock across your business", "PartFleet is designed for automotive parts teams working at the counter, in the workshop and across warehouses.", [
    ["Retailers", "Find the item at the counter and record the dispatch with its reference."],
    ["Distributors", "Review availability by warehouse and monitor low-stock lines."],
    ["Service centres", "Track part usage against workshop references."],
    ["Warehouses", "Record inbound receipts and outbound movements by warehouse."],
    ["E-commerce", "Use the catalogue and availability view to check dispatchable stock before fulfilment."],
  ]],
  pricing: ["PartFleet plans", "Starter, Professional and Enterprise are proposed subscription tiers. Pricing and entitlements are pending approval.", []],
  about: ["About PartFleet", "PartFleet brings automotive parts identification, warehouse balances and a stock movement history into one place.", [
    ["Built for spare parts teams", "The initial focus is Indian retailers, distributors, service centres and warehouse operations."],
  ]],
  help: ["Get your workspace ready", "Start with your business details and a warehouse, then add the parts your team handles.", [
    ["Create a workspace", "Register your account and verify your email using the local verification link."],
    ["Build your catalogue", "Add a product or download the CSV template. Use one SKU per product."],
    ["Record opening stock", "Receive the units already in your warehouse using the Opening stock reason."],
    ["Review activity", "Use Stock movements to confirm that receipts and dispatches were posted."],
  ]],
  faq: ["Frequently asked questions", "", [
    ["Can I use the same SKU in two businesses?", "Yes. SKUs are unique within each individual business workspace."],
    ["How does the warehouse balance change?", "Post a receipt or dispatch to update physical stock and add a movement record."],
    ["How is vehicle compatibility determined?", "Your team records confirmed fitment and the source it checked. Search uses those records."],
    ["Can I use CSV files?", "Yes. Download the template, upload your catalogue, review the preview and confirm."],
  ]],
};

export default async function PublicPage({ params, searchParams }: {
  params: Promise<{ publicPage: string }>; searchParams: Promise<{ token?: string }>;
}) {
  const { publicPage } = await params;
  if (auth.includes(publicPage)) return <div className="auth-layout"><aside className="auth-brand">
    <Link href="/"><Logo reverse lockup /></Link><div><h2>Inventory your team can trace.</h2><p>Check availability, record receipts and keep track of dispatches by warehouse.</p></div></aside>
    <main className="auth-main"><div className="auth-box"><Link className="auth-mobile-logo" href="/"><Logo /></Link>
      <AuthForm mode={publicPage} token={(await searchParams).token} /></div></main></div>;

  if (!Object.hasOwn(content, publicPage)) notFound();
  const [title, intro, items] = content[publicPage];
  return <><PublicHeader /><main className="public-width public-article"><h1>{title}</h1>{intro && <p className="article-intro">{intro}</p>}
    {publicPage === "faq" ? <div className="faq">{items.map(([heading, body]) => <details key={heading}><summary>{heading}</summary><p>{body}</p></details>)}</div> :
      <div className="article-list">{items.map(([heading, body]) => <section key={heading}><h2>{heading}</h2><p>{body}</p></section>)}</div>}
    <Link className="button acquisition" href="/signup">Create a workspace</Link></main><PublicFooter /></>;
}
