import { expect, test } from "@playwright/test";
import { authFile } from "./accounts";
import { findAsset, openAsset } from "./helpers";

test.use({ storageState: authFile("reviewer") });

test("commenting on an area of the asset suggests people after @", async ({ page }) => {
  const code = await findAsset(page, "stage:checklist");
  await openAsset(page, code);
  await page.getByRole("button", { name: "Comment on asset" }).click();

  // Drag out an area near the top of the asset.
  const sheet = page.locator(".markup-sheet");
  const box = (await sheet.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.1);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.2, { steps: 5 });
  await page.mouse.up();

  const field = page.getByRole("combobox", { name: "Comment on the highlighted area" });
  await expect(field).toBeFocused();
  await field.pressSequentially("Please check @");
  const list = page.getByRole("listbox", { name: "Mention someone" });
  await expect(list.getByRole("option").first()).toBeVisible();

  const first = (await list.getByRole("option").first().locator(".mention-option-name").innerText()).trim();
  await page.keyboard.press("Enter");
  await expect(field).toHaveValue(`Please check @${first} `);
  await expect(list).toHaveCount(0);

  // Esc closes the suggestions first, then the form.
  await field.pressSequentially("@");
  await expect(list).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(list).toHaveCount(0);
  await expect(field).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(field).toHaveCount(0);
});
