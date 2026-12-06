import { expect, test } from "@playwright/test";
import { ACCOUNTS, authFile, type Role } from "./accounts";

/**
 * Separation-of-duties rules from fixed_permission_rules: no admin can grant these,
 * so they hold whatever the live permission matrix looks like.
 */
const FIXED_DENIALS: Partial<Record<Role, string[]>> = {
  submitter: ["review.approve_final", "checklist.complete"],
  affiliate: ["review.approve_final"],
  reviewer: ["asset.submit"],
  admin: ["review.approve_final"],
};

for (const role of Object.keys(ACCOUNTS) as Role[]) {
  const account = ACCOUNTS[role];

  test.describe(`${role}: profile`, () => {
    test.use({ storageState: authFile(role) });

    test("shows who you are and your role", async ({ page }) => {
      await page.goto("/profile");
      await expect(page.getByRole("heading", { name: account.name, level: 2 })).toBeVisible();
      await expect(page.getByText(account.email, { exact: true })).toBeVisible();
      await expect(page.locator(".profile-card .pill", { hasText: account.role })).toBeVisible();
    });

    for (const key of FIXED_DENIALS[role] ?? []) {
      test(`lists ${key} as not allowed`, async ({ page }) => {
        await page.goto("/profile");
        const row = page.locator(".profile-perm-group li", { has: page.locator("code", { hasText: key }) });
        await expect(row.getByLabel("Not allowed")).toBeVisible();
      });
    }
  });
}
