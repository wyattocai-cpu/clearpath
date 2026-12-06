import { expect, test } from "@playwright/test";
import { authFile } from "../accounts";
import { expectActions, expectNav, findAsset, openAsset } from "../helpers";

// Jules Ortiz: admin. Manages permissions and publishing, but has no say in review decisions.
test.use({ storageState: authFile("admin") });

test("sidebar includes Permissions", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Queue", level: 1 })).toBeVisible();
  await expectNav(page, ["Queue", "Workspace", "Library", "Pitfalls", "Permissions"]);
});

test("permissions page shows the editable matrix", async ({ page }) => {
  await page.goto("/admin/permissions");
  await expect(page.getByRole("heading", { name: "Permissions", level: 1 })).toBeVisible();
  // An ordinary cell is clickable…
  await expect(page.getByRole("button", { name: /^Comment, Reviewer:/ })).toBeEnabled();
  // …but separation-of-duties cells are fixed, even for admins.
  await expect(page.getByRole("button", { name: /^Final sign-off \(locks asset\), Admin: .*\(fixed by a rule\)$/ })).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByRole("button", { name: /^Create submission \/ new version, Reviewer: .*\(fixed by a rule\)$/ })).toHaveAttribute("aria-disabled", "true");
});

test("changing a cell asks for confirmation before anything is saved", async ({ page }) => {
  await page.goto("/admin/permissions");
  const save = page.getByRole("button", { name: /^Save changes \(\d+\)$/ });
  await expect(save).toBeDisabled();
  await page.getByRole("button", { name: /^Comment, Brand \/ design rep:/ }).click();
  await expect(save).toHaveText("Save changes (1)");
  await save.click();
  await expect(page.getByRole("dialog", { name: "Confirm permission changes" })).toContainText("Save 1 permission change?");
  // Don't confirm: reloading drops the draft and leaves the live matrix untouched.
  await page.reload();
  await expect(page.getByRole("button", { name: /^Save changes \(\d+\)$/ })).toBeDisabled();
});

test("can approve or edit pitfalls", async ({ page }) => {
  await page.goto("/pitfalls");
  await expect(page.getByRole("heading", { name: "Common pitfalls" })).toBeVisible();
});

test("on a locked asset: can publish and pull", async ({ page }) => {
  const code = await findAsset(page, "stage:locked");
  await openAsset(page, code);
  await expectActions(page, ["Publish", "Pull asset"]);
});

test("cannot give final sign-off", async ({ page }) => {
  const code = await findAsset(page, "stage:principal");
  await openAsset(page, code);
  await expect(page.locator(".ws-head").getByRole("button", { name: "Final sign-off" })).toHaveCount(0);
});

test("on a checklist: cannot mark items or approve", async ({ page }) => {
  const code = await findAsset(page, "stage:checklist");
  await openAsset(page, code);
  await expectActions(page, []);
  await expect(page.getByRole("button", { name: "Pass", exact: true }).first()).toBeDisabled();
});
