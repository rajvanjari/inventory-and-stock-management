import { chromium } from "@playwright/test";
import { existsSync, mkdirSync } from "node:fs";

const origin = process.env.PARTFLEET_ORIGIN ?? "http://127.0.0.1:3000";
const password = process.env.PARTFLEET_DEMO_PASSWORD;
if (!password) throw new Error("Set PARTFLEET_DEMO_PASSWORD to the seeded demo password.");
const installed = [
  process.env.PARTFLEET_BROWSER,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
].find(path => path && existsSync(path));
const browser = await chromium.launch(installed ? { executablePath: installed } : {});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(origin + "/login");
  await page.getByLabel("Work email").fill(process.env.PARTFLEET_DEMO_EMAIL ?? "owner@demo.partfleet.invalid");
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("heading", { name: "Inventory overview" }).waitFor();
  if (!(await page.getByText("Demo workspace", { exact: true }).isVisible())) throw new Error("A demo-labelled workspace is required.");
  const workspace = page.url();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  mkdirSync("public/showcase", { recursive: true });
  mkdirSync("var/visual-review", { recursive: true });
  await page.screenshot({ path: "public/showcase/workspace.png" });
  await page.goto(origin + "/");
  await page.getByRole("heading", { level: 1 }).waitFor();
  await page.screenshot({ path: "var/visual-review/home-desktop.png", fullPage: true });
  await page.goto(workspace + "/products");
  await page.getByRole("heading", { name: "Products", exact: true }).waitFor();
  await page.screenshot({ path: "var/visual-review/products-desktop.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "var/visual-review/products-mobile.png" });
  await page.goto(workspace + "/receive");
  await page.getByRole("heading", { name: "Receive stock" }).waitFor();
  await page.screenshot({ path: "var/visual-review/receipt-mobile.png" });
} finally {
  await browser.close();
}

