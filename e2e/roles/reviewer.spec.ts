import { expect, test } from "@playwright/test";
import { authFile } from "../accounts";
import { expectActions, pickUp, expectAssetHidden, expectNav, findAsset, findAssets, openAsset } from "../helpers";

// Marcus Lee: works the review queue and completes checklists on assets assigned to him.
test.use({ storageState: authFile("reviewer") });

test("home is the review queue", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Queue", level: 1 })).toBeVisible();
  await expectNav(page, ["Queue", "Workspace", "Library", "Pitfalls"]);
});

test("cannot manage permissions", async ({ page }) => {
  await page.goto("/admin/permissions");
  await expect(page).toHaveURL(/\/profile$/);
});

test("can propose pitfalls but not approve them", async ({ page }) => {
  await page.goto("/pitfalls");
  await expect(page.getByRole("heading", { name: "Common pitfalls" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Edit wording/ })).toHaveCount(0);
});

test("sees assets across owners", async ({ page }) => {
  expect(await findAssets(page, "-owner:me")).not.toHaveLength(0);
});

test("on a checklist assigned to him: can mark items, approve, escalate and request changes", async ({ page }) => {
  const code = await findAsset(page, "stage:checklist assignee:me");
  await openAsset(page, code);
  await expectActions(page, ["Escalate", "Request changes", "Approve"]);
  await expect(page.getByRole("button", { name: "Pass", exact: true }).first()).toBeEnabled();
});

test("on someone else's checklist: read only", async ({ page }) => {
  const code = await findAsset(page, "stage:checklist -assignee:me");
  await openAsset(page, code);
  await expectActions(page, []);
  await expect(page.getByRole("button", { name: "Pass", exact: true }).first()).toBeDisabled();
});

test("can pick up a new submission", async ({ page }) => {
  const code = await findAsset(page, "stage:submitted");
  await openAsset(page, code);
  await expect(pickUp(page)).toBeVisible();
});

test("cannot give final sign-off", async ({ page }) => {
  const code = await findAsset(page, "stage:principal");
  await openAsset(page, code);
  await expect(page.locator(".ws-head").getByRole("button", { name: "Final sign-off" })).toHaveCount(0);
});

test("cannot publish or pull an approved asset", async ({ page }) => {
  const code = await findAsset(page, "stage:locked");
  await openAsset(page, code);
  await expectActions(page, []);
});

test("unknown asset codes show not found", async ({ page }) => {
  await expectAssetHidden(page, "AST-0000");
});

test("cannot submit assets: no New submission button, and the form is closed", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Queue", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "New submission" })).toHaveCount(0);
  await page.goto("/submit");
  await expect(page.getByText("Your role can’t submit assets.")).toBeVisible();
  await expect(page.locator("input[type=file]")).toHaveCount(0);
});
