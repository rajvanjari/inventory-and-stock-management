import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import sharp from "sharp";

const origin = "http://127.0.0.1:" + (process.env.PARTFLEET_TEST_PORT ?? 3060);

test("register, verify, sign in, create a product and post stock via the workspace", async ({ page }) => {
  const email = `owner-${randomUUID()}@example.invalid`;
  const password = `ui-${randomUUID()}`;
  await page.goto("/signup");
  await page.getByLabel("Full name").fill("Test Operator");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByLabel("Business name").fill("UI Test Parts");
  await page.getByLabel("Primary warehouse").fill("Main Warehouse");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.getByRole("link", { name: "Open local verification link" }).click();
  await page.getByRole("button", { name: "Verify email" }).click();
  await expect(page.getByRole("heading", { name: "Sign in to PartFleet" })).toBeVisible();
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Inventory overview" })).toBeVisible();
  await page.getByRole("link", { name: "Add product" }).click();
  await page.getByLabel("Product name").fill("Browser test bearing");
  await page.getByLabel("SKU").fill("UI-BEARING");
  await page.getByRole("button", { name: "Add product" }).click();
  await expect(page.getByRole("heading", { name: "Browser test bearing" })).toBeVisible();
  const imageInput = page.getByLabel("Product image");
  await imageInput.setInputFiles({
    name: "fixture.png", mimeType: "image/png",
    buffer: await sharp({ create: { width: 2, height: 2, channels: 3, background: "#64748B" } }).png().toBuffer(),
  });
  await page.getByRole("button", { name: "Upload image" }).click();
  await expect(page.getByText("Product image saved.")).toBeVisible();
  const image = page.getByRole("img", { name: "Browser test bearing" });
  await expect(image).toBeVisible();
  const imageRoute = await image.getAttribute("src");
  expect(imageRoute).toBeTruthy();
  expect((await page.request.get(imageRoute!)).headers()["content-type"]).toBe("image/webp");
  await page.getByRole("link", { name: "Receive stock", exact: true }).click();
  await page.getByLabel("Reference").fill("UI-RECEIPT");
  await page.getByLabel("Product for line 1").fill("UI-BEARING");
  await page.getByRole("button", { name: /Browser test bearing/ }).click();
  await page.getByLabel("Quantity for line 1").fill("100");
  await page.getByRole("button", { name: "Post receipt" }).click();
  await expect(page.getByRole("status")).toContainText("Stock movement posted");
  await page.getByRole("link", { name: "Dispatch stock", exact: true }).click();
  await page.getByLabel("Reference").fill("UI-DISPATCH");
  await page.getByLabel("Product for line 1").fill("UI-BEARING");
  await page.getByRole("button", { name: /Browser test bearing/ }).click();
  await page.getByLabel("Quantity for line 1").fill("71");
  await expect(page.getByText("29 expected after dispatch")).toBeVisible();
  await page.getByLabel("Quantity for line 1").fill("101");
  await expect(page.getByRole("button", { name: "Post dispatch" })).toBeDisabled();
  await page.getByLabel("Quantity for line 1").fill("30");
  await page.getByRole("button", { name: "Post dispatch" }).click();
  const confirmation = page.getByRole("dialog", { name: "Post dispatch" });
  await expect(confirmation.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(confirmation).toBeHidden();
  await page.getByRole("button", { name: "Post dispatch" }).click();
  await confirmation.getByRole("button", { name: "Post dispatch" }).click();
  await expect(page.getByText("UI-DISPATCH", { exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "70", exact: true })).toBeVisible();
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole("heading", { name: "Stock movements" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("link", { name: "Products", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Products", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("public pages render at target widths and guarded action routes reject unsolicited requests", async ({ page, request }) => {
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Every Part/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  const blocked = await request.post("/api/action/product", { data: { orgId: randomUUID() } });
  expect(blocked.status()).toBe(403);
  const unauthenticated = await request.post("/api/action/product", { data: { orgId: randomUUID() }, headers: { origin } });
  expect(unauthenticated.status()).toBe(401);
  await page.goto(`/workspace/${randomUUID()}`);
  await expect(page).toHaveURL(/\/login$/);
});



