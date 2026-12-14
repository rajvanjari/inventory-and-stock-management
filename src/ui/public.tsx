import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, Boxes, CarFront, ClipboardList, PackageSearch, Warehouse } from "lucide-react";
import type { ReactNode } from "react";

export function Logo({ reverse = false, lockup = false }: { reverse?: boolean; lockup?: boolean }) {
  return <picture>
    <source srcSet={`/brand/logos/partfleet-${lockup ? "lockup" : "horizontal"}-${reverse ? "reverse" : "primary"}.svg`} type="image/svg+xml" />
    {/* The supplied raster asset provides a fallback for the approved SVG. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img className={`logo ${lockup ? "lockup" : ""}`} src={`/brand/logos/partfleet-${lockup ? "lockup" : "horizontal"}-${reverse ? "reverse" : "primary"}.png`} alt="PartFleet" />
  </picture>;
}

export function PublicHeader() {
  return <header className="public-head"><div className="public-width public-nav">
    <Link className="wordmark" href="/"><Logo /></Link>
    <nav aria-label="Main navigation"><Link href="/features">Features</Link><Link href="/solutions">Solutions</Link><Link href="/pricing">Pricing</Link></nav>
    <div className="row"><Link className="quiet" href="/login">Sign in</Link><Link className="button acquisition" href="/signup">Create workspace <ArrowUpRight size={16} /></Link></div>
  </div></header>;
}

export function PublicFooter() {
  return <footer className="public-foot"><div className="public-width footer-grid">
    <div><Link href="/"><Logo reverse /></Link><p>Every Part. Under Control.</p></div>
    <div><strong>Product</strong><Link href="/inventory-management">Inventory management</Link><Link href="/vehicle-compatibility">Vehicle compatibility</Link><Link href="/warehouse-management">Warehouse management</Link></div>
    <div><strong>Resources</strong><Link href="/help">Help centre</Link><Link href="/faq">Frequently asked questions</Link><Link href="/about">About PartFleet</Link></div>
    <div><strong>Workspace</strong><Link href="/login">Sign in</Link><Link href="/signup">Create a workspace</Link><Link href="/pricing">Plans</Link></div>
  </div></footer>;
}

function OperationalView() {
  return <div className="operational" aria-label="PartFleet inventory workflow">
    <div className="operational-header"><img src="/brand/icons/partfleet-mark-primary.svg" width="35" height="35" alt="" /><div><strong>Inventory workspace</strong><span>Daily operations</span></div><Boxes aria-hidden size={21} /></div>
    <ol>
      <li><span className="operation-icon"><PackageSearch size={22} /></span><div><strong>Find a part</strong><small>Search by SKU, OEM number or barcode.</small></div></li>
      <li><span className="operation-icon"><ArrowDownLeft size={22} /></span><div><strong>Receive stock</strong><small>Post quantities against a warehouse and reference.</small></div></li>
      <li><span className="operation-icon"><ArrowUpRight size={22} /></span><div><strong>Dispatch stock</strong><small>Check availability before committing a movement.</small></div></li>
    </ol>
  </div>;
}

export function Home({ screenshot = false }: { screenshot?: boolean }) {
  return <><PublicHeader /><main id="main-content">
    <section className="hero"><div className="public-width hero-grid">
      <div><span className="hero-category"><span aria-hidden /> Automotive inventory management</span>
        <h1>Every Part.<br />Under Control.</h1>
        <p>Find the right spare part, see what’s available by warehouse, and keep a clear record of every receipt and dispatch.</p>
        <div className="row hero-actions"><Link className="button acquisition" href="/signup">Create a workspace <ArrowUpRight size={17} /></Link><Link className="button light-outline" href="#how-it-works">See how it works</Link></div>
      </div>
      {screenshot ? <figure className="hero-shot"><img src="/showcase/workspace.png" alt="PartFleet stock overview with a labelled demonstration workspace" /><figcaption>PartFleet workspace · Demonstration data</figcaption></figure> : <OperationalView />}
    </div></section>
    <section className="public-width public-section" id="how-it-works"><div className="section-intro"><h2>From the parts counter to the warehouse</h2><p>Give your team one place to look up parts, post stock movements and see what needs replenishing.</p></div>
      <div className="feature-columns">
        <Feature icon={<PackageSearch />} title="Search the catalogue" text="Look up a part by its SKU, OEM number, manufacturer reference or barcode." href="/inventory-management" />
        <Feature icon={<Warehouse />} title="See stock by location" text="Review on-hand and available quantities, spot shortages and trace movements by warehouse." href="/warehouse-management" />
        <Feature icon={<CarFront />} title="Look up confirmed fitment" text="Record the source of vehicle compatibility and search for the parts your team has verified." href="/vehicle-compatibility" />
      </div>
    </section>
    <section className="public-band"><div className="public-width public-section split"><div><ClipboardList size={24} /><h2>Start with your first warehouse</h2><p>Set up a business workspace, add your catalogue, then post an opening stock receipt for the inventory you have on hand.</p></div><Link className="button" href="/help">Read the setup guide <ArrowUpRight size={17} /></Link></div></section>
  </main><PublicFooter /></>;
}

function Feature({ icon, title, text, href }: { icon: ReactNode; title: string; text: string; href: string }) {
  return <article>{icon}<h3><Link href={href}>{title} <ArrowUpRight size={16} /></Link></h3><p>{text}</p></article>;
}
