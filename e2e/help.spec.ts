import { expect, test } from "@playwright/test";
import { authFile } from "./accounts";
import { findAsset, openAsset } from "./helpers";
import type { Locator, Page } from "@playwright/test";

/** Hover until the tooltip shows (the first hover can land before the page has hydrated). */
async function hoverForTip(page: Page, target: Locator) {
  await expect(async () => {
    await page.mouse.move(0, 0);
    await target.hover();
    await expect(page.getByRole("tooltip")).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15_000 });
  return page.getByRole("tooltip");
}

test.describe("reviewer", () => {
  test.use({ storageState: authFile("reviewer") });

  test("the help menu lists help topics and settings", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Help" }).click();
    const menu = page.getByRole("menu");
    for (const item of ["Quick guide", "How a review moves", "Searching and filters", "Keyboard shortcuts", "Common pitfalls", "Email notification settings"]) {
      await expect(menu.getByRole("menuitem", { name: item })).toBeVisible();
    }
    await menu.getByRole("menuitem", { name: "How a review moves" }).click();
    const panel = page.getByRole("dialog", { name: "Help" });
    await expect(panel.getByRole("tab", { name: "Workflow" })).toHaveAttribute("aria-selected", "true");
    await expect(panel).toContainText("Principal sign-off");
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
  });

  test("? opens the quick guide for your role", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Queue", level: 1 })).toBeVisible();
    await page.keyboard.press("?");
    const panel = page.getByRole("dialog", { name: "Help" });
    await expect(panel.getByRole("heading", { name: "Reviewing an asset" })).toBeVisible();
    await panel.getByRole("tab", { name: "Shortcuts" }).click();
    await expect(panel).toContainText("Open any asset");
    await panel.getByRole("button", { name: "Close help" }).click();
    await expect(panel).toHaveCount(0);
  });

  test("? doesn't open help while typing", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Search assets").pressSequentially("what?");
    await expect(page.getByRole("dialog", { name: "Help" })).toHaveCount(0);
  });

  test("hovering an icon button shows a tooltip", async ({ page }) => {
    await page.goto("/");
    await expect(await hoverForTip(page, page.getByRole("button", { name: "Help" }))).toHaveText("Help (?)");
  });

  test("workflow steps explain themselves on hover", async ({ page }) => {
    const code = await findAsset(page, "stage:checklist");
    await openAsset(page, code);
    const step = page.getByRole("list", { name: "Workflow stage" }).getByText("Checklist review");
    await expect(await hoverForTip(page, step)).toContainText("checks every item");
  });

  test("old title tooltips use the branded tooltip, not the browser's", async ({ page }) => {
    const code = await findAsset(page, "stage:checklist");
    await openAsset(page, code);
    const tool = page.getByRole("button", { name: "Comment on asset" });
    await expect(await hoverForTip(page, tool)).toContainText("Highlight an area");
    await expect(tool).not.toHaveAttribute("title", /.+/);
  });
});

test.describe("submitter", () => {
  test.use({ storageState: authFile("submitter") });

  test("the quick guide is about getting an asset approved", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Help" }).click();
    await page.getByRole("menuitem", { name: "Quick guide" }).click();
    await expect(page.getByRole("dialog", { name: "Help" }).getByRole("heading", { name: "Getting an asset approved" })).toBeVisible();
  });
});
