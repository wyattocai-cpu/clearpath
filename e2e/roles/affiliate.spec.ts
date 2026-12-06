import { expect, test } from "@playwright/test";
import { authFile } from "../accounts";
import { expectActions, expectAssetHidden, expectNav, findAssets, openAsset } from "../helpers";

// Kate Lin: an outside partner at LendCompare. Sees only LendCompare's assets.
test.use({ storageState: authFile("affiliate") });

test("home is My submissions, with the submitter navigation", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/submissions$/);
  await expectNav(page, ["Submissions", "Workspace", "New", "Library"]);
});

test("admin and pitfalls pages are off limits", async ({ page }) => {
  await page.goto("/admin/permissions");
  await expect(page).toHaveURL(/\/profile$/);
  await page.goto("/pitfalls");
  await expect(page).toHaveURL(/\/submissions$/);
});

test("the Library holds only her affiliate's assets", async ({ page }) => {
  expect(await findAssets(page, "affiliate:LendCompare")).not.toHaveLength(0);
  expect(await findAssets(page, "-affiliate:LendCompare")).toHaveLength(0);
});

test("can see a colleague's LendCompare asset", async ({ page }) => {
  // AST-1979 is owned by Ivy Moss, also at LendCompare.
  expect(await findAssets(page, "id:AST-1979")).toEqual(["AST-1979"]);
});

test("cannot act on a colleague's asset", async ({ page }) => {
  await openAsset(page, "AST-1979");
  await expectActions(page, []);
});

test("cannot open another affiliate's asset", async ({ page }) => {
  // AST-2040 belongs to CardScout.
  await expectAssetHidden(page, "AST-2040");
});

test("cannot open Clearpath's own assets", async ({ page }) => {
  // AST-2038 is an in-house display banner.
  await expectAssetHidden(page, "AST-2038");
});
