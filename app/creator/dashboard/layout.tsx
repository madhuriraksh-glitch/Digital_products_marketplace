import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import pool from "@/app/lib/db";
import { verifySessionToken } from "@/app/lib/auth";
import { RowDataPacket } from "mysql2";

interface CreatorRow extends RowDataPacket {
  user_id: number;
  role: "creator";
}

export default async function CreatorDashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const cookieStore = await cookies();
  const token = cookieStore.get("master_market_session")?.value;
  const session = token ? await verifySessionToken(token) : null;

  if (!session) redirect("/?login=required");

  const [rows] = await pool.execute<CreatorRow[]>(
    `SELECT user_id, role
     FROM users
     WHERE user_id = ? AND role = 'creator'
     LIMIT 1`,
    [session.user_id]
  );

  if (rows.length === 0) redirect("/?login=required");

  return children;
}
