import { expect, test } from "@playwright/test";
import { authFile } from "../accounts";
import { expectActions, expectAssetHidden, expectNav, findAsset, findAssets, openAsset } from "../helpers";

// Dana Whitfield: submits marketing assets and tracks her own submissions.
test.use({ storageState: authFile("submitter") });

test("home is My submissions, not the review queue", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/submissions$/);
  await expect(page.getByRole("heading", { name: "My submissions" })).toBeVisible();
});

test("sidebar has the submitter navigation", async ({ page }) => {
  await page.goto("/submissions");
  await expectNav(page, ["Submissions", "Workspace", "New", "Library"]);
});

test("admin and pitfalls pages are off limits", async ({ page }) => {
  await page.goto("/admin/permissions");
  await expect(page).toHaveURL(/\/profile$/);
  await page.goto("/pitfalls");
  await expect(page).toHaveURL(/\/submissions$/);
});

test("can open the new submission form", async ({ page }) => {
  await page.goto("/submit");
  await expect(page.getByRole("heading", { name: "New submission" })).toBeVisible();
});

test("only sees assets she owns", async ({ page }) => {
  expect(await findAssets(page, "owner:me")).not.toHaveLength(0);
  expect(await findAssets(page, "-owner:me")).toHaveLength(0);
});

test("cannot open another submitter's asset", async ({ page }) => {
  // AST-2038 is owned by Tom Reyes in the seed data.
  await expectAssetHidden(page, "AST-2038");
});

test("on her own in-flight asset, can withdraw but not review", async ({ page }) => {
  const code = await findAsset(page, "owner:me stage:submitted,triage,checklist,escalation,principal");
  await openAsset(page, code);
  await expectActions(page, ["Withdraw"]);
  // Separation of duties: she can't mark her own checklist.
  for (const btn of await page.getByRole("button", { name: "Pass", exact: true }).all()) await expect(btn).toBeDisabled();
});

test("on her own approved asset, is offered nothing to do", async ({ page }) => {
  const code = await findAsset(page, "owner:me stage:published,expired");
  await openAsset(page, code);
  await expectActions(page, []);
});
