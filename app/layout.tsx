import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./theme.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.PARTFLEET_ORIGIN ?? "http://127.0.0.1:3000"),
  title: { default: "PartFleet | Automotive Inventory Management", template: "%s | PartFleet" },
  description: "Manage automotive spare parts, warehouse stock and inventory movements with PartFleet.",
  icons: { icon: "/brand/icons/favicon.svg", apple: "/brand/icons/icon-180.png" },
  manifest: "/manifest.webmanifest",
  openGraph: { images: [{ url: "/brand/graphics/og-card-1200x630.png", width: 1200, height: 630 }] },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en-IN"><head><link rel="stylesheet" href="/brand/tokens/brand.css" /></head><body>{children}</body></html>;
}

