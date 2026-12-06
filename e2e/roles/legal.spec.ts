import { expect, test } from "@playwright/test";
import { authFile } from "../accounts";
import { expectActions, expectNav, findAsset, openAsset } from "../helpers";

// R. Okafor: legal counsel. Resolves escalations and can pull assets from market.
test.use({ storageState: authFile("legal") });

test("home is the review queue, with Pitfalls but no Permissions", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Queue", level: 1 })).toBeVisible();
  await expectNav(page, ["Queue", "Workspace", "Library", "Pitfalls"]);
});

test("cannot manage permissions", async ({ page }) => {
  await page.goto("/admin/permissions");
  await expect(page).toHaveURL(/\/profile$/);
});

test("on an escalation assigned to her: can resolve it", async ({ page }) => {
  const code = await findAsset(page, "stage:escalation assignee:me");
  await openAsset(page, code);
  await expectActions(page, ["Resolve escalation", "Request changes"]);
});

test("cannot pick up new submissions", async ({ page }) => {
  const code = await findAsset(page, "stage:submitted");
  await openAsset(page, code);
  await expectActions(page, []);
});

test("on a reviewer's checklist: read only", async ({ page }) => {
  const code = await findAsset(page, "stage:checklist -assignee:me");
  await openAsset(page, code);
  await expectActions(page, []);
  await expect(page.getByRole("button", { name: "Pass", exact: true }).first()).toBeDisabled();
});

test("can pull a published asset, but not publish", async ({ page }) => {
  const code = await findAsset(page, "stage:published");
  await openAsset(page, code);
  await expectActions(page, ["Pull asset"]);
});

test("on a locked asset: can pull, cannot publish", async ({ page }) => {
  const code = await findAsset(page, "stage:locked");
  await openAsset(page, code);
  await expectActions(page, ["Pull asset"]);
});
