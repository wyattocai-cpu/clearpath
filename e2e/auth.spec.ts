import { expect, test } from "@playwright/test";
import { ACCOUNTS, PASSWORD, authFile } from "./accounts";

test.describe("signed out", () => {
  test("every app page redirects to sign-in and remembers where you were going", async ({ page }) => {
    await page.goto("/library");
    await expect(page).toHaveURL(/\/login\?next=%2Flibrary$/);
    await expect(page.getByRole("heading", { name: "Sign in to Clearpath" })).toBeVisible();
  });

  test("a wrong password shows a generic error", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(ACCOUNTS.reviewer.email);
    await page.getByLabel("Password").fill("not-the-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.locator(".login-form").getByRole("alert")).toHaveText("Email or password is incorrect.");
    await expect(page).toHaveURL(/\/login/);
  });

  test("signing in returns you to the page you asked for", async ({ page }) => {
    await page.goto("/profile");
    await page.getByLabel("Email").fill(ACCOUNTS.reviewer.email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/profile$/);
  });

  test("demo account list fills in the email", async ({ page }) => {
    await page.goto("/login");
    await page.getByText("Demo accounts", { exact: true }).click();
    await page.getByRole("button", { name: ACCOUNTS.legal.name }).click();
    await expect(page.getByLabel("Email")).toHaveValue(ACCOUNTS.legal.email);
  });
});

test.describe("signed in", () => {
  test.use({ storageState: authFile("reviewer") });

  test("visiting the sign-in page sends you home", async ({ page }) => {
    await page.goto("/login");
    await expect(page).toHaveURL(/\/$/);
  });
});
