import type { Metadata } from "next";
import { PermissionsView } from "./permissions-view";

export const metadata: Metadata = { title: "Permissions · Clearpath" };

export default function PermissionsPage() {
  return <PermissionsView />;
}
