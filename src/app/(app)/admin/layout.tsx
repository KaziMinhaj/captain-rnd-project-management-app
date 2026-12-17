import { redirect } from "next/navigation";
import { requireUser } from "@/server/session";
import { canManageSettings } from "@/lib/permissions";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser();
  if (!canManageSettings(u)) redirect("/");
  return <>{children}</>;
}
