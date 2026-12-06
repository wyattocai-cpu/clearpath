import { expect, test, type Page } from "@playwright/test";

/** The sidebar's links, by label. */
export const nav = (page: Page) => page.getByRole("complementary", { name: "Primary" }).getByRole("navigation");

/** The sidebar shows exactly these links, in this order. */
export async function expectNav(page: Page, labels: string[]) {
  await expect(nav(page).getByRole("link")).toHaveText(labels.map((l) => new RegExp(`^${l}`)));
}

/** Open an asset's workspace and wait for it to render. */
export async function openAsset(page: Page, code: string) {
  await page.goto(`/assets/${code}`);
  await expect(page.getByRole("region", { name: "Review panel" })).toBeVisible();
}

/** The workspace header, where stage actions (Approve, Escalate, …) live. */
export const header = (page: Page) => page.locator(".ws-head");

/** Assert the header offers exactly these action buttons (by name), and none of the others. */
const ALL_ACTIONS = [
  "Start triage",
  "Assign to me and start review",
  "Start review",
  "Send to checklist review",
  "Resolve escalation",
  "Escalate",
  "Request changes",
  "Brand approve",
  "Approve",
  "Final sign-off",
  "Publish",
  "Pull asset",
  "Withdraw",
  "Upload new version",
];
export async function expectActions(page: Page, expected: string[]) {
  const head = header(page);
  for (const name of ALL_ACTIONS) {
    const action = head.getByRole(name === "Upload new version" ? "link" : "button", { name, exact: true });
    if (expected.includes(name)) await expect(action, `"${name}" should be offered`).toBeVisible();
    else await expect(action, `"${name}" should not be offered`).toHaveCount(0);
  }
}

/** The button that picks up a new submission (its label depends on who it's assigned to). */
export const pickUp = (page: Page) =>
  header(page).getByRole("button", { name: /^(Start triage|Assign to me and start review|Start review|Send to checklist review)$/ });

/** A hidden or missing asset renders the not-found page instead of a workspace. */
export async function expectAssetHidden(page: Page, code: string) {
  await page.goto(`/assets/${code}`);
  await expect(page.getByText(/could not be found|404/i).first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Review panel" })).toHaveCount(0);
}

/**
 * Asset codes the signed-in user can see that match a Library search
 * (same syntax as the top-bar search: `stage:checklist assignee:me`, `-owner:me`, …).
 *
 * The demo database is shared and its assets move through the workflow, so tests look up an
 * asset in the state they need rather than hard-coding one.
 */
export async function findAssets(page: Page, query = ""): Promise<string[]> {
  await page.addInitScript(() => window.localStorage.setItem("cp.library.layout", "list"));
  await page.goto(`/library${query ? `?q=${encodeURIComponent(query)}` : ""}`);
  await expect(page.getByRole("heading", { name: "Library", level: 1 })).toBeVisible();
  const rows = page.locator(".lib table tbody tr .meta");
  await expect(rows.first().or(page.getByText("No assets match."))).toBeVisible();
  const metas = await rows.allInnerTexts();
  return metas.map((m) => m.match(/AST-\d+/)?.[0]).filter((c): c is string => !!c);
}

/** The first asset matching a Library search; skips the test when the demo data has none. */
export async function findAsset(page: Page, query: string): Promise<string> {
  const [code] = await findAssets(page, query);
  test.skip(!code, `No asset matches "${query}" in the current demo data.`);
  return code!;
}
