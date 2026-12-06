import { expect, test } from "@playwright/test";
import { authFile } from "../accounts";
import { expectActions, pickUp, expectNav, findAsset, openAsset } from "../helpers";

// A. Brennan: principal reviewer. Gives final sign-off and approves pitfalls.
test.use({ storageState: authFile("principal") });

test("home is the review queue, with Pitfalls but no Permissions", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Queue", level: 1 })).toBeVisible();
  await expectNav(page, ["Queue", "Workspace", "Library", "Pitfalls"]);
});

test("cannot manage permissions", async ({ page }) => {
  await page.goto("/admin/permissions");
  await expect(page).toHaveURL(/\/profile$/);
});

test("on a sign-off assigned to him: offered Final sign-off", async ({ page }) => {
  const code = await findAsset(page, "stage:principal assignee:me");
  await openAsset(page, code);
  await expect(page.locator(".ws-head").getByRole("button", { name: "Final sign-off" })).toBeVisible();
  await expect(page.locator(".ws-head").getByRole("button", { name: "Request changes" })).toBeVisible();
});

test("can pick up new submissions", async ({ page }) => {
  const code = await findAsset(page, "stage:submitted");
  await openAsset(page, code);
  await expect(pickUp(page)).toBeVisible();
});

test("can approve or edit pitfalls", async ({ page }) => {
  await page.goto("/pitfalls");
  await expect(page.getByRole("heading", { name: "Common pitfalls" })).toBeVisible();
  const editable = page.getByRole("button", { name: /Edit wording/ });
  test.skip((await page.locator(".pitfall-card, article").count()) === 0, "No pitfalls in the demo data.");
  await expect(editable.first()).toBeVisible();
});

test("on a locked asset: can pull, cannot publish", async ({ page }) => {
  const code = await findAsset(page, "stage:locked");
  await openAsset(page, code);
  await expectActions(page, ["Pull asset"]);
});

test("final sign-off asks for confirmation, and cancelling changes nothing", async ({ page }) => {
  const code = await findAsset(page, "stage:principal assignee:me");
  await openAsset(page, code);
  const signOff = page.locator(".ws-head").getByRole("button", { name: "Final sign-off" });
  test.skip(await signOff.isDisabled(), "The checklist on this asset isn't complete.");
  await signOff.click();
  const dialog = page.getByRole("alertdialog", { name: "Give final sign-off?" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("This version is locked");
  // Cancel starts focused, so a stray Enter can't sign off.
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await signOff.click();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  // Still awaiting sign-off.
  await expect(signOff).toBeVisible();
});
