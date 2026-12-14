"use client";

import Link from "next/link";
import Form from "next/form";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Bell, CarFront, ChevronDown, ClipboardList, Database, Gauge, Menu, Package, Search, Settings, Tags, Warehouse, X } from "lucide-react";
import { Logo } from "./public";
import { ActionForm } from "./forms";

const nav = [
  { title: "Workspace", items: [{ id: "", label: "Overview", icon: Gauge }, { id: "alerts", label: "Stock alerts", icon: Bell }] },
  { title: "Inventory", items: [{ id: "products", label: "Products", icon: Package }, { id: "classifications", label: "Categories & brands", icon: Tags },
    { id: "fitment", label: "Vehicle finder", icon: CarFront }, { id: "warehouses", label: "Warehouses", icon: Warehouse }] },
  { title: "Stock operations", items: [{ id: "receive", label: "Receive stock", icon: ArrowDownLeft }, { id: "dispatch", label: "Dispatch stock", icon: ArrowUpRight },
    { id: "movements", label: "Stock movements", icon: ArrowLeftRight }] },
  { title: "Settings", items: [{ id: "settings", label: "Vehicle categories", icon: Settings }] },
  { title: "Data management", items: [{ id: "import", label: "CSV imports", icon: Database }, { id: "audit", label: "Activity log", icon: ClipboardList }] },
];

export function Shell({ base, orgName, demo, user, role, allowStock, allowImport, allowAudit, allowSettings, children }:
  { base: string; orgName: string; demo: boolean; user: string; role: string;
    allowStock: boolean; allowImport: boolean; allowAudit: boolean; allowSettings: boolean; children: ReactNode }) {
  const active = usePathname().slice(base.length).split("/")[1] ?? "";
  const [open, setOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  const openButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const previousDrawer = useRef(false);
  useEffect(() => {
    if (open) closeButton.current?.focus();
    else if (previousDrawer.current) openButton.current?.focus();
    previousDrawer.current = open;
  }, [open]);
  useEffect(() => {
    const mobile = window.matchMedia("(max-width: 800px)");
    const closeOnDesktop = (event: MediaQueryListEvent) => { if (!event.matches) setOpen(false); };
    mobile.addEventListener("change", closeOnDesktop);
    return () => mobile.removeEventListener("change", closeOnDesktop);
  }, []);
  const visible = (id: string) => !((id === "receive" || id === "dispatch") && !allowStock || id === "import" && !allowImport || id === "audit" && !allowAudit || id === "settings" && !allowSettings);
  return <div className={`app-shell${compact ? " compact" : ""}${open ? " drawer-open" : ""}`} onKeyDown={event => {
    if (event.key === "Escape" && open) setOpen(false);
  }}>
    <a tabIndex={open ? -1 : undefined} className="skip-link" href="#main-content">Skip to content</a>
    <aside className="sidebar" id="workspace-nav" role={open ? "dialog" : undefined} aria-modal={open || undefined} aria-label={open ? "Workspace navigation" : undefined}>
      <div className="side-brand"><Link href={base} onClick={() => setOpen(false)}><span className="side-logo"><Logo reverse /></span><img className="mini-logo" src="/brand/icons/partfleet-mark-reverse.svg" alt="PartFleet" /></Link><button type="button" className="icon-button side-close" ref={closeButton} aria-label="Close menu" onClick={() => setOpen(false)}><X size={21} /></button></div>
      <Link className="workspace-link" href="/enter" title={orgName} onClick={() => setOpen(false)}><span className="workspace-initial">{orgName.slice(0, 1).toUpperCase()}</span>
        <span className="workspace-text"><strong>{orgName}</strong><small>{demo ? "Demo workspace" : "Business workspace"}</small></span><ChevronDown size={15} className="workspace-text" /></Link>
      <nav aria-label="Workspace navigation">
        {nav.map(group => group.items.some(item => visible(item.id)) && <div className="nav-group" key={group.title}>
          <div className="nav-group-title">{group.title}</div>{group.items.filter(item => visible(item.id)).map(item =>
            <Link key={item.id} title={item.label} aria-label={item.label} className={active === item.id ? "active" : ""}
              aria-current={active === item.id ? "page" : undefined} href={item.id ? `${base}/${item.id}` : base} onClick={() => setOpen(false)}><item.icon size={18} /><span>{item.label}</span></Link>)}
        </div>)}
      </nav>
      <div className="side-bottom"><Link href="/help" onClick={() => setOpen(false)}>Help centre <ArrowUpRight size={14} /></Link></div>
    </aside>
    {open && <button type="button" className="backdrop" aria-label="Close navigation" tabIndex={-1} onClick={() => setOpen(false)} />}
    <div className="app-body" inert={open || undefined}>
      <header className="topbar">
        <button type="button" className="icon-button mobile-menu" id="mobile-menu" ref={openButton} aria-label="Open menu" aria-controls="workspace-nav" aria-expanded={open} onClick={() => setOpen(true)}><Menu size={20} /></button>
        <button type="button" className="icon-button collapse-menu" aria-label={compact ? "Expand navigation" : "Collapse navigation"} onClick={() => setCompact(!compact)}><Menu size={19} /></button>
        <Form className="global-search" action={`${base}/products`} role="search">
          <label className="sr-only" htmlFor="global-query">Search products</label><Search size={18} /><input id="global-query" name="q" maxLength={150} placeholder="Search by name, SKU or part number" /><button className="sr-only">Search</button>
        </Form>
        <div className="top-actions"><Link className="icon-button" href={`${base}/alerts`} aria-label="Stock alerts"><Bell size={20} /></Link>
          <details className="profile"><summary aria-label="Account menu"><span className="avatar">{user.slice(0, 1).toUpperCase()}</span><span className="profile-name"><strong>{user}</strong><small>{role}</small></span><ChevronDown size={14} /></summary>
            <div className="profile-menu"><Link href="/enter">Your workspaces</Link><ActionForm command="logout" label="Sign out" collect={() => ({})} /></div>
          </details>
        </div>
      </header>
      <main id="main-content" className="workspace-main" onClick={() => { if (open) setOpen(false); }}>{children}</main>
    </div>
  </div>;
}


