export const instant = false;
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import ArenaPage from "@/components/ArenaPage";
import { ADMIN_COOKIE, isAdminToken } from "@/lib/auth";

export default async function Page() {
  const store = await cookies();
  if (!isAdminToken(store.get(ADMIN_COOKIE)?.value ?? "")) redirect("/admin/login");
  return <ArenaPage />;
}
