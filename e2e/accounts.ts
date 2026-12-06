import path from "node:path";

/** One seeded demo account per role (see supabase/seed.sql). They all share the demo password. */
export const ACCOUNTS = {
  submitter: { email: "dana.whitfield@clearpath.example", name: "Dana Whitfield", role: "Submitter" },
  affiliate: { email: "kate@lendcompare.example", name: "Kate Lin", role: "Affiliate partner" },
  reviewer: { email: "marcus.lee@clearpath.example", name: "Marcus Lee", role: "Reviewer" },
  legal: { email: "r.okafor@clearpath.example", name: "R. Okafor", role: "Legal counsel" },
  principal: { email: "a.brennan@clearpath.example", name: "A. Brennan", role: "Principal reviewer" },
  brand: { email: "sam.chen@clearpath.example", name: "Sam Chen", role: "Brand / design rep" },
  admin: { email: "jules.ortiz@clearpath.example", name: "Jules Ortiz", role: "Admin" },
} as const;

export type Role = keyof typeof ACCOUNTS;

export const PASSWORD = process.env.E2E_PASSWORD ?? "clearpath-demo-6e54d8";

/** Saved signed-in session for a role, written by auth.setup.ts. */
export const authFile = (role: Role) => path.join(__dirname, ".auth", `${role}.json`);
