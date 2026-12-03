import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/app/lib/adminAuth";


export default async function AdminDashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const admin = await getCurrentAdmin(
    cookieStore.get("master_market_session")?.value
  );

  if (!admin) {
    redirect("/admin/login");
  }

  return children;
}
