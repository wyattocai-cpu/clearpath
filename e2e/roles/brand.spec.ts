import { expect, test } from "@playwright/test";
import { authFile } from "../accounts";
import { expectActions, expectNav, findAsset, openAsset } from "../helpers";

// Sam Chen: brand / design rep. Sees the queue, comments, and gives brand approval when assigned.
test.use({ storageState: authFile("brand") });

test("home is the review queue, without Pitfalls or Permissions", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Queue", level: 1 })).toBeVisible();
  await expectNav(page, ["Queue", "Workspace", "Library"]);
});

test("pitfalls and permissions are off limits", async ({ page }) => {
  await page.goto("/pitfalls");
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/admin/permissions");
  await expect(page).toHaveURL(/\/profile$/);
});

test("cannot pick up new submissions", async ({ page }) => {
  const code = await findAsset(page, "stage:submitted");
  await openAsset(page, code);
  await expectActions(page, []);
});

test("on a checklist not assigned to him: cannot mark items or approve", async ({ page }) => {
  const code = await findAsset(page, "stage:checklist -assignee:me");
  await openAsset(page, code);
  await expectActions(page, []);
  await expect(page.getByRole("button", { name: "Pass", exact: true }).first()).toBeDisabled();
});

test("cannot give final sign-off", async ({ page }) => {
  const code = await findAsset(page, "stage:principal");
  await openAsset(page, code);
  await expect(page.locator(".ws-head").getByRole("button", { name: "Final sign-off" })).toHaveCount(0);
});

test("on an approved asset: cannot publish or pull", async ({ page }) => {
  const code = await findAsset(page, "stage:locked,published");
  await openAsset(page, code);
  await expectActions(page, []);
});

test("cannot see audit trails (no audit permission)", async ({ page }) => {
  const code = await findAsset(page, "stage:checklist");
  await openAsset(page, code);
  await expect(page.getByRole("tab", { name: /Audit trail/ })).toHaveCount(0);
});
