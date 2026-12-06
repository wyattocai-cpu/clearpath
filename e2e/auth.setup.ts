import { expect, test as setup } from "@playwright/test";
import { ACCOUNTS, PASSWORD, authFile, type Role } from "./accounts";

// Sign in once per role and save the session, so each spec starts signed in.
for (const role of Object.keys(ACCOUNTS) as Role[]) {
  setup(`sign in as ${role}`, async ({ page }) => {
    const { email, name } = ACCOUNTS[role];
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    // Sign-in goes through Supabase Auth; give a cold dev server room.
    await expect(page).not.toHaveURL(/\/login/, { timeout: 45_000 });
    await expect(page.getByRole("complementary", { name: "Primary" }).getByText(name)).toBeVisible();
    await page.context().storageState({ path: authFile(role) });
  });
}
